//! The view: an orbit camera, the stars drawn as additive splats into a
//! light buffer and tone mapped (`view.wgsl`), into Sim Lab's shared
//! surface, or into a frame file when `SIMLAB_FRAMES` is set (as
//! `scripts/headless/run_native.py --output frames` does), so the program
//! can be checked without the app.

use glam::{Mat4, Vec3};
use simlab::frames::FrameWriter;
use simlab::gpu::Gpu;
use simlab::protocol::PointerKind;
use simlab::{Program, SharedTarget};

use crate::gravity::Body;

const LIGHT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

/// An orbit camera around the origin: drag to turn, wheel to zoom.
pub struct Camera {
    pub yaw: f32,
    pub pitch: f32,
    pub distance: f32,
    dragging: Option<(f32, f32)>,
}

impl Camera {
    pub fn new(yaw: f32, pitch: f32, distance: f32) -> Self {
        Self {
            yaw,
            pitch,
            distance,
            dragging: None,
        }
    }

    pub fn pointer(&mut self, kind: PointerKind, x: f32, y: f32, delta: Option<f32>) {
        match kind {
            PointerKind::Down => self.dragging = Some((x, y)),
            PointerKind::Up | PointerKind::Leave => self.dragging = None,
            PointerKind::Move => {
                if let Some((px, py)) = self.dragging {
                    self.yaw -= (x - px) * 0.25;
                    self.pitch = (self.pitch + (y - py) * 0.25).clamp(-89.0, 89.0);
                    self.dragging = Some((x, y));
                }
            }
            PointerKind::Wheel => {
                self.distance = (self.distance * (1.0 + delta.unwrap_or(0.0) * 0.001)).clamp(1.0, 60.0);
            }
        }
    }

    fn eye(&self) -> Vec3 {
        let (y, p) = (self.yaw.to_radians(), self.pitch.to_radians());
        Vec3::new(p.cos() * y.sin(), p.sin(), p.cos() * y.cos()) * self.distance
    }
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct FrameUniforms {
    view_proj: [f32; 16],
    screen: [f32; 4],
}

/// Where frames go: the app's shared surfaces, or a frame file.
enum Output {
    Surface(SharedTarget),
    Frames {
        writer: FrameWriter,
        texture: wgpu::Texture,
        view: wgpu::TextureView,
        readback: wgpu::Buffer,
        bytes_per_row: u32,
    },
}

impl Output {
    fn size(&self) -> (u32, u32) {
        match self {
            Output::Surface(target) => target.size(),
            Output::Frames { writer, .. } => writer.size(),
        }
    }

