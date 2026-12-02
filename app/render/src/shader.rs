//! The `shader` runtime: compile an algorithm's GLSL or WGSL and draw it.
//!
//! Two modes, chosen by the files:
//! - **full screen**: only a fragment stage. The runtime supplies a vertex
//!   stage covering the target (ShaderToy-style).
//! - **mesh**: a vertex stage is present (`.vert`, or `vs_main` in WGSL). The
//!   runtime draws a grid plane (`[shader] grid`, `size`) with a depth
//!   buffer, seen through an orbit camera. An optional background stage
//!   (`[shader] background = "sky.frag"`, or `fs_background` in WGSL) is
//!   drawn full screen behind the mesh.
//!
//! Compilation goes through naga directly, so errors carry the file, line
//! and column inside the user's file (the prelude's lines are subtracted).
//! Pipeline creation runs inside a wgpu error scope, so a mistake that only
//! shows up there (mismatched stage interfaces) is an error, not a panic.

use std::borrow::Cow;
use std::fmt;

use simlab_core::ParamSpec;
use simlab_core::ShaderOptions;
use simlab_core::params::ParamValues;
use wgpu::naga;

use crate::frame::{FrameInputs, FrameUniforms, OrbitCamera, PlaneView};
use crate::mesh::GridMesh;
use crate::params::ParamsLayout;
use crate::prelude::{self, GlslStage, Prelude};

pub const DEPTH_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;

/// One source file, as listed in the manifest.
#[derive(Debug, Clone)]
pub struct SourceText {
    pub name: String,
    pub text: String,
}

/// A compile or pipeline error, located in the user's file when possible.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub struct CompileError {
    pub file: Option<String>,
    /// 1-based, in the user's file.
    pub line: Option<u32>,
    pub column: Option<u32>,
    pub message: String,
}

impl fmt::Display for CompileError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match (&self.file, self.line, self.column) {
            (Some(file), Some(line), Some(col)) => write!(f, "{file}:{line}:{col}: {}", self.message),
            (Some(file), Some(line), None) => write!(f, "{file}:{line}: {}", self.message),
            (Some(file), None, _) => write!(f, "{file}: {}", self.message),
            _ => write!(f, "{}", self.message),
        }
    }
}

impl CompileError {
    fn plain(message: impl Into<String>) -> Self {
        Self {
            file: None,
            line: None,
            column: None,
            message: message.into(),
        }
    }

    /// Builds an error from a location in the joined source, mapping it
    /// back into the user's file it came from (a library or the stage's
    /// own file). Without a location the stage's own file is named.
    fn located(prelude: &Prelude, location: Option<naga::SourceLocation>, message: String) -> Self {
        let main = prelude.main_file().to_owned();
        match location {
            Some(loc) => match prelude.locate(loc.line_number) {
                Some((file, line)) => Self {
                    file: Some(file.to_owned()),
                    line: Some(line),
                    column: Some(loc.line_position),
                    message,
                },
                // Inside the prelude: usually a name clash with a declared
                // uniform (e.g. redefining `iTime`). Say so.
                None => Self {
                    file: Some(main),
                    line: None,
                    column: None,
                    message: format!(
                        "{message} (in Sim Lab's generated declarations, line {}: check for names that clash with built-in ones)",
                        loc.line_number
                    ),
                },
            },
            None => Self {
                file: Some(main),
                line: None,
                column: None,
                message,
            },
        }
    }
}

/// Joins an error and its causes into one line.
fn error_chain(error: &dyn std::error::Error) -> String {
    let mut message = error.to_string();
    let mut source = error.source();
    while let Some(cause) = source {
        let text = cause.to_string();
        if !message.contains(&text) {
            message.push_str(": ");
            message.push_str(&text);
        }
        source = cause.source();
    }
    message
}

/// A parsed and validated stage: its module and entry point.
struct Stage {
    module: naga::Module,
    entry: &'static str,
    label: String,
}

struct Stages {
    vertex: Option<Stage>,
    fragment: Stage,
    /// Mesh mode only: full-screen fragment stage drawn behind the mesh.
    background: Option<Stage>,
}

