//! The compositor thread: fills the native layer every display frame.
//!
//! Two sources share one wgpu device and one `CAMetalLayer`:
//! - `Shader`: the app's own animated WGSL water shader;
//! - `Process`: the IOSurface the renderer process draws into, wrapped as a
//!   texture and drawn as a full-screen quad.
//!
//! Present mode is FIFO, so `get_current_texture` blocks on the next free
//! drawable and the loop runs at the display's refresh rate.

use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use p0_shared::gpu::{Gpu, metal_instance};
use p0_shared::rendezvous::SurfaceGrant;
use p0_shared::surface::TEXTURE_FORMAT;
use wgpu::CurrentSurfaceTexture;

use crate::native_layer::LayerHandle;
use crate::state::{AppState, Source};

/// Uniforms for `water` in `compositor.wgsl`; layout must match.
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct WaterUniforms {
    resolution: [f32; 2],
    pointer: [f32; 2],
    time: f32,
    pressed: f32,
    _pad: [f32; 2],
}

pub fn spawn(state: Arc<AppState>, layer: LayerHandle) {
    std::thread::Builder::new()
        .name("compositor".into())
        .spawn(move || {
            if let Err(error) = run(&state, layer) {
                tracing::error!(%error, "compositor stopped");
            }
        })
        .expect("spawn compositor thread");
}

/// The shared surface currently wrapped for sampling.
struct SharedTexture {
    generation: u32,
    bind_group: wgpu::BindGroup,
}

fn run(state: &AppState, layer: LayerHandle) -> Result<(), Box<dyn std::error::Error>> {
    let instance = metal_instance();
    // SAFETY: the pointer is a live CAMetalLayer; wgpu retains it, so it
    // outlives the surface even if the view is torn down first.
    let surface =
        unsafe { instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::CoreAnimationLayer(layer.as_ptr()))? };
    let gpu = Gpu::new(instance, Some(&surface), "p0-app compositor")?;
    let passes = Passes::new(&gpu.device);

    let mut configured: Option<(u32, u32)> = None;
    let mut shared: Option<SharedTexture> = None;
    let start = Instant::now();
    let mut fps_window = (Instant::now(), 0u32);

    while !state.is_quitting() {
        // 1. Match the drawable to the layer's current pixel size.
        let size = layer.pixel_size();
        if size.0 == 0 || size.1 == 0 {
            std::thread::sleep(Duration::from_millis(16));
            continue;
        }
        if configured != Some(size) {
            surface.configure(&gpu.device, &surface_config(size));
            configured = Some(size);
            tracing::debug!(width = size.0, height = size.1, "drawable resized");
        }

        // 2. Wait for a drawable (this is the vsync pacing).
        let frame = match surface.get_current_texture() {
            CurrentSurfaceTexture::Success(frame) | CurrentSurfaceTexture::Suboptimal(frame) => frame,
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => {
                std::thread::sleep(Duration::from_millis(16));
                continue;
            }
            other => {
                tracing::debug!(?other, "surface needs reconfiguring");
                configured = None;
                continue;
            }
        };
        let view = frame.texture.create_view(&wgpu::TextureViewDescriptor::default());

        // 3. Draw the selected source.
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("output pane"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color {
                            r: 0.02,
                            g: 0.02,
                            b: 0.03,
                            a: 1.0,
                        }),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });

            match state.source() {
                Source::Shader => {
                    let pointer = *state.pointer.lock().unwrap();
                    let uniforms = WaterUniforms {
                        resolution: [size.0 as f32, size.1 as f32],
                        pointer: if pointer.inside { [pointer.x, pointer.y] } else { [-1.0, -1.0] },
                        time: start.elapsed().as_secs_f32(),
                        pressed: if pointer.pressed { 1.0 } else { 0.0 },
                        _pad: [0.0; 2],
                    };
                    gpu.queue.write_buffer(&passes.water_uniforms, 0, bytemuck::bytes_of(&uniforms));
                    pass.set_pipeline(&passes.water);
                    pass.set_bind_group(0, &passes.water_bind_group, &[]);
                    pass.draw(0..3, 0..1);
                }
                Source::Process => {
                    let grant = state.display.lock().unwrap().clone();
                    if let Some(grant) = grant
                        && shared.as_ref().map(|s| s.generation) != Some(grant.generation) {
                            shared = Some(passes.wrap_shared(&gpu.device, &grant)?);
                            state.stats.shown_generation.store(grant.generation, Ordering::Relaxed);
                        }
                    if let Some(shared) = &shared {
                        pass.set_pipeline(&passes.blit);
                        pass.set_bind_group(0, &shared.bind_group, &[]);
                        pass.draw(0..3, 0..1);
                    }
                }
            }
        }
        gpu.queue.submit([encoder.finish()]);
        gpu.queue.present(frame);

        let frames = state.stats.frames.fetch_add(1, Ordering::Relaxed) + 1;
        fps_window.1 += 1;
        if fps_window.0.elapsed() >= Duration::from_secs(5) {
            let fps = fps_window.1 as f64 / fps_window.0.elapsed().as_secs_f64();
            tracing::debug!(fps = format!("{fps:.1}"), frames, "compositor");
            fps_window = (Instant::now(), 0);
        }
    }
    Ok(())
}