    fn format(&self) -> wgpu::TextureFormat {
        match self {
            Output::Surface(target) => target.format(),
            Output::Frames { .. } => wgpu::TextureFormat::Rgba8Unorm,
        }
    }
}

pub struct View {
    pub program: Program,
    pub camera: Camera,
    pub gpu: Gpu,
    output: Output,
    uniforms: wgpu::Buffer,
    frame_group: wgpu::BindGroup,
    stars: wgpu::RenderPipeline,
    tone: wgpu::RenderPipeline,
    tone_layout: wgpu::BindGroupLayout,
    light: wgpu::TextureView,
    light_group: wgpu::BindGroup,
}

impl View {
    pub fn new(camera: Camera) -> Self {
        let program = Program::connect();
        let gpu = Gpu::new_headless("gpu-direct").expect("a Metal device");
        let device = &gpu.device;
        let output = if std::env::var(simlab::program::env::FRAMES).is_ok() {
            let (width, height) = program.size();
            let writer = program.frame_writer(width, height).expect("a frame file");
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("frame"),
                size: wgpu::Extent3d {
                    width,
                    height,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
                view_formats: &[],
            });
            let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
            let bytes_per_row = (width * 4).div_ceil(align) * align;
            let readback = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("frame readback"),
                size: u64::from(bytes_per_row) * u64::from(height),
                usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                mapped_at_creation: false,
            });
            Output::Frames {
                writer,
                view: texture.create_view(&Default::default()),
                texture,
                readback,
                bytes_per_row,
            }
        } else {
            Output::Surface(program.shared_target(device).expect("shared surfaces from Sim Lab"))
        };

        let shader = device.create_shader_module(wgpu::include_wgsl!("view.wgsl"));
        let uniforms = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("frame"),
            size: std::mem::size_of::<FrameUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let frame_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("frame"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let frame_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("frame"),
            layout: &frame_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforms.as_entire_binding(),
            }],
        });
        let tone_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("light"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            }],
        });
        let layout = |group: &wgpu::BindGroupLayout| {
            device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: None,
                bind_group_layouts: &[Some(group)],
                immediate_size: 0,
            })
        };
        // Additive: every star's light adds to what is there.
        let add = wgpu::BlendComponent {
            src_factor: wgpu::BlendFactor::One,
            dst_factor: wgpu::BlendFactor::One,
            operation: wgpu::BlendOperation::Add,
        };
        let stars = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("stars"),
            layout: Some(&layout(&frame_layout)),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_star"),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<Body>() as u64,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &wgpu::vertex_attr_array![0 => Float32x4, 1 => Float32x4],
                })],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_star"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: LIGHT,
                    blend: Some(wgpu::BlendState { color: add, alpha: add }),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let tone = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("tone map"),
            layout: Some(&layout(&tone_layout)),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_full"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_tone"),
                targets: &[Some(output.format().into())],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let (light, light_group) = Self::light_target(device, &tone_layout, output.size());
        eprintln!("gpu-direct: rendering {}x{}", output.size().0, output.size().1);
        Self {
            program,
            camera,
            gpu,
            output,
            uniforms,
            frame_group,
            stars,
            tone,
            tone_layout,
            light,
            light_group,
        }
    }

    fn light_target(
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        (width, height): (u32, u32),
    ) -> (wgpu::TextureView, wgpu::BindGroup) {
        let view = device
            .create_texture(&wgpu::TextureDescriptor {
                label: Some("light"),
                size: wgpu::Extent3d {
                    width: width.max(1),
                    height: height.max(1),
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: LIGHT,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            })
            .create_view(&Default::default());
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("light"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(&view),
            }],
        });
        (view, group)
    }

    /// Picks up new surfaces after the pane is resized.
    pub fn resized(&mut self) {
        if let Output::Surface(target) = &mut self.output
            && target.refresh(&self.gpu.device).expect("resized surfaces")
        {
            let (light, group) = Self::light_target(&self.gpu.device, &self.tone_layout, target.size());
            self.light = light;
            self.light_group = group;
        }
    }

    /// Draws `count` bodies from the simulation's buffer and hands the frame
    /// to the app. `brightness` scales the light each star adds.
    pub fn draw(&mut self, bodies: &wgpu::Buffer, count: u32, brightness: f32) {
        let (width, height) = self.output.size();
        let eye = self.camera.eye();
        let view = glam::camera::rh::view::look_at_mat4(eye, Vec3::ZERO, Vec3::Y);
        let proj = glam::camera::rh::proj::directx::perspective(
            40f32.to_radians(),
            width as f32 / height.max(1) as f32,
            0.05,
            200.0,
        );
        let view_proj: Mat4 = proj * view;
        // A star's half-width: about 1.5 CSS pixels whatever the pane's
        // resolution (Retina panes have twice the pixels).
        let half = (height as f32 / 520.0).max(1.5);
        // Light per star falling as 1/√n, as in the 2D views, but twice
        // theirs: a Gaussian splat spreads it over several pixels (one of
        // half-width s holds π s²/4 of its peak), and disks seen at a slant
        // look sparser.
        let per_star = brightness * 2.4 * (2000.0 / count.max(1) as f32).sqrt() * (half / 1.5).powi(2)
            / (std::f32::consts::PI * half * half / 4.0);
        let uniforms = FrameUniforms {
            view_proj: view_proj.to_cols_array(),
            screen: [width as f32, height as f32, half, per_star],
        };
        self.gpu
            .queue
            .write_buffer(&self.uniforms, 0, bytemuck::bytes_of(&uniforms));

        let target = match &self.output {
            Output::Surface(target) => target.view(),
            Output::Frames { view, .. } => view,
        };
        let mut encoder = self.gpu.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("stars"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.light,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.stars);
            pass.set_bind_group(0, &self.frame_group, &[]);
            pass.set_vertex_buffer(0, bodies.slice(..));
            pass.draw(0..6, 0..count);
        }
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("tone map"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.tone);
            pass.set_bind_group(0, &self.light_group, &[]);
            pass.draw(0..3, 0..1);
        }
        self.gpu.queue.submit([encoder.finish()]);
        self.present();
    }

    fn present(&mut self) {
        match &mut self.output {
            Output::Surface(target) => target.present(&self.gpu.device),
            Output::Frames {
                writer,
                texture,
                readback,
                bytes_per_row,
                ..
            } => {
                let (width, height) = writer.size();
                let mut encoder = self.gpu.device.create_command_encoder(&Default::default());
                encoder.copy_texture_to_buffer(
                    texture.as_image_copy(),
                    wgpu::TexelCopyBufferInfo {
                        buffer: readback,
                        layout: wgpu::TexelCopyBufferLayout {
                            offset: 0,
                            bytes_per_row: Some(*bytes_per_row),
                            rows_per_image: Some(height),
                        },
                    },
                    texture.size(),
                );
                self.gpu.queue.submit([encoder.finish()]);
                let slice = readback.slice(..);
                slice.map_async(wgpu::MapMode::Read, |_| {});
                self.gpu
                    .device
                    .poll(wgpu::PollType::wait_indefinitely())
                    .expect("frame readback");
                let mut rgba = Vec::with_capacity((width * height * 4) as usize);
                {
                    let data = slice.get_mapped_range().expect("mapped frame");
                    for row in data.chunks(*bytes_per_row as usize).take(height as usize) {
                        rgba.extend_from_slice(&row[..(width * 4) as usize]);
                    }
                }
                readback.unmap();
                let message = writer.write(&rgba).expect("frame written");
                simlab::program::emit(&message);
            }
        }
    }
}
