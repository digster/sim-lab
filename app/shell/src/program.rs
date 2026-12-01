//! Hosts one native program for an output pane (slot).
//!
//! [`ProgramHost::start`] runs the build (output to the console), prepares
//! the output the manifest asks for, and starts the program with the
//! environment from `docs/native-programs.md`:
//! - `surface`: a pair of shared IOSurfaces sized to the pane, served by the
//!   app's rendezvous; reallocated (debounced) when the pane resizes;
//! - `frames`: a frame file in the temp folder;
//! - `image`: a temp folder whose newest PNG is shown;
//! - `video`: a temp folder whose newest clip is played on a loop (decoded
//!   with ffmpeg, paced to its frame rate, paused with the output).
//!
//! Its stdout is split into protocol messages (finished frames, forwarded to
//! the compositor) and log lines (to the console). Everything it sends to
//! the compositor carries its request number, so a program that is being
//! replaced cannot disturb its successor.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant, SystemTime};

use simlab::frames::FrameReader;
use simlab::protocol::{FromProgram, KeyKind as WireKeyKind, PointerKind as WirePointerKind, ToProgram};
use simlab::rendezvous::SurfaceGrant;
use simlab_core::params::ParamValues;
use simlab_core::runner::{CommandSpec, Exit, Process, Stream, run_to_completion};
use simlab_core::{AlgorithmManifest, Output};
use simlab_render::Image;
use simlab_render::blit::{Fit, placement_scale};
use tauri::{AppHandle, Manager};

use crate::compositor::{Command, CompositorHandle, KeyInput, KeyKind, PointerInput, PointerKind, ProgramOutput};
use crate::events::{self, Level};
use crate::state::{AppState, PaneRect};

/// Builds longer than this are stopped.
const BUILD_TIMEOUT: Duration = Duration::from_secs(600);
/// Wait this long after the pane stops changing size before reallocating.
const RESIZE_DEBOUNCE: Duration = Duration::from_millis(150);
/// How long a stopping program gets after SIGTERM.
const STOP_GRACE: Duration = Duration::from_secs(1);
/// Console lines per second from one program before the rest are dropped.
const MAX_LINES_PER_SECOND: u32 = 200;

/// Pane size used before the pane has reported one.
const FALLBACK_SIZE: (u32, u32) = (1280, 800);

pub struct ProgramHost {
    slot: usize,
    request: u64,
    app: AppHandle,
    title: String,
    output: Output,
    run: CommandSpec,
    process: Mutex<Option<Process>>,
    /// Set while we stop the program, so its exit is not reported as a crash.
    stopping: Arc<AtomicBool>,
    frames_path: Option<PathBuf>,
    out_dir: Option<PathBuf>,
    resize_tx: Option<mpsc::Sender<(u32, u32)>>,
    /// Stops the image poller or video player.
    polling: Arc<AtomicBool>,
    /// Pauses the video player.
    video_paused: Arc<AtomicBool>,
    /// The current parameter values, for a restart's `SIMLAB_PARAMS`.
    values: Mutex<ParamValues>,
}

/// Why a program did not start.
pub enum StartError {
    /// A newer open or close took over during the build.
    Superseded,
    /// Shown to the user.
    Failed(String),
}

fn compositor(app: &AppHandle) -> Option<CompositorHandle> {
    app.state::<AppState>().compositor.get().cloned()
}

fn send(app: &AppHandle, slot: usize, command: Command) {
    if let Some(c) = compositor(app) {
        c.send(slot, command);
    }
}

fn is_current(app: &AppHandle, slot: usize, request: u64) -> bool {
    app.state::<AppState>().slot(slot).is_current(request)
}

/// One build at a time per algorithm folder. Two opens of the same
/// algorithm close together (a re-run on save during a build, React's
/// development double-mount) would otherwise run `cargo build` or `uv sync`
/// in one folder at once, and uv fails when another uv rewrites `.venv`.
fn build_lock(dir: &Path) -> Arc<Mutex<()>> {
    static LOCKS: std::sync::OnceLock<Mutex<std::collections::HashMap<PathBuf, Arc<Mutex<()>>>>> =
        std::sync::OnceLock::new();
    LOCKS
        .get_or_init(Default::default)
        .lock()
        .unwrap()
        .entry(dir.to_owned())
        .or_default()
        .clone()
}