fn validate(module: &naga::Module, prelude: &Prelude) -> Result<(), CompileError> {
    naga::valid::Validator::new(
        naga::valid::ValidationFlags::all(),
        naga::valid::Capabilities::default(),
    )
    .validate(module)
    .map(|_| ())
    .map_err(|e| CompileError::located(prelude, e.location(&prelude.source), error_chain(e.as_inner())))
}

/// Parses one GLSL stage: the `.glsl` libraries (in listed order), then
/// the stage's own file, behind the prelude.
fn parse_glsl(
    file: &SourceText,
    stage: GlslStage,
    layout: &ParamsLayout,
    libraries: &[&SourceText],
) -> Result<Stage, CompileError> {
    let files: Vec<prelude::UserFile<'_>> = libraries
        .iter()
        .chain(std::iter::once(&file))
        .map(|f| (f.name.as_str(), f.text.as_str()))
        .collect();
    let prelude = prelude::glsl(stage, layout, &files);
    let naga_stage = match stage {
        GlslStage::Vertex => naga::ShaderStage::Vertex,
        GlslStage::Fragment => naga::ShaderStage::Fragment,
    };
    let module = naga::front::glsl::Frontend::default()
        .parse(&naga::front::glsl::Options::from(naga_stage), &prelude.source)
        .map_err(|errors| {
            let first = errors.errors.first();
            CompileError::located(
                &prelude,
                first.and_then(|e| e.location(&prelude.source)),
                first.map_or_else(|| "GLSL parse error".to_owned(), |e| e.kind.to_string()),
            )
        })?;
    validate(&module, &prelude)?;
    Ok(Stage {
        module,
        entry: "main",
        label: file.name.clone(),
    })
}

fn has_extension(name: &str, ext: &str) -> bool {
    std::path::Path::new(name).extension().is_some_and(|e| e == ext)
}

/// Parses the algorithm's files into stages (see the module docs).
fn parse_stages(
    sources: &[SourceText],
    layout: &ParamsLayout,
    options: &ShaderOptions,
) -> Result<Stages, CompileError> {
    let by_ext = |ext: &str| sources.iter().find(|s| has_extension(&s.name, ext));

    // WGSL: every .wgsl file, in listed order, joined into one module.
    let wgsl: Vec<prelude::UserFile<'_>> = sources
        .iter()
        .filter(|s| has_extension(&s.name, "wgsl"))
        .map(|s| (s.name.as_str(), s.text.as_str()))
        .collect();
    if !wgsl.is_empty() {
        let prelude = prelude::wgsl(layout, &wgsl);
        let label = prelude.main_file().to_owned();
        let module = naga::front::wgsl::parse_str(&prelude.source)
            .map_err(|e| CompileError::located(&prelude, e.location(&prelude.source), e.message().to_owned()))?;
        validate(&module, &prelude)?;
        let has = |name: &str, stage: naga::ShaderStage| {
            module
                .entry_points
                .iter()
                .any(|ep| ep.name == name && ep.stage == stage)
        };
        if !has("fs_main", naga::ShaderStage::Fragment) {
            return Err(CompileError {
                file: Some(label.clone()),
                ..CompileError::plain("no fragment entry point: add `@fragment fn fs_main(...)`")
            });
        }
        let vertex = has("vs_main", naga::ShaderStage::Vertex).then(|| Stage {
            module: module.clone(),
            entry: "vs_main",
            label: label.clone(),
        });
        let background = (vertex.is_some() && has("fs_background", naga::ShaderStage::Fragment)).then(|| Stage {
            module: module.clone(),
            entry: "fs_background",
            label: label.clone(),
        });
        return Ok(Stages {
            vertex,
            fragment: Stage {
                module,
                entry: "fs_main",
                label,
            },
            background,
        });
    }

    // GLSL: the background file (if any) is not the surface's fragment stage.
    let background_name = options.background.as_deref();
    let libraries: Vec<&SourceText> = sources.iter().filter(|s| has_extension(&s.name, "glsl")).collect();
    let fragment = sources
        .iter()
        .find(|s| has_extension(&s.name, "frag") && Some(s.name.as_str()) != background_name)
        .ok_or_else(|| CompileError::plain("no fragment shader (.frag or .wgsl)"))?;
    let vertex = by_ext("vert")
        .map(|v| parse_glsl(v, GlslStage::Vertex, layout, &libraries))
        .transpose()?;
    let background = match background_name {
        Some(name) if vertex.is_some() => {
            let file = sources
                .iter()
                .find(|s| s.name == name)
                .ok_or_else(|| CompileError::plain(format!("background shader \"{name}\" not found")))?;
            Some(parse_glsl(file, GlslStage::Fragment, layout, &libraries)?)
        }
        _ => None,
    };
    Ok(Stages {
        vertex,
        fragment: parse_glsl(fragment, GlslStage::Fragment, layout, &libraries)?,
        background,
    })
}

