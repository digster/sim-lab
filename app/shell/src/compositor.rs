//! The compositor thread: owns the GPU device and fills the native layer.
//!
//! Other threads talk to it only through [`Command`]s on a channel, so the
//! GPU objects never leave this thread. What it shows ([`Active`]):
//! - a shader algorithm, drawn every display frame while running;
//! - a native program's output (shared surfaces, CPU frames or a still
//!   image), drawn only when the program delivers something new.
//!
//! Commands that belong to one open carry its request number (see
//! `AppState::request`); stale ones are dropped. With nothing to draw it
//! waits on the channel instead of spinning.

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender};
use std::time::{Duration, Instant};

use simlab::frames::FrameReader;
use simlab::gpu::{Gpu, metal_instance};
use simlab::rendezvous::SurfaceGrant;
use simlab_core::params::ParamValues;
use simlab_core::{ParamSpec, ShaderOptions};
use simlab_render::{
    BlitPass, BlitSource, COLOR_FORMAT, CompileError, Fit, FrameInputs, Image, OffscreenTarget, Pointer,
    ShaderAlgorithm, SourceText,
};
use tauri::AppHandle;
use wgpu::CurrentSurfaceTexture;

use crate::events::{self, Level, OutputStatus, RunState};
use crate::native_layer::LayerHandle;

/// Pointer input from the output pane, in pane pixels (top-left origin).
#[derive(Debug, Clone, Copy, serde::Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PointerInput {
    pub kind: PointerKind,
    pub x: f32,
    pub y: f32,
    /// DOM `PointerEvent.buttons`; forwarded to native programs.
    pub buttons: u32,
    /// Wheel delta (DOM `deltaY`), for `wheel` events.
    #[serde(default)]
    #[ts(optional)]
    pub delta: Option<f32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum PointerKind {
    Down,
    Move,
    Up,
    Leave,
    Wheel,
}

/// Where a native program's output comes from.
#[derive(Debug, Clone)]
pub enum ProgramOutput {
    /// Shared surfaces, announced with [`Command::AddGrant`].
    Surface,
    /// The frame file at this path.
    Frames(PathBuf),
    /// Still images, sent with [`Command::ShowImage`].
    Image,
}

pub enum Command {
    LoadShader {
        request: u64,
        sources: Vec<SourceText>,
        params: Vec<ParamSpec>,
        options: ShaderOptions,
        values: ParamValues,
        reply: SyncSender<Result<bool, LoadError>>,
    },
    Clear {
        request: u64,
    },
    /// A native program's build is running.
    Building {
        request: u64,
    },
    /// Start showing a native program's output.
    ShowProgram {
        request: u64,
        output: ProgramOutput,
    },
    /// Shared surfaces of a new generation (at start, and after resizes).
    AddGrant {
        request: u64,
        grant: SurfaceGrant,
    },
    /// The program finished a frame in `buffer`.
    ProgramFrame {
        request: u64,
        generation: u32,
        buffer: u32,
    },
    ShowImage {
        request: u64,
        image: Image,
    },
    /// The program (or its build) stopped on its own.
    ProgramExited {
        request: u64,
        message: String,
        failed: bool,
    },
    SetParams(ParamValues),
    Pointer(PointerInput),
    SetPaused(bool),
    Restart,
    /// The pane is on screen (`Some(pixels per point)`) or gone (`None`).
    Visible(Option<f32>),
    Capture(SyncSender<Option<Image>>),
}

#[derive(Clone)]
pub struct CompositorHandle {
    tx: Sender<Command>,
}

/// Why a load did not start.
#[derive(Debug)]
pub enum LoadError {
    Compile(CompileError),
    /// A newer open or close arrived first.
    Superseded,
}

impl CompositorHandle {
    pub fn send(&self, command: Command) {
        if self.tx.send(command).is_err() {
            tracing::warn!("compositor has stopped; command dropped");
        }
    }