/// Build output: cargo and friends print progress on stderr, so the level
/// comes from the text, not the stream.
fn build_level(line: &str) -> Level {
    let lower = line.trim_start().to_ascii_lowercase();
    if lower.starts_with("error") {
        Level::Error
    } else if lower.starts_with("warning") {
        Level::Warn
    } else {
        Level::Info
    }
}

/// Drops console lines beyond a per-second budget, saying how many.
struct LineBudget {
    window: Instant,
    used: u32,
    dropped: u32,
}

impl LineBudget {
    fn new() -> Self {
        Self {
            window: Instant::now(),
            used: 0,
            dropped: 0,
        }
    }

    /// Whether to show this line, plus a note about lines dropped earlier.
    fn admit(&mut self) -> (bool, Option<String>) {
        let mut note = None;
        if self.window.elapsed() >= Duration::from_secs(1) {
            if self.dropped > 0 {
                note = Some(format!("({} lines not shown: too much output)", self.dropped));
            }
            *self = Self::new();
        }
        self.used += 1;
        let show = self.used <= MAX_LINES_PER_SECOND;
        if !show {
            self.dropped += 1;
        }
        (show, note)
    }
}

/// A temp path for this open's output. Slots number their requests on
/// their own, so the slot is part of the name.
fn unique_temp(name: &str, slot: usize, request: u64) -> PathBuf {
    std::env::temp_dir().join(format!("simlab-{}-{slot}-{request}-{name}", std::process::id()))
}

impl ProgramHost {
    /// Builds and starts the program. Blocks for the build; call it from a
    /// worker thread.
    #[allow(clippy::too_many_arguments)]
    pub fn start(
        app: &AppHandle,
        slot: usize,
        request: u64,
        title: &str,
        dir: &Path,
        manifest: &AlgorithmManifest,
        values: &ParamValues,
        pane: Option<(u32, u32)>,
    ) -> Result<Self, StartError> {
        let state = app.state::<AppState>();
        let out = state.slot(slot);

        // 1. Build, after any build of the same folder already running; a
        //    newer open by then makes this one moot.
        let lock = build_lock(dir);
        let _building = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if !is_current(app, slot, request) {
            return Err(StartError::Superseded);
        }
        if let Some(build) = manifest.build.as_deref().filter(|b| !b.trim().is_empty()) {
            send(app, slot, Command::Building { request });
            events::console_for(app, slot, Level::Info, "build", format!("$ {build}"));
            let console_app = app.clone();
            let started = Instant::now();
            let exit = run_to_completion(&CommandSpec::new(build, dir), BUILD_TIMEOUT, move |_, line| {
                events::console_for(&console_app, slot, build_level(&line), "build", line);
            })
            .map_err(|e| StartError::Failed(e.to_string()))?;
            if !is_current(app, slot, request) {
                return Err(StartError::Superseded);
            }
            if !exit.success() {
                let message = format!("build failed: {exit}");
                events::console_for(app, slot, Level::Error, "build", &message);
                send(
                    app,
                    slot,
                    Command::ProgramExited {
                        request,
                        message: message.clone(),
                        failed: true,
                    },
                );
                return Err(StartError::Failed(message));
            }
            events::console_for(
                app,
                slot,
                Level::Info,
                "build",
                format!("finished in {:.1} s", started.elapsed().as_secs_f32()),
            );
        }

        // 2. Output.
        let size = pane.filter(|(w, h)| *w > 0 && *h > 0).unwrap_or(FALLBACK_SIZE);
        let run = manifest.run.as_deref().unwrap_or_default();
        let mut spec = CommandSpec::new(run, dir)
            .env(
                "SIMLAB_PARAMS",
                serde_json::to_string(values).unwrap_or_else(|_| "{}".into()),
            )
            .env("SIMLAB_WIDTH", size.0.to_string())
            .env("SIMLAB_HEIGHT", size.1.to_string());
        let (mut frames_path, mut out_dir, mut resize_tx) = (None, None, None);
        let polling = Arc::new(AtomicBool::new(true));
        let video_paused = Arc::new(AtomicBool::new(false));
        match manifest.output {
            Output::Surface => {
                let service = out
                    .rendezvous_service
                    .get()
                    .cloned()
                    .ok_or_else(|| StartError::Failed("the surface rendezvous is not running".into()))?;
                let grant = SurfaceGrant::new(size.0, size.1, state.next_generation())
                    .map_err(|e| StartError::Failed(format!("could not allocate shared surfaces: {e}")))?;
                *out.grant.lock().unwrap() = Some(grant.clone());
                send(
                    app,
                    slot,
                    Command::ShowProgram {
                        request,
                        output: ProgramOutput::Surface,
                    },
                );
                send(app, slot, Command::AddGrant { request, grant });
                spec = spec.env("SIMLAB_SURFACE_SERVICE", service);
            }
            Output::Frames => {
                let path = unique_temp("frames", slot, request);
                let _ = std::fs::remove_file(&path);
                send(
                    app,
                    slot,
                    Command::ShowProgram {
                        request,
                        output: ProgramOutput::Frames(path.clone()),
                    },
                );
                spec = spec.env("SIMLAB_FRAMES", path.display().to_string());
                frames_path = Some(path);
            }
            Output::Image => {
                let path = unique_temp("out", slot, request);
                let _ = std::fs::remove_dir_all(&path);
                std::fs::create_dir_all(&path)
                    .map_err(|e| StartError::Failed(format!("could not create the output folder: {e}")))?;
                send(
                    app,
                    slot,
                    Command::ShowProgram {
                        request,
                        output: ProgramOutput::Image,
                    },
                );
                spec = spec.env("SIMLAB_OUT", path.display().to_string());
                spawn_image_poller(app.clone(), slot, request, path.clone(), polling.clone());
                out_dir = Some(path);
            }
            Output::Video => {
                let path = unique_temp("video", slot, request);
                let _ = std::fs::remove_dir_all(&path);
                std::fs::create_dir_all(&path)
                    .map_err(|e| StartError::Failed(format!("could not create the output folder: {e}")))?;
                send(
                    app,
                    slot,
                    Command::ShowProgram {
                        request,
                        output: ProgramOutput::Video,
                    },
                );
                spec = spec.env("SIMLAB_OUT", path.display().to_string());
                spawn_video_player(
                    app.clone(),
                    slot,
                    request,
                    path.clone(),
                    polling.clone(),
                    video_paused.clone(),
                );
                out_dir = Some(path);
            }
            Output::Canvas => {
                return Err(StartError::Failed("canvas output is for web sketches".into()));
            }
        }
        if manifest.output == Output::Surface {
            resize_tx = Some(spawn_resizer(app.clone(), slot, request));
        }

        let host = Self {
            slot,
            request,
            app: app.clone(),
            title: title.to_owned(),
            output: manifest.output,
            run: spec,
            process: Mutex::new(None),
            stopping: Arc::new(AtomicBool::new(false)),
            frames_path,
            out_dir,
            resize_tx,
            polling,
            video_paused,
            values: Mutex::new(values.clone()),
        };
        if !is_current(app, slot, request) {
            return Err(StartError::Superseded);
        }
        host.spawn().map_err(StartError::Failed)?;
        Ok(host)
    }

