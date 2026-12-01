//! Hosts the separate renderer process and the surface it draws into.
//!
//! Responsibilities:
//! - allocate the shared IOSurface (and a new one, debounced, when the pane
//!   changes size) and serve it through the Mach rendezvous;
//! - start the renderer with `SIMLAB_SURFACE_SERVICE` set;
//! - write control messages to its stdin and read its stdout / stderr.

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use p0_shared::SharedSurface;
use p0_shared::protocol::{FromProgram, ToProgram};
use p0_shared::rendezvous::{RendezvousServer, SurfaceGrant, service_name_for_pid};

use crate::state::{AppState, PointerAck};

/// Wait this long after the last size change before reallocating the
/// surface, so a live resize does not allocate a surface per frame.
const RESIZE_DEBOUNCE: Duration = Duration::from_millis(120);

#[derive(Debug, thiserror::Error)]
pub enum HostError {
    #[error("renderer binary not found at {0}; run `cargo build --workspace` first")]
    MissingRenderer(PathBuf),
    #[error("could not start the renderer: {0}")]
    Spawn(#[from] std::io::Error),
    #[error(transparent)]
    Rendezvous(#[from] p0_shared::rendezvous::RendezvousError),
    #[error(transparent)]
    Surface(#[from] p0_shared::surface::SurfaceError),
}

pub struct ProgramHost {
    stdin: Mutex<Option<ChildStdin>>,
    child: Mutex<Child>,
    /// The newest surface; the rendezvous hands this out.
    latest: Arc<Mutex<SurfaceGrant>>,
    resize_tx: mpsc::Sender<(u32, u32)>,
}

/// Where the renderer binary lives: next to this executable (both are built
/// into the same Cargo target directory), unless `P0_RENDERER` overrides it.
pub fn renderer_path() -> PathBuf {
    if let Some(path) = std::env::var_os("P0_RENDERER") {
        return PathBuf::from(path);
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("p0-renderer")))
        .unwrap_or_else(|| PathBuf::from("p0-renderer"))
}

impl ProgramHost {
    pub fn start(state: Arc<AppState>, renderer: PathBuf, initial: (u32, u32)) -> Result<Self, HostError> {
        if !renderer.exists() {
            return Err(HostError::MissingRenderer(renderer));
        }

        // 1. The first surface, and the rendezvous that serves it.
        let latest = Arc::new(Mutex::new(SurfaceGrant {
            surface: SharedSurface::new(initial.0.max(1), initial.1.max(1))?,
            generation: 1,
        }));
        let server = RendezvousServer::check_in(&service_name_for_pid(std::process::id()))?;
        let service = server.name().to_owned();
        {
            let latest = Arc::clone(&latest);
            let state = Arc::clone(&state);
            std::thread::Builder::new()
                .name("rendezvous".into())
                .spawn(move || {
                    server.serve(
                        || Some(latest.lock().unwrap().clone()),
                        // The child now renders into this generation, so it
                        // is the one worth showing.
                        |grant| *state.display.lock().unwrap() = Some(grant.clone()),
                    )
                })
                .expect("spawn rendezvous thread");
        }

        // 2. The renderer process.
        let mut child = Command::new(&renderer)
            .env(p0_shared::ENV_SURFACE_SERVICE, &service)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        tracing::info!(pid = child.id(), path = %renderer.display(), "renderer started");
        state.stats.child_alive.store(true, Ordering::Relaxed);

        let stdout = child.stdout.take().expect("piped stdout");
        let stderr = child.stderr.take().expect("piped stderr");
        spawn_stdout_reader(Arc::clone(&state), stdout);
        spawn_stderr_reader(Arc::clone(&state), stderr);

        let host = Self {
            stdin: Mutex::new(child.stdin.take()),
            child: Mutex::new(child),
            latest: Arc::clone(&latest),
            resize_tx: spawn_resizer(latest, state),
        };
        Ok(host)
    }

    /// Writes one control message; failures (the child exited) are logged.
    pub fn send(&self, msg: &ToProgram) {
        let mut guard = self.stdin.lock().unwrap();
        if let Some(stdin) = guard.as_mut()
            && let Err(error) = stdin.write_all(msg.to_line().as_bytes()).and_then(|()| stdin.flush()) {
                tracing::warn!(%error, "renderer stdin closed");
                *guard = None;
            }
    }

    /// Asks for a surface of `size` pixels; applied after the debounce.
    pub fn request_size(&self, size: (u32, u32)) {
        let _ = self.resize_tx.send(size);
    }

    /// Size of the surface the renderer is (or will shortly be) drawing into.
    pub fn surface_size(&self) -> (u32, u32) {
        let latest = self.latest.lock().unwrap();
        (latest.surface.width(), latest.surface.height())
    }

    /// Generation of the newest surface (bumped on every reallocation).
    pub fn surface_generation(&self) -> u32 {
        self.latest.lock().unwrap().generation
    }

    /// Asks the renderer to quit, then makes sure it is gone.
    pub fn shutdown(&self) {
        self.send(&ToProgram::Quit);
        let mut child = self.child.lock().unwrap();
        let deadline = Instant::now() + Duration::from_millis(500);
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        tracing::warn!("renderer did not quit in time; killing it");
        let _ = child.kill();
        let _ = child.wait();
    }

    pub fn child_pid(&self) -> u32 {
        self.child.lock().unwrap().id()
    }
}

/// Reallocates the shared surface once the pane size settles, then tells the
/// renderer to fetch it. The display switches when the renderer adopts it.
fn spawn_resizer(latest: Arc<Mutex<SurfaceGrant>>, state: Arc<AppState>) -> mpsc::Sender<(u32, u32)> {
    let (tx, rx) = mpsc::channel::<(u32, u32)>();
    std::thread::Builder::new()
        .name("surface-resizer".into())
        .spawn(move || {
            while let Ok(mut size) = rx.recv() {
                // Keep taking newer sizes until they stop arriving.
                loop {
                    match rx.recv_timeout(RESIZE_DEBOUNCE) {
                        Ok(newer) => size = newer,
                        Err(mpsc::RecvTimeoutError::Timeout) => break,
                        Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    }
                }
                if size.0 == 0 || size.1 == 0 {
                    continue;
                }
                let generation = {
                    let mut latest = latest.lock().unwrap();
                    if (latest.surface.width(), latest.surface.height()) == size {
                        continue;
                    }
                    match SharedSurface::new(size.0, size.1) {
                        Ok(surface) => {
                            latest.generation += 1;
                            latest.surface = surface;
                            latest.generation
                        }
                        Err(error) => {
                            tracing::error!(%error, "could not allocate resized surface");
                            continue;
                        }
                    }
                };
                tracing::info!(generation, width = size.0, height = size.1, "new shared surface");
                if let Some(host) = state.host.get() {
                    host.send(&ToProgram::Surface {
                        generation,
                        width: size.0,
                        height: size.1,
                    });
                }
            }
        })
        .expect("spawn resizer thread");
    tx
}

fn spawn_stdout_reader(state: Arc<AppState>, stdout: std::process::ChildStdout) {
    std::thread::Builder::new()
        .name("renderer-stdout".into())
        .spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                match FromProgram::parse(&line) {
                    Some(FromProgram::Rendering { generation, frame }) => {
                        state.stats.child_frames.store(frame, Ordering::Relaxed);
                        tracing::debug!(generation, frame, "renderer progress");
                    }
                    Some(FromProgram::PointerAck { kind, x, y }) => {
                        state.stats.pointer_acks.fetch_add(1, Ordering::Relaxed);
                        *state.last_ack.lock().unwrap() = Some(PointerAck { kind, x, y });
                    }
                    None => tracing::info!(target: "renderer", "{line}"),
                }
            }
            state.stats.child_alive.store(false, Ordering::Relaxed);
            tracing::info!("renderer stdout closed");
        })
        .expect("spawn stdout reader");
}

fn spawn_stderr_reader(_state: Arc<AppState>, stderr: std::process::ChildStderr) {
    std::thread::Builder::new()
        .name("renderer-stderr".into())
        .spawn(move || {
            for line in BufReader::new(stderr).lines() {
                let Ok(line) = line else { break };
                tracing::info!(target: "renderer", "{line}");
            }
        })
        .expect("spawn stderr reader");
}