    /// Compiles and starts a shader algorithm; returns whether it draws a
    /// mesh (so the interface can mention the orbit camera).
    pub fn load_shader(
        &self,
        request: u64,
        sources: Vec<SourceText>,
        params: Vec<ParamSpec>,
        options: ShaderOptions,
        values: ParamValues,
    ) -> Result<bool, LoadError> {
        let (reply, rx) = mpsc::sync_channel(1);
        self.send(Command::LoadShader {
            request,
            sources,
            params,
            options,
            values,
            reply,
        });
        rx.recv_timeout(Duration::from_secs(30)).unwrap_or_else(|_| {
            Err(LoadError::Compile(CompileError {
                file: None,
                line: None,
                column: None,
                message: "the compositor did not answer".into(),
            }))
        })
    }

    pub fn capture(&self) -> Option<Image> {
        let (reply, rx) = mpsc::sync_channel(1);
        self.send(Command::Capture(reply));
        rx.recv_timeout(Duration::from_secs(5)).ok().flatten()
    }
}

/// A generation of shared surfaces, wrapped for sampling.
struct WrappedGrant {
    generation: u32,
    sources: Vec<BlitSource>,
    // Keep the IOSurface-backed textures alive while bound.
    _textures: Vec<wgpu::Texture>,
}

/// What the pane shows.
enum Active {
    None,
    Shader(Box<ShaderAlgorithm>),
    Shared {
        grants: Vec<WrappedGrant>,
        shown: Option<(u32, usize)>,
    },
    Frames {
        path: PathBuf,
        reader: Option<FrameReader>,
        source: Option<BlitSource>,
        scratch: Vec<u8>,
    },
    Image(Option<BlitSource>),
}

impl Active {
    fn is_program(&self) -> bool {
        matches!(self, Active::Shared { .. } | Active::Frames { .. } | Active::Image(_))
    }
}

/// Time that only advances while running.
struct Clock {
    elapsed: Duration,
    last: Instant,
    frame: u64,
}

impl Clock {
    fn new() -> Self {
        Self {
            elapsed: Duration::ZERO,
            last: Instant::now(),
            frame: 0,
        }
    }

    /// Advances (unless paused) and returns (time, delta) in seconds.
    fn tick(&mut self, paused: bool) -> (f32, f32) {
        let now = Instant::now();
        let delta = if paused { Duration::ZERO } else { now - self.last };
        self.last = now;
        self.elapsed += delta;
        if !paused {
            self.frame += 1;
        }
        (self.elapsed.as_secs_f32(), delta.as_secs_f32())
    }
}

pub fn spawn(app: AppHandle, layer: LayerHandle, current_request: Arc<AtomicU64>) -> CompositorHandle {
    let (tx, rx) = mpsc::channel();
    std::thread::Builder::new()
        .name("compositor".into())
        .spawn(move || {
            if let Err(error) = run(&app, &layer, &rx, current_request) {
                events::console(&app, Level::Error, "app", format!("output stopped: {error}"));
            }
        })
        .expect("spawn compositor thread");
    CompositorHandle { tx }
}

struct Compositor<'a> {
    app: &'a AppHandle,
    gpu: Gpu,
    blit: BlitPass,
    active: Active,
    paused: bool,
    /// Something changed that must be redrawn.
    dirty: bool,
    /// Pixels per point while the pane is visible.
    visible: Option<f32>,
    clock: Clock,
    pointer: Pointer,
    last_drag: Option<(f32, f32)>,
    /// The last shader load failed to compile.
    failed: bool,
    /// A native program's build is running.
    building: bool,
    /// The native program stopped on its own: (message, failed).
    exited: Option<(String, bool)>,
    /// The newest open/close request number (shared with `AppState`).
    current_request: Arc<AtomicU64>,
    stats: Stats,
}