    /// Starts (or restarts) the program process.
    fn spawn(&self) -> Result<(), String> {
        let (app, slot, request, title) = (self.app.clone(), self.slot, self.request, self.title.clone());
        let mut budget = LineBudget::new();
        let line_app = app.clone();
        let on_line = move |stream: Stream, line: String| {
            if stream == Stream::Stdout
                && let Some(FromProgram::Frame { generation, buffer }) = FromProgram::parse(&line)
            {
                send(
                    &line_app,
                    slot,
                    Command::ProgramFrame {
                        request,
                        generation,
                        buffer,
                    },
                );
                return;
            }
            let (show, note) = budget.admit();
            if let Some(note) = note {
                events::console_for(&line_app, slot, Level::Warn, "program", note);
            }
            if show {
                events::console_for(&line_app, slot, Level::Info, "program", line);
            }
        };
        let stopping = self.stopping.clone();
        let on_exit = move |exit: Exit| {
            if stopping.load(Ordering::SeqCst) {
                return;
            }
            let failed = !exit.success();
            let message = format!("{title} {exit}");
            events::console_for(
                &app,
                slot,
                if failed { Level::Error } else { Level::Info },
                "program",
                &message,
            );
            send(
                &app,
                slot,
                Command::ProgramExited {
                    request,
                    message,
                    failed,
                },
            );
        };
        events::console_for(
            &self.app,
            self.slot,
            Level::Info,
            "program",
            format!("$ {}", self.run.command),
        );
        // A restart starts from the current values, not those at open.
        let values = serde_json::to_string(&*self.values.lock().unwrap()).unwrap_or_else(|_| "{}".into());
        let run = self.run.clone().env("SIMLAB_PARAMS", values);
        let process = Process::spawn(&run, on_line, on_exit).map_err(|e| e.to_string())?;
        *self.process.lock().unwrap() = Some(process);
        Ok(())
    }

