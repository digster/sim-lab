//! The program side of the contract, for Rust programs.
//!
//! ```no_run
//! use simlab::{Program, gpu::Gpu, protocol::ToProgram};
//!
//! let mut program = Program::connect();
//! let gpu = Gpu::new_headless("my renderer").unwrap();
//! let mut target = program.shared_target(&gpu.device).unwrap();
//! loop {
//!     for event in program.events() {
//!         match event {
//!             ToProgram::Surface { .. } => {
//!                 target.refresh(&gpu.device).unwrap();
//!             }
//!             ToProgram::Quit => return,
//!             _ => {}
//!         }
//!     }
//!     // ... render into target.view() at target.size() ...
//!     target.present(&gpu.device);
//! }
//! ```

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc;

use serde_json::{Map, Value};

use crate::frames::{FrameError, FrameWriter};
use crate::protocol::{FromProgram, ToProgram};
use crate::rendezvous::{RendezvousError, SurfaceGrant, request_surface};
use crate::surface::{SurfaceError, TEXTURE_FORMAT};

/// Environment variables the app sets (see `docs/native-programs.md`).
pub mod env {
    /// Bootstrap name to fetch the shared GPU surfaces from (`output = "surface"`).
    pub const SURFACE_SERVICE: &str = "SIMLAB_SURFACE_SERVICE";
    /// Where to create the frame file (`output = "frames"`).
    pub const FRAMES: &str = "SIMLAB_FRAMES";
    /// Folder to write still images into (`output = "image"`).
    pub const OUT: &str = "SIMLAB_OUT";
    /// Initial parameter values, a JSON object.
    pub const PARAMS: &str = "SIMLAB_PARAMS";
    /// The output pane's size in pixels when the program starts.
    pub const WIDTH: &str = "SIMLAB_WIDTH";
    pub const HEIGHT: &str = "SIMLAB_HEIGHT";
}