fn run(
    app: &AppHandle,
    layer: &LayerHandle,
    rx: &Receiver<Command>,
    current_request: Arc<AtomicU64>,
) -> Result<(), Box<dyn std::error::Error>> {
    let instance = metal_instance();
    // SAFETY: the pointer is a live CAMetalLayer; wgpu retains it.
    let surface =
        unsafe { instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::CoreAnimationLayer(layer.as_ptr()))? };
    let gpu = Gpu::new(instance, Some(&surface), "simlab compositor")?;
    let blit = BlitPass::new(&gpu.device, COLOR_FORMAT);
    let mut c = Compositor {
        app,
        gpu,
        blit,
        active: Active::None,
        paused: false,
        dirty: true,
        visible: None,
        clock: Clock::new(),
        pointer: Pointer::default(),
        last_drag: None,
        failed: false,
        building: false,
        exited: None,
        current_request,
        stats: Stats::new(),
    };
    let mut configured: Option<(u32, u32)> = None;

    loop {
        // 1. Commands. Block when there is nothing to draw.
        if !c.wants_frame() {
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(command) => c.handle(command, layer),
                Err(RecvTimeoutError::Timeout) => {
                    c.report(layer.pixel_size());
                    continue;
                }
                Err(RecvTimeoutError::Disconnected) => return Ok(()),
            }
        }
        loop {
            match rx.try_recv() {
                Ok(command) => c.handle(command, layer),
                Err(mpsc::TryRecvError::Empty) => break,
                Err(mpsc::TryRecvError::Disconnected) => return Ok(()),
            }
        }
        if !c.wants_frame() {
            continue;
        }

        // 2. Match the drawable to the layer.
        let size = layer.pixel_size();
        if size.0 == 0 || size.1 == 0 {
            std::thread::sleep(Duration::from_millis(16));
            continue;
        }
        if configured != Some(size) {
            surface.configure(&c.gpu.device, &surface_config(size));
            configured = Some(size);
            c.dirty = true;
        }

        // 3. A drawable, or skip (occluded windows get none).
        let frame = match surface.get_current_texture() {
            CurrentSurfaceTexture::Success(f) | CurrentSurfaceTexture::Suboptimal(f) => f,
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => {
                std::thread::sleep(Duration::from_millis(50));
                continue;
            }
            other => {
                tracing::debug!(?other, "reconfiguring surface");
                configured = None;
                continue;
            }
        };

        // 4. Draw and present.
        let started = Instant::now();
        let view = frame.texture.create_view(&Default::default());
        let mut encoder = c.gpu.device.create_command_encoder(&Default::default());
        c.encode(&mut encoder, &view, size);
        c.gpu.queue.submit([encoder.finish()]);
        c.gpu.queue.present(frame);
        c.dirty = false;
        c.stats.presented(started.elapsed());
        if matches!(c.active, Active::Shader(_)) {
            c.stats.content_frame();
        }
        c.report(size);
    }
}