    pub fn send(&self, message: &ToProgram) {
        if let Some(p) = self.process.lock().unwrap().as_ref() {
            p.send_line(&message.to_line());
        }
    }

    pub fn params(&self, values: &ParamValues) {
        *self.values.lock().unwrap() = values.clone();
        let values = serde_json::to_value(values)
            .ok()
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default();
        self.send(&ToProgram::Params { values });
    }

    pub fn pause(&self, paused: bool) {
        self.video_paused.store(paused, Ordering::SeqCst);
        self.send(&ToProgram::Pause { paused });
    }

    /// The pane resized to `size` pixels.
    pub fn resize(&self, size: (u32, u32)) {
        if let Some(tx) = &self.resize_tx {
            let _ = tx.send(size);
        }
    }

    /// Forwards pointer input in the program's own pixels.
    pub fn pointer(&self, input: &PointerInput, pane: Option<PaneRect>) {
        let Some(pane) = pane else { return };
        let pane_px = (
            (pane.width * pane.scale).max(1.0) as f32,
            (pane.height * pane.scale).max(1.0) as f32,
        );
        let target = match self.output {
            Output::Surface => self
                .app
                .state::<AppState>()
                .slot(self.slot)
                .grant
                .lock()
                .unwrap()
                .as_ref()
                .map(|g| g.size()),
            Output::Frames => self
                .frames_path
                .as_deref()
                .and_then(|p| FrameReader::open(p).ok())
                .and_then(|r| r.header().ok())
                .map(|h| (h.width, h.height)),
            _ => None,
        };
        let Some(target) = target else { return };
        let (x, y) = map_pointer(
            (input.x, input.y),
            pane_px,
            target,
            if self.output == Output::Surface {
                Fit::Stretch
            } else {
                Fit::Contain
            },
        );
        let kind = match input.kind {
            PointerKind::Down => WirePointerKind::Down,
            PointerKind::Move => WirePointerKind::Move,
            PointerKind::Up => WirePointerKind::Up,
            PointerKind::Leave => WirePointerKind::Leave,
            PointerKind::Wheel => WirePointerKind::Wheel,
        };
        self.send(&ToProgram::Pointer {
            kind,
            x,
            y,
            buttons: input.buttons,
            delta: input.delta,
        });
    }

    /// Forwards a key going down or up.
    pub fn key(&self, input: &KeyInput) {
        self.send(&ToProgram::Key {
            kind: match input.kind {
                KeyKind::Down => WireKeyKind::Down,
                KeyKind::Up => WireKeyKind::Up,
            },
            key: input.key.clone(),
            code: input.code.clone(),
            repeat: input.repeat,
            shift: input.shift,
            ctrl: input.ctrl,
            alt: input.alt,
            meta: input.meta,
        });
    }

    /// Stops and starts the program again (no rebuild).
    pub fn restart(&self) -> Result<(), String> {
        self.stop_process();
        self.stopping.store(false, Ordering::SeqCst);
        send(&self.app, self.slot, Command::Restart);
        self.spawn()
    }

    fn stop_process(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        self.send(&ToProgram::Quit);
        if let Some(process) = self.process.lock().unwrap().take() {
            process.stop(STOP_GRACE);
        }
    }

    /// Stops the program and cleans up its outputs.
    pub fn stop(&self) {
        self.polling.store(false, Ordering::SeqCst);
        self.stop_process();
        if let Some(path) = &self.frames_path {
            let _ = std::fs::remove_file(path);
        }
        if let Some(dir) = &self.out_dir {
            let _ = std::fs::remove_dir_all(dir);
        }
        if self.output == Output::Surface {
            *self.app.state::<AppState>().slot(self.slot).grant.lock().unwrap() = None;
        }
    }
}

