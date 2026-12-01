//! Game-Style Water: a native Rust renderer for Sim Lab.
//!
//! It runs as its own process and draws with its own wgpu device into the
//! pair of IOSurfaces the app shares with it (`simlab::SharedTarget`), the
//! way a game engine would draw into its swapchain. The app forwards pointer
//! input and keys (orbit the camera), parameter changes and pause over
//! stdin.

use std::time::{Duration, Instant};

use glam::{Mat4, Vec3};
use simlab::gpu::Gpu;
use simlab::protocol::{PointerKind, ToProgram};
use simlab::{Program, SharedTarget};

const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
const FRAME: Duration = Duration::from_micros(16_667);

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct SceneUniforms {
    view_proj: [f32; 16],
    inv_view_proj: [f32; 16],
    camera: [f32; 4],
    sun: [f32; 4],
    resolution: [f32; 4],
    params: [f32; 4],
}

/// An orbit camera steered by pointer drags and the wheel.
struct Camera {
    yaw: f32,
    pitch: f32,
    distance: f32,
    dragging: Option<(f32, f32)>,
}

impl Camera {
    /// Arrow keys or WASD held: orbit at a steady rate (degrees a second).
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
            self.pitch = (self.pitch + rate * 0.5).clamp(4.0, 80.0);
        }
        if held(["ArrowDown", "KeyS"]) {
            self.pitch = (self.pitch - rate * 0.5).clamp(4.0, 80.0);
        }
    }

    fn eye(&self) -> Vec3 {
        let (y, p) = (self.yaw.to_radians(), self.pitch.to_radians());
        Vec3::new(p.cos() * y.sin(), p.sin(), p.cos() * y.cos()) * self.distance + Vec3::new(0.0, 1.0, 0.0)
    }

    fn pointer(&mut self, kind: PointerKind, x: f32, y: f32, delta: Option<f32>) {
        match kind {
            PointerKind::Down => self.dragging = Some((x, y)),
            PointerKind::Up | PointerKind::Leave => self.dragging = None,
            PointerKind::Move => {
                if let Some((px, py)) = self.dragging {
                    self.yaw -= (x - px) * 0.15;
                    self.pitch = (self.pitch + (y - py) * 0.15).clamp(4.0, 80.0);
                    self.dragging = Some((x, y));
                }
            }
            PointerKind::Wheel => {
                self.distance = (self.distance * (1.0 + delta.unwrap_or(0.0) * 0.001)).clamp(15.0, 220.0)
            }
        }
    }
}

fn main() {
    let mut program = Program::connect();
    let gpu = Gpu::new_headless("game-style water").expect("a Metal device");
    let mut target = program.shared_target(&gpu.device).expect("shared surfaces from Sim Lab");
    let mut renderer = Renderer::new(&gpu.device, &target);
    let mut camera = Camera {
        yaw: 35.0,
        pitch: 14.0,
        distance: 70.0,
        dragging: None,
    };
    eprintln!("game-style water: rendering {}x{}", target.size().0, target.size().1);

    let mut time = 0.0f32;
    let mut last = Instant::now();
    let mut next_frame = Instant::now();
    loop {
        for event in program.events() {
            match event {
                ToProgram::Surface { .. } => {
                    if target.refresh(&gpu.device).expect("resized surfaces") {
                        renderer.resize(&gpu.device, &target);
                    }
                }
                ToProgram::Pointer { kind, x, y, delta, .. } => camera.pointer(kind, x, y, delta),
                ToProgram::Quit => return,
                _ => {}
            }
        }
        let now = Instant::now();
        let elapsed = (now - last).as_secs_f32();
        if !program.paused() {
            time += elapsed;
        }
        // The camera moves even while paused, as a drag does.
        camera.keys(&program, elapsed);
        last = now;

        renderer.render(&gpu, &target, &camera, time, &program);
        target.present(&gpu.device);

        // ~60 frames a second; the app shows whichever buffer finished last.
        next_frame += FRAME;
        match next_frame.checked_duration_since(Instant::now()) {
            Some(wait) => std::thread::sleep(wait),
            None => next_frame = Instant::now(),
        }
    }
}

