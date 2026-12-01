//! `p0-renderer`: the "separate program" half of P0.
//!
//! It stands in for a game-style native renderer: its own process, its own
//! wgpu device, drawing into the IOSurface the app shares with it. It follows
//! the native-program contract from `docs/PLAN.md` §6:
//!
//! - `SIMLAB_SURFACE_SERVICE` names where to fetch the shared surface;
//! - control messages (new surface, pointer input, quit) arrive on stdin as
//!   JSON lines;
//! - logs go to stderr; protocol replies (acks) go to stdout.

use std::io::{BufRead, Write};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use p0_shared::gpu::Gpu;
use p0_shared::protocol::{FromProgram, PointerKind, ToProgram};
use p0_shared::rendezvous::{SurfaceGrant, request_surface};
use p0_shared::surface::TEXTURE_FORMAT;
use tracing_subscriber::EnvFilter;

/// Pace frames at ~60 Hz. There is no display link off-screen, so a simple
/// deadline loop stands in for vsync.
const FRAME_INTERVAL: Duration = Duration::from_micros(16_667);

/// Uniforms shared with `renderer.wgsl`; layout must match the WGSL struct.
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Uniforms {
    resolution: [f32; 2],
    pointer: [f32; 2],
    time: f32,
    pressed: f32,
    _pad: [f32; 2],
}

/// The IOSurface currently being rendered into, wrapped for wgpu.
struct Target {
    grant: SurfaceGrant,
    view: wgpu::TextureView,
    // Kept alive for as long as the view is used.
    _texture: wgpu::Texture,
}

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with_writer(std::io::stderr)
        .with_target(false)
        .init();

    if let Err(error) = run() {
        tracing::error!(%error, "renderer stopped");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let service = std::env::var(p0_shared::ENV_SURFACE_SERVICE)
        .map_err(|_| format!("{} is not set; start me from the app", p0_shared::ENV_SURFACE_SERVICE))?;

    let gpu = Gpu::new_headless("p0-renderer")?;
    let pipeline = Pipeline::new(&gpu.device);
    let mut target = acquire(&gpu.device, &service)?;

    let messages = spawn_stdin_reader();
    let mut stdout = std::io::stdout().lock();
    let mut uniforms = Uniforms {
        resolution: [target.grant.surface.width() as f32, target.grant.surface.height() as f32],
        pointer: [-1.0, -1.0],
        time: 0.0,
        pressed: 0.0,
        _pad: [0.0; 2],
    };

    let start = Instant::now();
    let mut next_frame = Instant::now();
    let mut frame: u64 = 0;

    loop {
        // 1. Apply everything the app sent since the last frame.
        loop {
            match messages.try_recv() {
                Ok(ToProgram::Quit) | Err(mpsc::TryRecvError::Disconnected) => {
                    tracing::info!(frames = frame, "quitting");
                    return Ok(());
                }
                Ok(ToProgram::Surface { generation, .. }) if generation > target.grant.generation => {
                    target = acquire(&gpu.device, &service)?;
                    uniforms.resolution = [target.grant.surface.width() as f32, target.grant.surface.height() as f32];
                }
                Ok(ToProgram::Surface { .. }) => {}
                Ok(ToProgram::Pointer { kind, x, y, buttons }) => {
                    uniforms.pointer = if kind == PointerKind::Leave { [-1.0, -1.0] } else { [x, y] };
                    uniforms.pressed = if buttons & 1 != 0 { 1.0 } else { 0.0 };
                    // Echo it so the app can confirm input reached this process.
                    write_line(&mut stdout, &FromProgram::PointerAck { kind, x, y });
                }
                Err(mpsc::TryRecvError::Empty) => break,
            }
        }

        // 2. Draw into the shared surface and wait for the GPU, so the frame
        //    is complete before the next one starts.
        uniforms.time = start.elapsed().as_secs_f32();
        pipeline.draw(&gpu, &target.view, &uniforms);
        frame += 1;
        if frame == 1 || frame.is_multiple_of(600) {
            write_line(
                &mut stdout,
                &FromProgram::Rendering {
                    generation: target.grant.generation,
                    frame,
                },
            );
        }

        // 3. Pace.
        next_frame += FRAME_INTERVAL;
        let now = Instant::now();
        if next_frame > now {
            std::thread::sleep(next_frame - now);
        } else {
            next_frame = now;
        }
    }
}

/// Fetches the app's current surface and wraps it as a render target.
fn acquire(device: &wgpu::Device, service: &str) -> Result<Target, Box<dyn std::error::Error>> {
    let grant = request_surface(service)?;
    let texture = grant.surface.create_texture(
        device,
        wgpu::TextureUsages::RENDER_ATTACHMENT,
        "shared surface (renderer side)",
    )?;
    let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
    tracing::info!(
        generation = grant.generation,
        id = grant.surface.id(),
        width = grant.surface.width(),
        height = grant.surface.height(),
        "rendering into shared surface"
    );
    Ok(Target {
        grant,
        view,
        _texture: texture,
    })
}

fn write_line(out: &mut impl Write, msg: &FromProgram) {
    // A closed stdout means the app is gone; stdin EOF will end the loop.
    let _ = out.write_all(msg.to_line().as_bytes());
    let _ = out.flush();
}

/// Reads JSON lines from stdin on a thread. The channel disconnects at EOF,
/// which is how the renderer notices the app has exited.
fn spawn_stdin_reader() -> mpsc::Receiver<ToProgram> {
    let (tx, rx) = mpsc::channel();
    std::thread::Builder::new()
        .name("stdin".into())
        .spawn(move || {
            for line in std::io::stdin().lock().lines() {
                let Ok(line) = line else { break };
                match serde_json::from_str::<ToProgram>(&line) {
                    Ok(msg) => {
                        if tx.send(msg).is_err() {
                            break;
                        }
                    }
                    Err(error) => tracing::warn!(%error, line, "ignoring malformed control line"),
                }
            }
        })
        .expect("spawn stdin thread");
    rx
}

/// A full-screen triangle running `renderer.wgsl`.
struct Pipeline {
    pipeline: wgpu::RenderPipeline,
    uniforms: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
}

impl Pipeline {
    fn new(device: &wgpu::Device) -> Self {
        let shader = device.create_shader_module(wgpu::include_wgsl!("renderer.wgsl"));
        let uniforms = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("renderer uniforms"),
            size: std::mem::size_of::<Uniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("renderer"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("renderer"),
            layout: &layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforms.as_entire_binding(),
            }],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("renderer"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("renderer"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                targets: &[Some(TEXTURE_FORMAT.into())],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        Self {
            pipeline,
            uniforms,
            bind_group,
        }
    }

    fn draw(&self, gpu: &Gpu, view: &wgpu::TextureView, uniforms: &Uniforms) {
        gpu.queue.write_buffer(&self.uniforms, 0, bytemuck::bytes_of(uniforms));
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("renderer"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.bind_group, &[]);
            pass.draw(0..3, 0..1);
        }
        gpu.queue.submit([encoder.finish()]);
        // Block until done: the app may sample the surface at any moment, and a
        // finished frame keeps tearing to a minimum without extra signalling.
        let _ = gpu.device.poll(wgpu::PollType::wait_indefinitely());
    }
}