struct DepthTarget {
    view: wgpu::TextureView,
    size: (u32, u32),
}

/// A compiled shader algorithm, ready to draw.
pub struct ShaderAlgorithm {
    pipeline: wgpu::RenderPipeline,
    background: Option<wgpu::RenderPipeline>,
    frame_buffer: wgpu::Buffer,
    params_buffer: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    layout: ParamsLayout,
    mesh: Option<GridMesh>,
    /// Depth buffers by size, most recently used first. Two, because a
    /// recording draws at its own size between display frames; one slot
    /// would reallocate on every switch.
    depth: Vec<DepthTarget>,
    pub camera: OrbitCamera,
    /// `[shader] plane` in full-screen mode: pointer input pans and zooms
    /// this instead of orbiting the camera. Shaders without it still see a
    /// default view (centre 0, height 2).
    pub plane: Option<PlaneView>,
}

/// How many depth buffers of different sizes are kept.
const DEPTH_TARGETS: usize = 2;

impl ShaderAlgorithm {
    /// Compiles `sources` for drawing into `color_format` targets.
    pub fn compile(
        device: &wgpu::Device,
        color_format: wgpu::TextureFormat,
        sources: &[SourceText],
        params: &[ParamSpec],
        options: &ShaderOptions,
    ) -> Result<Self, CompileError> {
        let layout = ParamsLayout::new(params);
        let stages = parse_stages(sources, &layout, options)?;
        let mesh_mode = stages.vertex.is_some();

        // Everything wgpu might reject is created inside one error scope.
        let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);