/// A flat grid of `n` x `n` points spanning `size`, as an index buffer.
fn grid(device: &wgpu::Device, n: u32, size: f32, label: &str) -> (wgpu::Buffer, wgpu::Buffer, u32) {
    use wgpu::util::DeviceExt;
    let step = size / (n - 1) as f32;
    let points: Vec<[f32; 2]> = (0..n * n)
        .map(|i| [(i % n) as f32 * step - size / 2.0, (i / n) as f32 * step - size / 2.0])
        .collect();
    let mut indices = Vec::with_capacity(((n - 1) * (n - 1) * 6) as usize);
    for j in 0..n - 1 {
        for i in 0..n - 1 {
            let a = j * n + i;
            indices.extend_from_slice(&[a, a + n, a + 1, a + 1, a + n, a + n + 1]);
        }
    }
    let vertices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some(label),
        contents: bytemuck::cast_slice(&points),
        usage: wgpu::BufferUsages::VERTEX,
    });
    let index = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some(label),
        contents: bytemuck::cast_slice(&indices),
        usage: wgpu::BufferUsages::INDEX,
    });
    (vertices, index, indices.len() as u32)
}

struct Targets {
    color: wgpu::TextureView,
    depth: wgpu::TextureView,
    textures: wgpu::BindGroup,
}

struct Renderer {
    uniforms: wgpu::Buffer,
    scene_group: wgpu::BindGroup,
    texture_layout: wgpu::BindGroupLayout,
    sky: wgpu::RenderPipeline,
    terrain: wgpu::RenderPipeline,
    composite: wgpu::RenderPipeline,
    water: wgpu::RenderPipeline,
    terrain_mesh: (wgpu::Buffer, wgpu::Buffer, u32),
    water_mesh: (wgpu::Buffer, wgpu::Buffer, u32),
    targets: Targets,
    format: wgpu::TextureFormat,
}