fn surface_config((width, height): (u32, u32)) -> wgpu::SurfaceConfiguration {
    wgpu::SurfaceConfiguration {
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        // Non-sRGB, like the shared surface: shaders write display-ready values.
        format: TEXTURE_FORMAT,
        // Tag the layer as sRGB so macOS colour-manages it the same way as the
        // web content drawn over it.
        color_space: wgpu::SurfaceColorSpace::Srgb,
        width,
        height,
        present_mode: wgpu::PresentMode::Fifo,
        desired_maximum_frame_latency: 2,
        alpha_mode: wgpu::CompositeAlphaMode::Opaque,
        view_formats: vec![],
    }
}

/// Pipelines and their fixed resources.
struct Passes {
    water: wgpu::RenderPipeline,
    water_uniforms: wgpu::Buffer,
    water_bind_group: wgpu::BindGroup,
    blit: wgpu::RenderPipeline,
    blit_layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

impl Passes {
    fn new(device: &wgpu::Device) -> Self {
        let shader = device.create_shader_module(wgpu::include_wgsl!("compositor.wgsl"));

        let water_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("water"),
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
        let water_uniforms = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("water uniforms"),
            size: std::mem::size_of::<WaterUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let water_bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("water"),
            layout: &water_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: water_uniforms.as_entire_binding(),
            }],
        });

        let blit_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("blit"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("shared surface"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        let pipeline = |label: &str, layout: &wgpu::BindGroupLayout, fs: &str| {
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(label),
                bind_group_layouts: &[Some(layout)],
                immediate_size: 0,
            });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &shader,
                    entry_point: Some("vs_fullscreen"),
                    buffers: &[],
                    compilation_options: Default::default(),
                },
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some(fs),
                    targets: &[Some(TEXTURE_FORMAT.into())],
                    compilation_options: Default::default(),
                }),
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };

        Self {
            water: pipeline("water", &water_layout, "fs_water"),
            water_uniforms,
            water_bind_group,
            blit: pipeline("blit", &blit_layout, "fs_blit"),
            blit_layout,
            sampler,
        }
    }

    /// Wraps a newly granted shared surface for sampling.
    fn wrap_shared(&self, device: &wgpu::Device, grant: &SurfaceGrant) -> Result<SharedTexture, Box<dyn std::error::Error>> {
        let texture = grant.surface.create_texture(
            device,
            wgpu::TextureUsages::TEXTURE_BINDING,
            "shared surface (app side)",
        )?;
        let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("blit"),
            layout: &self.blit_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
            ],
        });
        tracing::info!(
            generation = grant.generation,
            id = grant.surface.id(),
            width = grant.surface.width(),
            height = grant.surface.height(),
            "showing shared surface"
        );
        Ok(SharedTexture {
            generation: grant.generation,
            bind_group,
        })
    }
}