impl Drop for ProgramHost {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Maps a pane pixel to the program's pixels for a source of `target`
/// size drawn with `fit`.
pub fn map_pointer((x, y): (f32, f32), pane: (f32, f32), target: (u32, u32), fit: Fit) -> (f32, f32) {
    let [sx, sy] = placement_scale(target, (pane.0 as u32, pane.1 as u32), fit);
    // The drawn rectangle, centred, in pane pixels.
    let (w, h) = (pane.0 * sx, pane.1 * sy);
    let (left, top) = ((pane.0 - w) / 2.0, (pane.1 - h) / 2.0);
    ((x - left) / w * target.0 as f32, (y - top) / h * target.1 as f32)
}

/// Reallocates the shared surfaces after the pane stops resizing.
fn spawn_resizer(app: AppHandle, slot: usize, request: u64) -> mpsc::Sender<(u32, u32)> {
    let (tx, rx) = mpsc::channel::<(u32, u32)>();
    std::thread::Builder::new()
        .name("surface-resizer".into())
        .spawn(move || {
            while let Ok(mut size) = rx.recv() {
                loop {
                    match rx.recv_timeout(RESIZE_DEBOUNCE) {
                        Ok(newer) => size = newer,
                        Err(mpsc::RecvTimeoutError::Timeout) => break,
                        Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    }
                }
                if !is_current(&app, slot, request) {
                    return;
                }
                let state = app.state::<AppState>();
                let out = state.slot(slot);
                if size.0 == 0 || size.1 == 0 || out.grant.lock().unwrap().as_ref().is_some_and(|g| g.size() == size) {
                    continue;
                }
                let grant = match SurfaceGrant::new(size.0, size.1, state.next_generation()) {
                    Ok(g) => g,
                    Err(error) => {
                        events::console_for(&app, slot, Level::Error, "app", format!("resized surfaces: {error}"));
                        continue;
                    }
                };
                let message = ToProgram::Surface {
                    generation: grant.generation,
                    width: size.0,
                    height: size.1,
                };
                *out.grant.lock().unwrap() = Some(grant.clone());
                send(&app, slot, Command::AddGrant { request, grant });
                if let Some(host) = out.program.lock().unwrap().as_ref() {
                    host.send(&message);
                }
            }
        })
        .expect("spawn resizer");
    tx
}

/// Plays the newest clip in `dir` on a loop, paced to its frame rate, and
/// switches to a newer one when it appears (a re-render). A clip is played
/// once its size has stopped changing, so a program writing it in place is
/// not shown half done (the Python helper writes elsewhere and renames).
fn spawn_video_player(
    app: AppHandle,
    slot: usize,
    request: u64,
    dir: PathBuf,
    running: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
) {
    use simlab_core::playback::{VideoDecoder, newest_clip, probe};
    std::thread::Builder::new()
        .name("video-player".into())
        .spawn(move || {
            let mut playing: Option<(PathBuf, SystemTime)> = None;
            // A new clip seen once, played if unchanged at the next look.
            let mut candidate: Option<(PathBuf, u64, SystemTime)> = None;
            let mut decoder: Option<(VideoDecoder, f64)> = None;
            let mut last_look = Instant::now() - Duration::from_secs(1);
            let mut next = Instant::now();
            let mut frame = Vec::new();
            while running.load(Ordering::SeqCst) && is_current(&app, slot, request) {
                if last_look.elapsed() >= Duration::from_millis(400) {
                    last_look = Instant::now();
                    if let Some(found) = newest_clip(&dir)
                        && playing.as_ref().is_none_or(|(p, m)| *p != found.0 || *m != found.2)
                    {
                        if candidate.as_ref() == Some(&found) {
                            let (path, _, modified) = found;
                            let name = path.file_name().map(|n| n.to_string_lossy().into_owned());
                            let name = name.unwrap_or_default();
                            match probe(&path)
                                .and_then(|info| VideoDecoder::open(&path, info.display_size()).map(|d| (d, info)))
                            {
                                Ok((d, info)) => {
                                    events::console_for(
                                        &app,
                                        slot,
                                        Level::Info,
                                        "app",
                                        format!(
                                            "playing {name} ({}x{}, {:.0} fps) on a loop",
                                            info.width, info.height, info.fps
                                        ),
                                    );
                                    decoder = Some((d, info.fps));
                                    next = Instant::now();
                                }
                                Err(error) => {
                                    events::console_for(&app, slot, Level::Error, "app", format!("{name}: {error}"));
                                }
                            }
                            playing = Some((path, modified));
                            candidate = None;
                        } else {
                            candidate = Some(found);
                        }
                    }
                }
                let Some((d, fps)) = decoder.as_mut() else {
                    std::thread::sleep(Duration::from_millis(100));
                    continue;
                };
                if paused.load(Ordering::SeqCst) {
                    std::thread::sleep(Duration::from_millis(30));
                    next = Instant::now();
                    continue;
                }
                // One frame every 1/fps seconds; after a stall, carry on
                // from now rather than racing to catch up.
                let now = Instant::now();
                if next > now {
                    std::thread::sleep(next - now);
                } else if now - next > Duration::from_millis(250) {
                    next = now;
                }
                next += Duration::from_secs_f64(1.0 / fps.max(1.0));
                match d.next_frame(&mut frame) {
                    Ok(true) => {
                        let (width, height) = d.size();
                        let rgba = std::mem::take(&mut frame);
                        send(
                            &app,
                            slot,
                            Command::VideoFrame {
                                request,
                                width,
                                height,
                                rgba,
                            },
                        );
                    }
                    Ok(false) | Err(_) => {
                        events::console_for(&app, slot, Level::Error, "app", "the clip could not be decoded");
                        decoder = None;
                    }
                }
            }
        })
        .expect("spawn video player");
}

/// Shows the newest PNG in `dir` whenever it changes.
fn spawn_image_poller(app: AppHandle, slot: usize, request: u64, dir: PathBuf, running: Arc<AtomicBool>) {
    std::thread::Builder::new()
        .name("image-poller".into())
        .spawn(move || {
            let mut shown: Option<(PathBuf, SystemTime)> = None;
            while running.load(Ordering::SeqCst) && is_current(&app, slot, request) {
                let newest = std::fs::read_dir(&dir).ok().and_then(|entries| {
                    entries
                        .filter_map(Result::ok)
                        .map(|e| e.path())
                        .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("png")))
                        .filter_map(|p| std::fs::metadata(&p).and_then(|m| m.modified()).ok().map(|t| (p, t)))
                        .max_by_key(|(_, t)| *t)
                });
                if let Some(newest) = newest.filter(|n| shown.as_ref() != Some(n)) {
                    // A file still being written may not decode yet; retry next round.
                    if let Ok(image) = Image::load_png(&newest.0) {
                        send(&app, slot, Command::ShowImage { request, image });
                        shown = Some(newest);
                    }
                }
                std::thread::sleep(Duration::from_millis(300));
            }
        })
        .expect("spawn image poller");
}