impl Renderer {
    fn new(device: &wgpu::Device, target: &SharedTarget) -> Self {
        let shader = device.create_shader_module(wgpu::include_wgsl!("scene.wgsl"));
        let uniforms = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene"),
            size: std::mem::size_of::<SceneUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let scene_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("scene"),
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
        let texture_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("scene textures"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: false },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Depth,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
            ],
        });
        let scene_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene"),
            layout: &scene_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforms.as_entire_binding(),
            }],
        });
        let scene_only = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("scene only"),
            bind_group_layouts: &[Some(&scene_layout)],
            immediate_size: 0,
        });
        let with_textures = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("scene and textures"),
            bind_group_layouts: &[Some(&scene_layout), Some(&texture_layout)],
            immediate_size: 0,
        });

        let format = target.format();
        let grid_layout = [Some(wgpu::VertexBufferLayout {
            array_stride: 8,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &wgpu::vertex_attr_array![0 => Float32x2],
        })];
        let depth = |write: bool, compare| {
            Some(wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(write),
                depth_compare: Some(compare),
                stencil: Default::default(),
                bias: Default::default(),
            })
        };
        let pipeline = |label: &str,
                        layout: &wgpu::PipelineLayout,
                        vs: &str,
                        fs: &str,
                        mesh: bool,
                        depth_state: Option<wgpu::DepthStencilState>| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(layout),
                vertex: wgpu::VertexState {
                    module: &shader,
                    entry_point: Some(vs),
                    buffers: if mesh { &grid_layout } else { &[] },
                    compilation_options: Default::default(),
                },
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some(fs),
                    targets: &[Some(format.into())],
                    compilation_options: Default::default(),
                }),
                primitive: Default::default(),
                depth_stencil: depth_state,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };
        let always = depth(false, wgpu::CompareFunction::Always);
        let sky = pipeline("sky", &scene_only, "vs_fullscreen", "fs_sky", false, always.clone());
        let terrain = pipeline(
            "terrain",
            &scene_only,
            "vs_terrain",
            "fs_terrain",
            true,
            depth(true, wgpu::CompareFunction::Less),
        );
        let composite = pipeline("composite", &with_textures, "vs_fullscreen", "fs_composite", false, always);
        // The water tests against the scene depth without writing it, so the
        // same depth texture can be read in the shader during the pass.
        let water = pipeline(
            "water",
            &with_textures,
            "vs_water",
            "fs_water",
            true,
            depth(false, wgpu::CompareFunction::Less),
        );

        let targets = Self::targets(device, &texture_layout, format, target.size());
        Self {
            uniforms,
            scene_group,
            texture_layout,
            sky,
            terrain,
            composite,
            water,
            terrain_mesh: grid(device, 256, 140.0, "terrain"),
            water_mesh: grid(device, 384, 600.0, "water"),
            targets,
            format,
        }
    }

    fn targets(
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
        (width, height): (u32, u32),
    ) -> Targets {
        let texture = |label, format| {
            device.create_texture(&wgpu::TextureDescriptor {
                label: Some(label),
                size: wgpu::Extent3d {
                    width,
                    height,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            })
        };
        let color = texture("scene colour", format).create_view(&Default::default());
        let depth = texture("scene depth", DEPTH).create_view(&Default::default());
        let textures = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene textures"),
            layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&color),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&depth),
                },
            ],
        });
        Targets { color, depth, textures }
    }

    fn resize(&mut self, device: &wgpu::Device, target: &SharedTarget) {
        self.targets = Self::targets(device, &self.texture_layout, self.format, target.size());
    }

    fn render(&self, gpu: &Gpu, target: &SharedTarget, camera: &Camera, time: f32, program: &Program) {
        let (w, h) = target.size();
        let eye = camera.eye();
        let view = glam::camera::rh::view::look_at_mat4(eye, Vec3::new(0.0, 1.0, 0.0), Vec3::Y);
        let proj = glam::camera::rh::proj::directx::perspective(50f32.to_radians(), w as f32 / h as f32, 0.3, 2000.0);
        let view_proj: Mat4 = proj * view;
        let elevation = (program.param("sunHeight", 24.0) as f32).to_radians();
        let sun = Vec3::new(0.55 * elevation.cos(), elevation.sin(), -0.83 * elevation.cos()).normalize();
        let uniforms = SceneUniforms {
            view_proj: view_proj.to_cols_array(),
            inv_view_proj: view_proj.inverse().to_cols_array(),
            camera: [eye.x, eye.y, eye.z, time],
            sun: [sun.x, sun.y, sun.z, 0.0],
            resolution: [w as f32, h as f32, 0.0, 0.0],
            params: [
                program.param("waveHeight", 0.8) as f32,
                program.param("choppiness", 0.55) as f32,
                program.param("clarity", 0.45) as f32,
                0.0,
            ],
        };
        gpu.queue.write_buffer(&self.uniforms, 0, bytemuck::bytes_of(&uniforms));

        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        // Pass 1: sky and island into the scene targets.
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("scene"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.targets.color,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.targets.depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            pass.set_bind_group(0, &self.scene_group, &[]);
            pass.set_pipeline(&self.sky);
            pass.draw(0..3, 0..1);
            pass.set_pipeline(&self.terrain);
            pass.set_vertex_buffer(0, self.terrain_mesh.0.slice(..));
            pass.set_index_buffer(self.terrain_mesh.1.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..self.terrain_mesh.2, 0, 0..1);
        }
        // Pass 2: the scene, then water reading the scene's depth and colour.
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("output"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target.view(),
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                // Read-only depth: tested against, and sampled in the shader.
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.targets.depth,
                    depth_ops: None,
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            pass.set_bind_group(0, &self.scene_group, &[]);
            pass.set_bind_group(1, &self.targets.textures, &[]);
            pass.set_pipeline(&self.composite);
            pass.draw(0..3, 0..1);
            pass.set_pipeline(&self.water);
            pass.set_vertex_buffer(0, self.water_mesh.0.slice(..));
            pass.set_index_buffer(self.water_mesh.1.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..self.water_mesh.2, 0, 0..1);
        }
        gpu.queue.submit([encoder.finish()]);
    }
}
