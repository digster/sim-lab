//! What the Sand and Snow programs share: an orbit camera onto grains drawn
//! as shadowed spheres, on a floor under a sky.
//!
//! A simulation fills a slice of [`Grain`]s each frame and calls
//! [`View::draw`] (or, if it runs on the GPU, writes them into a buffer of
//! its own and calls [`View::draw_buffer`]); the view handles the rest of
//! being a Sim Lab program:
//! the shared GPU surface (and new surfaces when the pane is resized), the
//! orbit camera (drag, wheel, arrow keys), pausing and quitting. Run with
//! `SIMLAB_FRAMES` set instead (as `scripts/headless/run_native.py
//! --output frames` does) and it renders offscreen and writes frames, so a
//! program can be checked without the app.

use std::time::{Duration, Instant};

use glam::{Mat4, Vec3};
use simlab::frames::FrameWriter;
use simlab::gpu::Gpu;
use simlab::protocol::{PointerKind, ToProgram};
use simlab::{Program, SharedTarget};

pub use glam;
pub use simlab;

const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
const SHADOW_SIZE: u32 = 2048;

/// One grain as the renderer sees it.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Grain {
    pub centre: [f32; 3],
    pub radius: f32,
    /// Albedo, in linear light.
    pub colour: [f32; 3],
    /// How open the grain is to the sky, 0..1: a cheap ambient occlusion
    /// the simulation works out (grains buried in a pile get less skylight).
    pub open: f32,
}

/// Where things are: the floor, and the region the sun's shadow map covers.
#[derive(Clone, Copy, Debug)]
pub struct Stage {
    /// Height of the floor.
    pub floor: f32,
    /// Half-width of the square of floor drawn.
    pub floor_half: f32,
    /// Centre and radius of the region that casts and receives shadows.
    pub focus: Vec3,
    pub reach: f32,
    /// Direction towards the sun.
    pub sun: Vec3,
    /// A wall to draw, if any: a slab facing +x (towards the cameras the
    /// programs start with) at this x, this half-width in z and this height
    /// (the simulation decides what it does).
    pub wall: Option<Wall>,
}

#[derive(Clone, Copy, Debug)]
pub struct Wall {
    pub x: f32,
    pub half_width: f32,
    pub height: f32,
}