/// Numbers shared-surface generations app-wide.
pub fn next_generation(counter: &AtomicU32) -> u32 {
    counter.fetch_add(1, Ordering::SeqCst) + 1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pointer_maps_through_stretch_and_letterbox() {
        // Stretch: proportional.
        assert_eq!(
            map_pointer((50.0, 25.0), (100.0, 50.0), (200, 100), Fit::Stretch),
            (100.0, 50.0)
        );
        // Contain: a square frame in a 2:1 pane is drawn in the middle half.
        let (x, y) = map_pointer((50.0, 25.0), (100.0, 50.0), (64, 64), Fit::Contain);
        assert!(
            (x - 32.0).abs() < 0.01 && (y - 32.0).abs() < 0.01,
            "centre maps to centre: {x},{y}"
        );
        let (x, _) = map_pointer((25.0, 25.0), (100.0, 50.0), (64, 64), Fit::Contain);
        assert!(x.abs() < 0.01, "left edge of the drawn square: {x}");
    }

    #[test]
    fn builds_of_one_folder_take_turns() {
        let dir = tempfile::tempdir().unwrap();
        assert!(Arc::ptr_eq(&build_lock(dir.path()), &build_lock(dir.path())));
        assert!(!Arc::ptr_eq(
            &build_lock(dir.path()),
            &build_lock(&dir.path().join("other"))
        ));
        // While one holds the folder's lock, another waits.
        let held = build_lock(dir.path());
        let guard = held.lock().unwrap();
        let path = dir.path().to_owned();
        let waiter = std::thread::spawn(move || {
            let started = Instant::now();
            let lock = build_lock(&path);
            let _turn = lock.lock().unwrap();
            started.elapsed()
        });
        std::thread::sleep(Duration::from_millis(150));
        drop(guard);
        assert!(waiter.join().unwrap() >= Duration::from_millis(100));
    }

    #[test]
    fn build_levels_come_from_the_text() {
        assert_eq!(build_level("error[E0308]: mismatched types"), Level::Error);
        assert_eq!(build_level("warning: unused variable"), Level::Warn);
        assert_eq!(build_level("   Compiling water v0.1.0"), Level::Info);
    }

    #[test]
    fn line_budget_drops_floods_and_reports_them() {
        let mut budget = LineBudget::new();
        let shown = (0..MAX_LINES_PER_SECOND + 50).filter(|_| budget.admit().0).count();
        assert_eq!(shown as u32, MAX_LINES_PER_SECOND);
        budget.window -= Duration::from_secs(2);
        let (show, note) = budget.admit();
        assert!(show);
        assert_eq!(note.as_deref(), Some("(50 lines not shown: too much output)"));
    }
}