#[derive(Debug, thiserror::Error)]
pub enum ProgramError {
    #[error("{0} is not set: run this program from Sim Lab (or set it by hand)")]
    NotSet(&'static str),
    #[error(transparent)]
    Rendezvous(#[from] RendezvousError),
    #[error(transparent)]
    Surface(#[from] SurfaceError),
    #[error(transparent)]
    Frames(#[from] FrameError),
}

/// Prints a protocol message on stdout (flushed, one line).
pub fn emit(message: &FromProgram) {
    let mut out = std::io::stdout().lock();
    let _ = out.write_all(message.to_line().as_bytes());
    let _ = out.flush();
}

/// The running program's view of the app.
pub struct Program {
    params: Map<String, Value>,
    size: (u32, u32),
    paused: bool,
    /// Physical keys (`KeyboardEvent.code`) held down.
    keys: std::collections::BTreeSet<String>,
    events: mpsc::Receiver<ToProgram>,
}

impl Program {
    /// Reads the environment and starts listening on stdin. Stdin closing
    /// (the app went away) arrives as [`ToProgram::Quit`].
    pub fn connect() -> Self {
        let (tx, rx) = mpsc::channel();
        std::thread::Builder::new()
            .name("simlab-stdin".into())
            .spawn(move || {
                for line in std::io::stdin().lock().lines() {
                    let Ok(line) = line else { break };
                    match serde_json::from_str::<ToProgram>(&line) {
                        Ok(message) => {
                            if tx.send(message).is_err() {
                                return;
                            }
                        }
                        Err(error) => eprintln!("simlab: ignoring control line ({error}): {line}"),
                    }
                }
                let _ = tx.send(ToProgram::Quit);
            })
            .expect("spawn stdin thread");
        let number = |key| std::env::var(key).ok().and_then(|v| v.parse().ok());
        Self {
            params: std::env::var(env::PARAMS)
                .ok()
                .and_then(|json| serde_json::from_str(&json).ok())
                .unwrap_or_default(),
            size: (number(env::WIDTH).unwrap_or(1280), number(env::HEIGHT).unwrap_or(800)),
            paused: false,
            keys: Default::default(),
            events: rx,
        }
    }

    /// Current parameter values (updated by [`Program::events`]).
    pub fn params(&self) -> &Map<String, Value> {
        &self.params
    }

    /// A number parameter, or `default` if absent.
    pub fn param(&self, name: &str, default: f64) -> f64 {
        self.params.get(name).and_then(Value::as_f64).unwrap_or(default)
    }

    /// The output pane's size in pixels (updated by surface messages).
    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    pub fn paused(&self) -> bool {
        self.paused
    }

    /// Whether the physical key `code` (`"KeyW"`, `"ArrowLeft"`, `"Space"`)
    /// is held, as of the last [`Program::events`].
    pub fn key_down(&self, code: &str) -> bool {
        self.keys.contains(code)
    }

    /// Messages since the last call, without blocking. Params, size and
    /// pause state are updated before the messages are returned.
    pub fn events(&mut self) -> Vec<ToProgram> {
        let events: Vec<ToProgram> = self.events.try_iter().collect();
        for event in &events {
            match event {
                ToProgram::Params { values } => self.params = values.clone(),
                ToProgram::Surface { width, height, .. } => self.size = (*width, *height),
                ToProgram::Pause { paused } => self.paused = *paused,
                ToProgram::Key { kind, code, .. } => {
                    if *kind == crate::protocol::KeyKind::Down {
                        self.keys.insert(code.clone());
                    } else {
                        self.keys.remove(code);
                    }
                }
                _ => {}
            }
        }
        events
    }

    /// The double-buffered shared GPU surface (`output = "surface"`).
    pub fn shared_target(&self, device: &wgpu::Device) -> Result<SharedTarget, ProgramError> {
        let service = std::env::var(env::SURFACE_SERVICE).map_err(|_| ProgramError::NotSet(env::SURFACE_SERVICE))?;
        SharedTarget::new(device, service)
    }

    /// A frame writer for CPU frames (`output = "frames"`).
    pub fn frame_writer(&self, width: u32, height: u32) -> Result<FrameWriter, ProgramError> {
        let path = std::env::var(env::FRAMES).map_err(|_| ProgramError::NotSet(env::FRAMES))?;
        Ok(FrameWriter::create(Path::new(&path), width, height)?)
    }

    /// The folder to write still images into (`output = "image"`).
    pub fn out_dir(&self) -> Result<PathBuf, ProgramError> {
        std::env::var(env::OUT)
            .map(PathBuf::from)
            .map_err(|_| ProgramError::NotSet(env::OUT))
    }
}

/// Two shared surfaces wrapped as wgpu render targets. Render into
/// [`SharedTarget::view`], then [`SharedTarget::present`] hands that buffer
/// to the app and switches to the other.
pub struct SharedTarget {
    service: String,
    grant: SurfaceGrant,
    views: Vec<wgpu::TextureView>,
    // Kept alive while the views are used.
    _textures: Vec<wgpu::Texture>,
    next: usize,
}

impl SharedTarget {
    fn new(device: &wgpu::Device, service: String) -> Result<Self, ProgramError> {
        let grant = request_surface(&service)?;
        let (textures, views) = Self::wrap(device, &grant)?;
        Ok(Self {
            service,
            grant,
            views,
            _textures: textures,
            next: 0,
        })
    }

    fn wrap(
        device: &wgpu::Device,
        grant: &SurfaceGrant,
    ) -> Result<(Vec<wgpu::Texture>, Vec<wgpu::TextureView>), ProgramError> {
        let textures = grant
            .surfaces
            .iter()
            .enumerate()
            .map(|(i, s)| {
                s.create_texture(
                    device,
                    wgpu::TextureUsages::RENDER_ATTACHMENT,
                    &format!("shared surface {i}"),
                )
            })
            .collect::<Result<Vec<_>, _>>()?;
        let views = textures.iter().map(|t| t.create_view(&Default::default())).collect();
        Ok((textures, views))
    }

    /// The surfaces' pixel format.
    pub fn format(&self) -> wgpu::TextureFormat {
        TEXTURE_FORMAT
    }

    pub fn size(&self) -> (u32, u32) {
        self.grant.size()
    }

    pub fn generation(&self) -> u32 {
        self.grant.generation
    }

    /// The buffer to render the next frame into.
    pub fn view(&self) -> &wgpu::TextureView {
        &self.views[self.next]
    }

    /// Waits for the GPU to finish the frame, tells the app it is ready,
    /// and moves on to the other buffer.
    pub fn present(&mut self, device: &wgpu::Device) {
        let _ = device.poll(wgpu::PollType::wait_indefinitely());
        emit(&FromProgram::Frame {
            generation: self.grant.generation,
            buffer: self.next as u32,
        });
        self.next = (self.next + 1) % self.views.len();
    }

    /// Fetches the app's newest surfaces (after a `surface` message).
    /// Returns whether they changed.
    pub fn refresh(&mut self, device: &wgpu::Device) -> Result<bool, ProgramError> {
        let grant = request_surface(&self.service)?;
        if grant.generation == self.grant.generation {
            return Ok(false);
        }
        let (textures, views) = Self::wrap(device, &grant)?;
        self.grant = grant;
        self.views = views;
        self._textures = textures;
        self.next = 0;
        Ok(true)
    }
}