        let module = |stage: &Stage| {
            device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(&stage.label),
                source: wgpu::ShaderSource::Naga(Cow::Owned(stage.module.clone())),
            })
        };
        let fragment_module = module(&stages.fragment);
        let vertex_module = match &stages.vertex {
            Some(stage) => module(stage),
            None => device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("simlab fullscreen vertex"),
                source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(prelude::FULLSCREEN_VERTEX)),
            }),
        };
        let vertex_entry = stages.vertex.as_ref().map_or("vs_fullscreen", |s| s.entry);

        let uniform = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let bind_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("simlab shader"),
            entries: &[uniform(0), uniform(1)],
        });
        let frame_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("simlab frame"),
            size: std::mem::size_of::<FrameUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let params_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("simlab params"),
            size: layout.size as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("simlab shader"),
            layout: &bind_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: frame_buffer.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: params_buffer.as_entire_binding(),
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("simlab shader"),
            bind_group_layouts: &[Some(&bind_layout)],
            immediate_size: 0,
        });
        let vertex_buffers = [Some(GridMesh::vertex_layout())];
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("simlab shader"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &vertex_module,
                entry_point: Some(vertex_entry),
                buffers: if mesh_mode { &vertex_buffers } else { &[] },
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &fragment_module,
                entry_point: Some(stages.fragment.entry),
                targets: &[Some(color_format.into())],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: mesh_mode.then(|| wgpu::DepthStencilState {
                format: DEPTH_FORMAT,
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::Less),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });

        // Background: the runtime's full-screen vertex stage plus the user's
        // fragment stage; it ignores depth so the mesh always covers it.
        let background = stages.background.as_ref().map(|stage| {
            let background_module = module(stage);
            let fullscreen = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("simlab fullscreen vertex"),
                source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(prelude::FULLSCREEN_VERTEX)),
            });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("simlab background"),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &fullscreen,
                    entry_point: Some("vs_fullscreen"),
                    buffers: &[],
                    compilation_options: Default::default(),
                },
                fragment: Some(wgpu::FragmentState {
                    module: &background_module,
                    entry_point: Some(stage.entry),
                    targets: &[Some(color_format.into())],
                    compilation_options: Default::default(),
                }),
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: Some(wgpu::DepthStencilState {
                    format: DEPTH_FORMAT,
                    depth_write_enabled: Some(false),
                    depth_compare: Some(wgpu::CompareFunction::Always),
                    stencil: Default::default(),
                    bias: Default::default(),
                }),
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        });

        if let Some(error) = pollster::block_on(scope.pop()) {
            return Err(CompileError::plain(error_chain(&error)));
        }

        let options_or_default = options.clone();
        let mesh = mesh_mode.then(|| GridMesh::new(device, options_or_default.grid, options_or_default.size));
        Ok(Self {
            pipeline,
            background,
            frame_buffer,
            params_buffer,
            bind_group,
            layout,
            mesh,
            depth: Vec::new(),
            camera: OrbitCamera::new(&options.camera),
            plane: options.plane.as_ref().filter(|_| !mesh_mode).map(PlaneView::new),
        })
    }

    /// A pointer drag of (`dx`, `dy`) pixels on a target of `size`: pans
    /// the plane view, or orbits the camera (by points, so `pixel_ratio`
    /// keeps the speed the same on any display).
    pub fn drag(&mut self, dx: f32, dy: f32, pixel_ratio: f32, size: (u32, u32)) {
        match &mut self.plane {
            Some(plane) => plane.pan(dx, dy, size),
            None => self.camera.drag(dx / pixel_ratio, dy / pixel_ratio),
        }
    }

    /// A wheel `delta` at pixel (`x`, `y`): zooms the plane view around the
    /// pointer, or the orbit camera towards its target.
    pub fn wheel(&mut self, delta: f32, x: f32, y: f32, size: (u32, u32)) {
        match &mut self.plane {
            Some(plane) => plane.zoom_at(delta, x, y, size),
            None => self.camera.zoom(delta),
        }
    }

    /// Carries the view over from the version this one replaces (a re-run
    /// after an edit): the camera, and the plane view if both have one.
    pub fn keep_view(&mut self, previous: &ShaderAlgorithm) {
        self.camera = previous.camera.clone();
        if let (Some(plane), Some(old)) = (&mut self.plane, &previous.plane) {
            *plane = old.clone();
        }
    }

    /// True when drawing a grid mesh with the orbit camera.
    pub fn uses_mesh(&self) -> bool {
        self.mesh.is_some()
    }

    pub fn set_params(&self, queue: &wgpu::Queue, values: &ParamValues) {
        queue.write_buffer(&self.params_buffer, 0, &self.layout.pack(values));
    }

    /// Uploads this frame's time, size, pointer and camera.
    pub fn update(&self, queue: &wgpu::Queue, inputs: &FrameInputs) {
        let plane = self.plane.clone().unwrap_or_default();
        let uniforms = FrameUniforms::new(inputs, &self.camera, &plane);
        queue.write_buffer(&self.frame_buffer, 0, bytemuck::bytes_of(&uniforms));
    }

    /// Records one pass drawing the algorithm into `target` (of `size`).
    pub fn encode(
        &mut self,
        device: &wgpu::Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        size: (u32, u32),
    ) {
        if let Some(i) = self.depth.iter().position(|d| d.size == size) {
            let hit = self.depth.remove(i);
            self.depth.insert(0, hit);
        } else if self.mesh.is_some() {
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("simlab depth"),
                size: wgpu::Extent3d {
                    width: size.0.max(1),
                    height: size.1.max(1),
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: DEPTH_FORMAT,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            });
            self.depth.insert(
                0,
                DepthTarget {
                    view: texture.create_view(&Default::default()),
                    size,
                },
            );
            self.depth.truncate(DEPTH_TARGETS);
        }
        let depth_attachment =
            self.depth
                .first()
                .filter(|_| self.mesh.is_some())
                .map(|d| wgpu::RenderPassDepthStencilAttachment {
                    view: &d.view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Discard,
                    }),
                    stencil_ops: None,
                });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("simlab shader"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: depth_attachment,
            ..Default::default()
        });
        pass.set_bind_group(0, &self.bind_group, &[]);
        if let Some(background) = &self.background {
            pass.set_pipeline(background);
            pass.draw(0..3, 0..1);
        }
        pass.set_pipeline(&self.pipeline);
        match &self.mesh {
            Some(mesh) => mesh.draw(&mut pass),
            None => pass.draw(0..3, 0..1),
        }
    }
}