impl Compositor<'_> {
    /// Shaders draw every display frame while running; everything else only
    /// when something changed.
    fn wants_frame(&self) -> bool {
        self.visible.is_some() && (self.dirty || (matches!(self.active, Active::Shader(_)) && !self.paused))
    }

    fn state(&self) -> RunState {
        match &self.active {
            Active::None if self.failed => RunState::Error,
            Active::None if self.building => RunState::Building,
            Active::None => RunState::Idle,
            active if active.is_program() && self.exited.as_ref().is_some_and(|(_, failed)| *failed) => RunState::Error,
            active if active.is_program() && self.exited.is_some() => RunState::Exited,
            _ if self.paused => RunState::Paused,
            _ => RunState::Running,
        }
    }

    fn message(&self) -> Option<String> {
        self.exited.as_ref().map(|(m, _)| m.clone())
    }

    fn report(&mut self, size: (u32, u32)) {
        let (state, message) = (self.state(), self.message());
        if let Some(status) = self.stats.report(state, size, message) {
            events::status(self.app, status);
        }
    }

    fn inputs(&mut self, size: (u32, u32)) -> FrameInputs {
        let (time, delta) = self.clock.tick(self.paused);
        FrameInputs {
            width: size.0,
            height: size.1,
            pixel_ratio: self.visible.unwrap_or(1.0),
            time,
            delta,
            frame: self.clock.frame,
            pointer: self.pointer,
        }
    }

    /// Records the current content into `target`.
    fn encode(&mut self, encoder: &mut wgpu::CommandEncoder, target: &wgpu::TextureView, size: (u32, u32)) {
        let inputs = self.inputs(size);
        let queue = &self.gpu.queue;
        let source: Option<(&BlitSource, Fit)> = match &mut self.active {
            Active::Shader(alg) => {
                alg.update(queue, &inputs);
                alg.encode(&self.gpu.device, encoder, target, size);
                return;
            }
            Active::Shared { grants, shown } => shown.and_then(|(generation, buffer)| {
                grants
                    .iter()
                    .find(|g| g.generation == generation)
                    .and_then(|g| g.sources.get(buffer))
                    .map(|s| (s, Fit::Stretch))
            }),
            Active::Frames { source, .. } | Active::Image(source) => source.as_ref().map(|s| (s, Fit::Contain)),
            Active::None => None,
        };
        match source {
            Some((source, fit)) => self.blit.encode(queue, encoder, target, size, source, fit),
            None => clear(encoder, target),
        }
    }

    fn is_current(&self, request: u64) -> bool {
        request == self.current_request.load(Ordering::SeqCst)
    }

    /// Sends the run state right away (idle panes send no periodic status).
    fn announce(&self) {
        events::status(self.app, OutputStatus::state(self.state(), self.message()));
    }

    fn handle(&mut self, command: Command, layer: &LayerHandle) {
        let announce = matches!(
            command,
            Command::SetPaused(_)
                | Command::Clear { .. }
                | Command::LoadShader { .. }
                | Command::Building { .. }
                | Command::ShowProgram { .. }
                | Command::ProgramExited { .. }
        );
        self.handle_inner(command, layer);
        if announce {
            self.announce();
        }
    }

    /// Resets per-open state for a new content source.
    fn reset(&mut self, active: Active) {
        self.active = active;
        self.failed = false;
        self.building = false;
        self.exited = None;
        self.paused = false;
        self.clock = Clock::new();
        self.dirty = true;
    }

    fn handle_inner(&mut self, command: Command, layer: &LayerHandle) {
        match command {
            Command::LoadShader { request, reply, .. } if !self.is_current(request) => {
                let _ = reply.send(Err(LoadError::Superseded));
            }
            Command::LoadShader {
                sources,
                params,
                options,
                values,
                reply,
                ..
            } => {
                let result = ShaderAlgorithm::compile(&self.gpu.device, COLOR_FORMAT, &sources, &params, &options);
                let answer = match result {
                    Ok(alg) => {
                        alg.set_params(&self.gpu.queue, &values);
                        let mesh = alg.uses_mesh();
                        self.reset(Active::Shader(Box::new(alg)));
                        Ok(mesh)
                    }
                    Err(error) => {
                        self.reset(Active::None);
                        self.failed = true;
                        Err(LoadError::Compile(error))
                    }
                };
                let _ = reply.send(answer);
            }
            Command::Clear { request } | Command::Building { request } | Command::ShowProgram { request, .. }
                if !self.is_current(request) => {}
            Command::AddGrant { request, .. }
            | Command::ProgramFrame { request, .. }
            | Command::ShowImage { request, .. }
            | Command::ProgramExited { request, .. }
                if !self.is_current(request) => {}
            Command::Clear { .. } => self.reset(Active::None),
            Command::Building { .. } => {
                self.reset(Active::None);
                self.building = true;
            }
            Command::ShowProgram { output, .. } => self.reset(match output {
                ProgramOutput::Surface => Active::Shared {
                    grants: Vec::new(),
                    shown: None,
                },
                ProgramOutput::Frames(path) => Active::Frames {
                    path,
                    reader: None,
                    source: None,
                    scratch: Vec::new(),
                },
                ProgramOutput::Image => Active::Image(None),
            }),
            Command::AddGrant { grant, .. } => self.add_grant(&grant),
            Command::ProgramFrame { generation, buffer, .. } => self.program_frame(generation, buffer as usize),
            Command::ShowImage { image, .. } => {
                if let Active::Image(source) = &mut self.active {
                    *source = Some(self.blit.upload(&self.gpu.device, &self.gpu.queue, &image));
                    self.stats.content_frame();
                    self.dirty = true;
                }
            }
            Command::ProgramExited { message, failed, .. } => {
                self.building = false;
                self.exited = Some((message, failed));
                if failed && !self.active.is_program() {
                    self.failed = true;
                }
            }
            Command::SetParams(values) => {
                if let Active::Shader(alg) = &self.active {
                    alg.set_params(&self.gpu.queue, &values);
                }
                self.dirty = true;
            }
            Command::Pointer(input) => self.pointer_input(input),
            Command::SetPaused(paused) => {
                self.paused = paused;
                self.clock.last = Instant::now();
                self.dirty = true;
            }
            Command::Restart => {
                self.clock = Clock::new();
                self.exited = None;
                self.dirty = true;
            }
            Command::Visible(scale) => {
                self.visible = scale;
                self.dirty = true;
            }
            Command::Capture(reply) => {
                let _ = reply.send(self.capture(layer.pixel_size()));
            }
        }
    }

    fn add_grant(&mut self, grant: &SurfaceGrant) {
        let Active::Shared { grants, .. } = &mut self.active else {
            return;
        };
        let mut textures = Vec::new();
        let mut sources = Vec::new();
        for (i, surface) in grant.surfaces.iter().enumerate() {
            match surface.create_texture(
                &self.gpu.device,
                wgpu::TextureUsages::TEXTURE_BINDING,
                &format!("shared surface {i} (app side)"),
            ) {
                Ok(texture) => {
                    let view = texture.create_view(&Default::default());
                    sources.push(self.blit.bind(&self.gpu.device, &view, grant.size()));
                    textures.push(texture);
                }
                Err(error) => {
                    events::console(self.app, Level::Error, "app", format!("shared surface: {error}"));
                    return;
                }
            }
        }
        grants.push(WrappedGrant {
            generation: grant.generation,
            sources,
            _textures: textures,
        });
    }

    fn program_frame(&mut self, generation: u32, buffer: usize) {
        match &mut self.active {
            Active::Shared { grants, shown } => {
                if grants.iter().any(|g| g.generation == generation) {
                    *shown = Some((generation, buffer));
                    // Older generations are no longer needed once a newer one shows.
                    grants.retain(|g| g.generation >= generation);
                    self.stats.content_frame();
                    self.dirty = true;
                }
            }
            Active::Frames {
                path,
                reader,
                source,
                scratch,
            } => {
                if reader.is_none() {
                    *reader = FrameReader::open(path).ok();
                }
                let Some(r) = reader else { return };
                match r.read(buffer as u32, scratch) {
                    Ok(header) => {
                        let size = (header.width, header.height);
                        if source.as_ref().is_none_or(|s| s.size() != size) {
                            *source = Some(self.blit.writable(&self.gpu.device, size));
                        }
                        if let Some(s) = source {
                            s.write(&self.gpu.queue, scratch);
                        }
                        self.stats.content_frame();
                        self.dirty = true;
                    }
                    Err(error) => tracing::debug!(%error, "frame not readable yet"),
                }
            }
            _ => {}
        }
    }

    fn pointer_input(&mut self, input: PointerInput) {
        let scale = self.visible.unwrap_or(1.0).max(0.1);
        // The pressed state comes from down/up events, not `buttons`: WebKit
        // fills `buttons` from the hardware state, which programmatic input
        // (tests, accessibility tools) does not change.
        match input.kind {
            PointerKind::Down => self.pointer.pressed = true,
            PointerKind::Up | PointerKind::Leave => self.pointer.pressed = false,
            PointerKind::Move | PointerKind::Wheel => {}
        }
        self.pointer.x = input.x;
        self.pointer.y = input.y;
        self.pointer.inside = input.kind != PointerKind::Leave;
        if let Active::Shader(alg) = &mut self.active {
            match input.kind {
                PointerKind::Wheel => alg.camera.zoom(input.delta.unwrap_or(0.0)),
                _ if self.pointer.pressed => {
                    if let Some((px, py)) = self.last_drag {
                        alg.camera.drag((input.x - px) / scale, (input.y - py) / scale);
                    }
                    self.last_drag = Some((input.x, input.y));
                }
                _ => self.last_drag = None,
            }
            self.dirty = true;
        }
    }

    /// The current content rendered off-screen at `size`, read back.
    fn capture(&mut self, size: (u32, u32)) -> Option<Image> {
        if matches!(self.active, Active::None) || size.0 == 0 || size.1 == 0 {
            return None;
        }
        let target = OffscreenTarget::new(&self.gpu.device, size, COLOR_FORMAT);
        // Capture the current moment without advancing time.
        let paused = std::mem::replace(&mut self.paused, true);
        let mut encoder = self.gpu.device.create_command_encoder(&Default::default());
        self.encode(&mut encoder, &target.view, size);
        self.paused = paused;
        self.gpu.queue.submit([encoder.finish()]);
        match target.read(&self.gpu.device, &self.gpu.queue) {
            Ok(image) => Some(image),
            Err(error) => {
                events::console(self.app, Level::Error, "app", format!("capture failed: {error}"));
                None
            }
        }
    }
}