/// Where a frame's grains come from.
enum Instances<'a> {
    Slice(&'a [Grain]),
    Buffer(&'a wgpu::Buffer, u32),
}

/// An orbit camera around a target, steered by drags, the wheel and keys.
#[derive(Clone, Debug)]
pub struct Camera {
    pub yaw: f32,
    pub pitch: f32,
    pub distance: f32,
    pub target: Vec3,
    /// Vertical field of view, degrees.
    pub fov: f32,
    dragging: Option<(f32, f32)>,
}

impl Camera {
    pub fn new(yaw: f32, pitch: f32, distance: f32, target: Vec3) -> Self {
        Self {
            yaw,
            pitch,
            distance,
            target,
            fov: 40.0,
            dragging: None,
        }
    }

    pub fn eye(&self) -> Vec3 {
        let (y, p) = (self.yaw.to_radians(), self.pitch.to_radians());
        self.target + Vec3::new(p.cos() * y.sin(), p.sin(), p.cos() * y.cos()) * self.distance
    }

    fn pointer(&mut self, kind: PointerKind, x: f32, y: f32, delta: Option<f32>) {
        match kind {
            PointerKind::Down => self.dragging = Some((x, y)),
            PointerKind::Up | PointerKind::Leave => self.dragging = None,
            PointerKind::Move => {
                if let Some((px, py)) = self.dragging {
                    self.yaw -= (x - px) * 0.25;
                    self.pitch = (self.pitch + (y - py) * 0.25).clamp(-5.0, 85.0);
                    self.dragging = Some((x, y));
                }
            }
            PointerKind::Wheel => {
                self.distance = (self.distance * (1.0 + delta.unwrap_or(0.0) * 0.001)).clamp(0.3, 30.0);
            }
        }
    }

    /// Arrow keys or WASD held: orbit at a steady rate.
    fn keys(&mut self, program: &Program, seconds: f32) {
        let held = |codes: [&str; 2]| codes.iter().any(|c| program.key_down(c));
        let rate = 60.0 * seconds;
        if held(["ArrowLeft", "KeyA"]) {
            self.yaw += rate;
        }
        if held(["ArrowRight", "KeyD"]) {
            self.yaw -= rate;
        }
        if held(["ArrowUp", "KeyW"]) {
            self.pitch = (self.pitch + rate * 0.5).clamp(-5.0, 85.0);
        }
        if held(["ArrowDown", "KeyS"]) {
            self.pitch = (self.pitch - rate * 0.5).clamp(-5.0, 85.0);
        }
    }
}

/// Where frames go: the app's shared surfaces, or a frame file.
enum Output {
    Surface(SharedTarget),
    Frames {
        writer: FrameWriter,
        view: wgpu::TextureView,
        texture: wgpu::Texture,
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

    fn view(&self) -> &wgpu::TextureView {
        match self {
            Output::Surface(target) => target.view(),
            Output::Frames { view, .. } => view,
        }
    }
}

/// The program's window: input in, frames out.
pub struct View {
    pub program: Program,
    pub camera: Camera,
    gpu: Gpu,
    output: Output,
    renderer: Renderer,
    last: Instant,
}

impl View {
    /// Connects to Sim Lab and sets up rendering. Panics without a GPU or
    /// without an output (the program is meant to be run by the app).
    pub fn new(label: &str, camera: Camera) -> Self {
        let program = Program::connect();
        let gpu = Gpu::new_headless(label).expect("a Metal device");
        let output = if std::env::var(simlab::program::env::FRAMES).is_ok() {
            let (width, height) = program.size();
            let writer = program.frame_writer(width, height).expect("a frame file");
            let texture = gpu.device.create_texture(&wgpu::TextureDescriptor {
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
            let readback = gpu.device.create_buffer(&wgpu::BufferDescriptor {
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
            Output::Surface(program.shared_target(&gpu.device).expect("shared surfaces from Sim Lab"))
        };
        let renderer = Renderer::new(&gpu.device, output.format(), output.size());
        eprintln!("{label}: rendering {}x{}", output.size().0, output.size().1);
        Self {
            program,
            camera,
            gpu,
            output,
            renderer,
            last: Instant::now(),
        }
    }

    /// Handles what the view owns (new surfaces, camera input, keys held)
    /// and returns every message, for the simulation's own use. `None` once
    /// the app has asked the program to quit.
    pub fn poll(&mut self) -> Option<Vec<ToProgram>> {
        let events = self.program.events();
        for event in &events {
            match event {
                ToProgram::Surface { .. } => {
                    if let Output::Surface(target) = &mut self.output {
                        if target.refresh(&self.gpu.device).expect("resized surfaces") {
                            self.renderer.resize(&self.gpu.device, target.size());
                        }
                    }
                }
                ToProgram::Pointer { kind, x, y, delta, .. } => self.camera.pointer(*kind, *x, *y, *delta),
                ToProgram::Quit => return None,
                _ => {}
            }
        }
        let now = Instant::now();
        self.camera.keys(&self.program, (now - self.last).as_secs_f32());
        self.last = now;
        Some(events)
    }

    /// The GPU the view draws with, for a simulation that runs on it too.
    pub fn gpu(&self) -> &Gpu {
        &self.gpu
    }

    /// Draws one frame of grains and hands it to the app.
    pub fn draw(&mut self, grains: &[Grain], stage: &Stage) {
        self.present(Instances::Slice(grains), stage);
    }

    /// Draws `count` grains from a buffer on the view's GPU (laid out as
    /// [`Grain`]s, with `VERTEX` usage) and hands the frame to the app.
    pub fn draw_buffer(&mut self, grains: &wgpu::Buffer, count: u32, stage: &Stage) {
        self.present(Instances::Buffer(grains, count), stage);
    }

    fn present(&mut self, grains: Instances<'_>, stage: &Stage) {
        self.renderer
            .render(&self.gpu, self.output.view(), self.output.size(), &self.camera, grains, stage);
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

/// Sleeps out the rest of a frame at a steady rate.
pub struct Pace {
    next: Instant,
    frame: Duration,
}

impl Pace {
    pub fn new(fps: f64) -> Self {
        Self {
            next: Instant::now(),
            frame: Duration::from_secs_f64(1.0 / fps),
        }
    }

    pub fn wait(&mut self) {
        self.next += self.frame;
        match self.next.checked_duration_since(Instant::now()) {
            Some(wait) => std::thread::sleep(wait),
            None => self.next = Instant::now(),
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct FrameUniforms {
    view_proj: [f32; 16],
    light_proj: [f32; 16],
    camera: [f32; 4],
    camera_right: [f32; 4],
    camera_up: [f32; 4],
    sun: [f32; 4],
    light_right: [f32; 4],
    light_up: [f32; 4],
    resolution: [f32; 4],
    inverse_view_proj: [f32; 16],
    // x, half-width, height, 1 if there is a wall.
    wall: [f32; 4],
}

struct Renderer {
    uniforms: wgpu::Buffer,
    frame_group: wgpu::BindGroup,
    shadow_group: wgpu::BindGroup,
    shadow_view: wgpu::TextureView,
    backdrop: wgpu::RenderPipeline,
    spheres: wgpu::RenderPipeline,
    shadow: wgpu::RenderPipeline,
    instances: wgpu::Buffer,
    capacity: usize,
    depth: wgpu::TextureView,
}

impl Renderer {
    fn new(device: &wgpu::Device, format: wgpu::TextureFormat, size: (u32, u32)) -> Self {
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
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let shadow_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("shadow map"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Depth,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Comparison),
                    count: None,
                },
            ],
        });
        let frame_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("frame"),
            layout: &frame_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforms.as_entire_binding(),
            }],
        });
        let shadow_texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("shadow map"),
            size: wgpu::Extent3d {
                width: SHADOW_SIZE,
                height: SHADOW_SIZE,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: DEPTH,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let shadow_view = shadow_texture.create_view(&Default::default());
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("shadow"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            compare: Some(wgpu::CompareFunction::LessEqual),
            ..Default::default()
        });
        let shadow_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("shadow map"),
            layout: &shadow_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&shadow_view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&sampler),
                },
            ],
        });
        let main_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("main"),
            bind_group_layouts: &[Some(&frame_layout), Some(&shadow_layout)],
            immediate_size: 0,
        });
        let shadow_only = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("shadow"),
            bind_group_layouts: &[Some(&frame_layout)],
            immediate_size: 0,
        });
        let grain_layout = [Some(wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<Grain>() as u64,
            step_mode: wgpu::VertexStepMode::Instance,
            attributes: &wgpu::vertex_attr_array![0 => Float32x4, 1 => Float32x4],
        })];
        let depth = |compare| {
            Some(wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(true),
                depth_compare: Some(compare),
                stencil: Default::default(),
                bias: Default::default(),
            })
        };
        let backdrop = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("backdrop"),
            layout: Some(&main_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_backdrop"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_backdrop"),
                targets: &[Some(format.into())],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: depth(wgpu::CompareFunction::Always),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let spheres = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("spheres"),
            layout: Some(&main_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_sphere"),
                buffers: &grain_layout,
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_sphere"),
                targets: &[Some(format.into())],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: depth(wgpu::CompareFunction::Less),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let shadow = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("shadow"),
            layout: Some(&shadow_only),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_shadow"),
                buffers: &grain_layout,
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_shadow"),
                targets: &[],
                compilation_options: Default::default(),
            }),
            primitive: Default::default(),
            depth_stencil: depth(wgpu::CompareFunction::Less),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let capacity = 1024;
        Self {
            uniforms,
            frame_group,
            shadow_group,
            shadow_view,
            backdrop,
            spheres,
            shadow,
            instances: Self::instance_buffer(device, capacity),
            capacity,
            depth: Self::depth_target(device, size),
        }
    }

    fn instance_buffer(device: &wgpu::Device, capacity: usize) -> wgpu::Buffer {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("grains"),
            size: (capacity * std::mem::size_of::<Grain>()) as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        })
    }

    fn depth_target(device: &wgpu::Device, (width, height): (u32, u32)) -> wgpu::TextureView {
        device
            .create_texture(&wgpu::TextureDescriptor {
                label: Some("depth"),
                size: wgpu::Extent3d {
                    width: width.max(1),
                    height: height.max(1),
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: DEPTH,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            })
            .create_view(&Default::default())
    }

    fn resize(&mut self, device: &wgpu::Device, size: (u32, u32)) {
        self.depth = Self::depth_target(device, size);
    }

    fn render(
        &mut self,
        gpu: &Gpu,
        target: &wgpu::TextureView,
        (width, height): (u32, u32),
        camera: &Camera,
        grains: Instances<'_>,
        stage: &Stage,
    ) {
        let (instances, count) = match grains {
            Instances::Slice(grains) => {
                if grains.len() > self.capacity {
                    self.capacity = grains.len().next_power_of_two();
                    self.instances = Self::instance_buffer(&gpu.device, self.capacity);
                }
                if !grains.is_empty() {
                    gpu.queue.write_buffer(&self.instances, 0, bytemuck::cast_slice(grains));
                }
                (&self.instances, grains.len() as u32)
            }
            Instances::Buffer(buffer, count) => (buffer, count),
        };

        let eye = camera.eye();
        let view = glam::camera::rh::view::look_at_mat4(eye, camera.target, Vec3::Y);
        let proj = glam::camera::rh::proj::directx::perspective(
            camera.fov.to_radians(),
            width as f32 / height.max(1) as f32,
            0.02,
            100.0,
        );
        let view_proj: Mat4 = proj * view;
        // The camera's right and up axes are the view matrix's first two rows.
        let right = Vec3::new(view.x_axis.x, view.y_axis.x, view.z_axis.x);
        let up = Vec3::new(view.x_axis.y, view.y_axis.y, view.z_axis.y);

        let sun = stage.sun.normalize();
        let light_eye = stage.focus + sun * stage.reach * 2.0;
        let light_up = if sun.y.abs() > 0.99 { Vec3::Z } else { Vec3::Y };
        let light_view = glam::camera::rh::view::look_at_mat4(light_eye, stage.focus, light_up);
        let r = stage.reach;
        let light_proj = glam::camera::rh::proj::directx::orthographic(-r, r, -r, r, 0.0, r * 4.0) * light_view;
        let light_right = Vec3::new(light_view.x_axis.x, light_view.y_axis.x, light_view.z_axis.x);
        let light_upv = Vec3::new(light_view.x_axis.y, light_view.y_axis.y, light_view.z_axis.y);

        let uniforms = FrameUniforms {
            view_proj: view_proj.to_cols_array(),
            light_proj: light_proj.to_cols_array(),
            camera: [eye.x, eye.y, eye.z, stage.floor],
            camera_right: [right.x, right.y, right.z, 0.0],
            camera_up: [up.x, up.y, up.z, 0.0],
            sun: [sun.x, sun.y, sun.z, stage.floor_half],
            light_right: [light_right.x, light_right.y, light_right.z, 0.0],
            light_up: [light_upv.x, light_upv.y, light_upv.z, 0.0],
            resolution: [width as f32, height as f32, 0.0, 0.0],
            inverse_view_proj: view_proj.inverse().to_cols_array(),
            wall: stage.wall.map_or([0.0; 4], |w| [w.x, w.half_width, w.height, 1.0]),
        };
        gpu.queue.write_buffer(&self.uniforms, 0, bytemuck::bytes_of(&uniforms));

        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("shadow"),
                color_attachments: &[],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.shadow_view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            if count > 0 {
                pass.set_pipeline(&self.shadow);
                pass.set_bind_group(0, &self.frame_group, &[]);
                pass.set_vertex_buffer(0, instances.slice(..));
                pass.draw(0..6, 0..count);
            }
        }
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("scene"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            pass.set_bind_group(0, &self.frame_group, &[]);
            pass.set_bind_group(1, &self.shadow_group, &[]);
            pass.set_pipeline(&self.backdrop);
            pass.draw(0..3, 0..1);
            if count > 0 {
                pass.set_pipeline(&self.spheres);
                pass.set_vertex_buffer(0, instances.slice(..));
                pass.draw(0..6, 0..count);
            }
        }
        gpu.queue.submit([encoder.finish()]);
    }
}
