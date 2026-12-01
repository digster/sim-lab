//! The compositor thread: owns the GPU device and fills the native layer.
//!
//! Other threads talk to it only through [`Command`]s on a channel, so the
//! GPU objects never leave this thread. While no pane is visible, or nothing
//! is loaded, or output is paused and nothing changed, it waits on the
//! channel instead of drawing. Otherwise FIFO presentation paces it to the
//! display.

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender};
use std::time::{Duration, Instant};

use simlab::gpu::{Gpu, metal_instance};
use simlab_core::params::ParamValues;
use simlab_core::{ParamSpec, ShaderOptions};
use simlab_render::{
    COLOR_FORMAT, CompileError, FrameInputs, Image, OffscreenTarget, Pointer, ShaderAlgorithm, SourceText,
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
    /// DOM `PointerEvent.buttons`. Not used for the camera (see
    /// `pointer_input`), but part of what native programs receive.
    #[expect(dead_code, reason = "forwarded to native programs once they run (M2)")]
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

pub enum Command {
    /// `request` is the open's number (see `AppState::request`); a load
    /// whose number is no longer current is dropped.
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

/// What the pane shows.
enum Active {
    None,
    Shader(Box<ShaderAlgorithm>),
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
    active: Active,
    paused: bool,
    /// Something changed that a paused pane must redraw for.
    dirty: bool,
    /// Pixels per point while the pane is visible.
    visible: Option<f32>,
    clock: Clock,
    pointer: Pointer,
    last_drag: Option<(f32, f32)>,
    /// The last load failed to compile.
    failed: bool,
    /// The newest open/close request number (shared with `AppState`).
    current_request: Arc<AtomicU64>,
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
    let mut c = Compositor {
        app,
        gpu,
        active: Active::None,
        paused: false,
        dirty: true,
        visible: None,
        clock: Clock::new(),
        pointer: Pointer::default(),
        last_drag: None,
        failed: false,
        current_request,
    };
    let mut configured: Option<(u32, u32)> = None;
    let mut stats = Stats::new();

    loop {
        // 1. Commands. Block when there is nothing to draw.
        let idle = c.visible.is_none() || (c.paused && !c.dirty);
        if idle {
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(command) => c.handle(command, layer),
                Err(RecvTimeoutError::Timeout) => continue,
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
        if c.visible.is_none() || (c.paused && !c.dirty) {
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
        stats.frame(started.elapsed());

        if let Some(status) = stats.report(c.state(), size) {
            events::status(app, status);
        }
    }
}

impl Compositor<'_> {
    fn state(&self) -> RunState {
        match (&self.active, self.paused) {
            (Active::None, _) if self.failed => RunState::Error,
            (Active::None, _) => RunState::Idle,
            (_, true) => RunState::Paused,
            _ => RunState::Running,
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
        match &mut self.active {
            Active::Shader(alg) => {
                alg.update(&self.gpu.queue, &inputs);
                alg.encode(&self.gpu.device, encoder, target, size);
            }
            Active::None => {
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
        }
    }

    fn is_current(&self, request: u64) -> bool {
        request == self.current_request.load(Ordering::SeqCst)
    }

    /// Sends the run state right away (paused or idle panes send no
    /// periodic status).
    fn announce(&self) {
        events::status(
            self.app,
            OutputStatus {
                state: self.state(),
                fps: 0.0,
                frame_ms: 0.0,
                width: 0,
                height: 0,
            },
        );
    }

    fn handle(&mut self, command: Command, layer: &LayerHandle) {
        let announce = matches!(
            command,
            Command::SetPaused(_) | Command::Clear { .. } | Command::LoadShader { .. }
        );
        self.handle_inner(command, layer);
        if announce {
            self.announce();
        }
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
                        self.failed = false;
                        alg.set_params(&self.gpu.queue, &values);
                        let mesh = alg.uses_mesh();
                        self.active = Active::Shader(Box::new(alg));
                        self.clock = Clock::new();
                        self.paused = false;
                        Ok(mesh)
                    }
                    Err(error) => {
                        self.active = Active::None;
                        self.failed = true;
                        Err(LoadError::Compile(error))
                    }
                };
                self.dirty = true;
                let _ = reply.send(answer);
            }
            Command::Clear { request } if !self.is_current(request) => {}
            Command::Clear { .. } => {
                self.active = Active::None;
                self.failed = false;
                self.dirty = true;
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
        }
        self.dirty = true;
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

/// Frame-rate bookkeeping, reported twice a second.
struct Stats {
    since: Instant,
    frames: u32,
    busy: Duration,
}

impl Stats {
    fn new() -> Self {
        Self {
            since: Instant::now(),
            frames: 0,
            busy: Duration::ZERO,
        }
    }

    fn frame(&mut self, busy: Duration) {
        self.frames += 1;
        self.busy += busy;
    }

    fn report(&mut self, state: RunState, size: (u32, u32)) -> Option<OutputStatus> {
        let elapsed = self.since.elapsed();
        if elapsed < Duration::from_millis(500) {
            return None;
        }
        let status = OutputStatus {
            state,
            fps: self.frames as f32 / elapsed.as_secs_f32(),
            frame_ms: if self.frames == 0 {
                0.0
            } else {
                self.busy.as_secs_f32() * 1000.0 / self.frames as f32
            },
            width: size.0,
            height: size.1,
        };
        *self = Self::new();
        Some(status)
    }
}