/// Clears `target` to the empty-pane colour.
fn clear(encoder: &mut wgpu::CommandEncoder, target: &wgpu::TextureView) {
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("empty pane"),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: target,
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(wgpu::Color {
                    r: 0.03,
                    g: 0.035,
                    b: 0.045,
                    a: 1.0,
                }),
                store: wgpu::StoreOp::Store,
            },
        })],
        ..Default::default()
    });
}

fn surface_config((width, height): (u32, u32)) -> wgpu::SurfaceConfiguration {
    wgpu::SurfaceConfiguration {
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        format: COLOR_FORMAT,
        // Tag as sRGB so macOS colour-manages it like the web content.
        color_space: wgpu::SurfaceColorSpace::Srgb,
        width,
        height,
        present_mode: wgpu::PresentMode::Fifo,
        desired_maximum_frame_latency: 2,
        alpha_mode: wgpu::CompositeAlphaMode::Opaque,
        view_formats: vec![],
    }
}

/// Frame-rate bookkeeping, reported twice a second. `fps` counts content
/// frames: every drawn frame for shaders, frames delivered by a program.
struct Stats {
    since: Instant,
    content: u32,
    presented: u32,
    busy: Duration,
}

impl Stats {
    fn new() -> Self {
        Self {
            since: Instant::now(),
            content: 0,
            presented: 0,
            busy: Duration::ZERO,
        }
    }

    fn presented(&mut self, busy: Duration) {
        self.presented += 1;
        self.busy += busy;
    }

    fn content_frame(&mut self) {
        self.content += 1;
    }

    fn report(&mut self, state: RunState, size: (u32, u32), message: Option<String>) -> Option<OutputStatus> {
        let elapsed = self.since.elapsed();
        if elapsed < Duration::from_millis(500) {
            return None;
        }
        let status = OutputStatus {
            state,
            fps: self.content as f32 / elapsed.as_secs_f32(),
            frame_ms: if self.presented == 0 {
                0.0
            } else {
                self.busy.as_secs_f32() * 1000.0 / self.presented as f32
            },
            width: size.0,
            height: size.1,
            message,
        };
        *self = Self::new();
        Some(status)
    }
}
