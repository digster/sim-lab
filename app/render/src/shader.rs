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
//! Either mode can keep state between frames in `[[shader.buffers]]`:
//! off-screen images, each drawn by its own full-screen pass that samples
//! the latest contents of every buffer (its own included). `update` plans
//! the frame's steps (`[shader] steps` runs of every buffer pass while time
//! moves, none while it stands still) and `encode` runs them before the
//! image pass. See `Buffer` and `plan_steps`.
//!
//! Pictures (`[[shader.textures]]`, PNG files) are sampled the same way, by
//! name; they sit after the buffers in group 1 and never change while the
//! shader runs (`set_images` uploads them; see `textures.rs`).
//!
//! Compilation goes through naga directly, so errors carry the file, line
//! and column inside the user's file (the prelude's lines are subtracted).
//! Pipeline creation runs inside a wgpu error scope, so a mistake that only
//! shows up there (mismatched stage interfaces) is an error, not a panic.

use std::borrow::Cow;
use std::collections::HashMap;
use std::fmt;

use simlab_core::manifest::{MAX_BUFFER_SIDE, MAX_STEPS};
use simlab_core::manifest::{RESET_ON_CAMERA, RESET_ON_PARAMS};
use simlab_core::params::{ParamValue, ParamValues, resolve};
use simlab_core::{BufferFilter, BufferFormat, BufferOptions, BufferWrap, ParamSpec, ShaderOptions, Steps};
use wgpu::naga;

use crate::frame::{FrameInputs, FrameUniforms, OrbitCamera, PlaneView, Pointer};
use crate::image::Image;
use crate::mesh::GridMesh;
use crate::params::ParamsLayout;
use crate::prelude::{self, BufferNames, GlslStage, Prelude};
use crate::textures;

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
    entry: String,
    label: String,
}

struct Stages {
    vertex: Option<Stage>,
    fragment: Stage,
    /// Mesh mode only: full-screen fragment stage drawn behind the mesh.
    background: Option<Stage>,
    /// One per `[[shader.buffers]]`, in manifest order.
    buffers: Vec<Stage>,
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
    buffers: BufferNames<'_>,
    libraries: &[&SourceText],
) -> Result<Stage, CompileError> {
    let files: Vec<prelude::UserFile<'_>> = libraries
        .iter()
        .chain(std::iter::once(&file))
        .map(|f| (f.name.as_str(), f.text.as_str()))
        .collect();
    let prelude = prelude::glsl(stage, layout, buffers, &files);
    let naga_stage = match stage {
        GlslStage::Vertex => naga::ShaderStage::Vertex,
        GlslStage::Fragment | GlslStage::Buffer => naga::ShaderStage::Fragment,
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
        entry: "main".to_owned(),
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
    // Group 1 holds the buffers, then the pictures; both are sampled by name.
    let names: Vec<&str> = options
        .buffers
        .iter()
        .map(|b| b.name.as_str())
        .chain(options.textures.iter().map(|t| t.name.as_str()))
        .collect();

    // WGSL: every .wgsl file, in listed order, joined into one module.
    let wgsl: Vec<prelude::UserFile<'_>> = sources
        .iter()
        .filter(|s| has_extension(&s.name, "wgsl"))
        .map(|s| (s.name.as_str(), s.text.as_str()))
        .collect();
    if !wgsl.is_empty() {
        let prelude = prelude::wgsl(layout, &names, &wgsl);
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
        let missing = |message: String| CompileError {
            file: Some(label.clone()),
            ..CompileError::plain(message)
        };
        if !has("fs_main", naga::ShaderStage::Fragment) {
            return Err(missing(
                "no fragment entry point: add `@fragment fn fs_main(...)`".to_owned(),
            ));
        }
        let stage = |entry: &str| Stage {
            module: module.clone(),
            entry: entry.to_owned(),
            label: label.clone(),
        };
        let vertex = has("vs_main", naga::ShaderStage::Vertex).then(|| stage("vs_main"));
        let background =
            (vertex.is_some() && has("fs_background", naga::ShaderStage::Fragment)).then(|| stage("fs_background"));
        let mut buffers = Vec::with_capacity(options.buffers.len());
        for buffer in &options.buffers {
            let entry = buffer.wgsl_entry();
            if !has(&entry, naga::ShaderStage::Fragment) {
                return Err(missing(format!(
                    "no fragment entry point for buffer \"{}\": add `@fragment fn {entry}(...)`",
                    buffer.name
                )));
            }
            buffers.push(stage(&entry));
        }
        let fragment = stage("fs_main");
        return Ok(Stages {
            vertex,
            fragment,
            background,
            buffers,
        });
    }

    // GLSL: the background and buffer files are not the surface's fragment stage.
    let background_name = options.background.as_deref();
    let buffer_files: Vec<&str> = options.buffers.iter().filter_map(|b| b.file.as_deref()).collect();
    let libraries: Vec<&SourceText> = sources.iter().filter(|s| has_extension(&s.name, "glsl")).collect();
    let fragment = sources
        .iter()
        .find(|s| {
            has_extension(&s.name, "frag")
                && Some(s.name.as_str()) != background_name
                && !buffer_files.contains(&s.name.as_str())
        })
        .ok_or_else(|| CompileError::plain("no fragment shader (.frag or .wgsl)"))?;
    let vertex = by_ext("vert")
        .map(|v| parse_glsl(v, GlslStage::Vertex, layout, &names, &libraries))
        .transpose()?;
    let background = match background_name {
        Some(name) if vertex.is_some() => {
            let file = sources
                .iter()
                .find(|s| s.name == name)
                .ok_or_else(|| CompileError::plain(format!("background shader \"{name}\" not found")))?;
            Some(parse_glsl(file, GlslStage::Fragment, layout, &names, &libraries)?)
        }
        _ => None,
    };
    let mut buffers = Vec::with_capacity(options.buffers.len());
    for buffer in &options.buffers {
        let file = buffer
            .file
            .as_deref()
            .and_then(|name| sources.iter().find(|s| s.name == name))
            .ok_or_else(|| CompileError::plain(format!("buffer \"{}\" has no .frag file to draw it", buffer.name)))?;
        buffers.push(parse_glsl(file, GlslStage::Buffer, layout, &names, &libraries)?);
    }
    Ok(Stages {
        vertex,
        fragment: parse_glsl(fragment, GlslStage::Fragment, layout, &names, &libraries)?,
        background,
        buffers,
    })
}

struct DepthTarget {
    view: wgpu::TextureView,
    size: (u32, u32),
}

/// One `[[shader.buffers]]` entry: its pass and its two images.
///
/// A run of the pass reads `images[current]` (through group 1, like every
/// other pass) and draws into the other image, which then becomes current:
/// ping-pong, so a pass always reads its own previous contents.
struct Buffer {
    options: BufferOptions,
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
    /// Frame uniforms, one slot per step of a displayed frame (bound with a
    /// dynamic offset), so every step sees its own step number, and the
    /// buffer's size as its resolution.
    uniforms: wgpu::Buffer,
    group: wgpu::BindGroup,
    sampler: wgpu::Sampler,
    /// Empty until the first encode; then two views.
    images: Vec<wgpu::TextureView>,
    size: (u32, u32),
    current: usize,
    /// `size` changed (or nothing is allocated yet): `encode` allocates.
    realloc: bool,
}

impl Buffer {
    /// The size this buffer wants for a target (the pane) of `target`.
    fn wanted_size(&self, target: (u32, u32)) -> (u32, u32) {
        match (self.options.width, self.options.height) {
            (Some(w), Some(h)) => (w, h),
            _ => {
                let scale = self.options.scale.unwrap_or(1.0);
                let side = |v: u32| ((v as f32 * scale).round() as u32).clamp(1, MAX_BUFFER_SIDE);
                (side(target.0), side(target.1))
            }
        }
    }

    /// Frame inputs as this buffer's passes see them: its own size, and the
    /// pointer scaled from the target's pixels to its texels.
    fn inputs(&self, inputs: &FrameInputs) -> FrameInputs {
        let sx = self.size.0 as f32 / inputs.width.max(1) as f32;
        let sy = self.size.1 as f32 / inputs.height.max(1) as f32;
        FrameInputs {
            width: self.size.0,
            height: self.size.1,
            pointer: Pointer {
                x: inputs.pointer.x * sx,
                y: inputs.pointer.y * sy,
                ..inputs.pointer
            },
            ..*inputs
        }
    }

    fn allocate(&mut self, device: &wgpu::Device) {
        self.images = (0..2)
            .map(|_| {
                device
                    .create_texture(&wgpu::TextureDescriptor {
                        label: Some(&self.options.name),
                        size: wgpu::Extent3d {
                            width: self.size.0,
                            height: self.size.1,
                            depth_or_array_layers: 1,
                        },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: self.format,
                        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    })
                    .create_view(&Default::default())
            })
            .collect();
        self.current = 0;
        self.realloc = false;
    }
}

/// One `[[shader.textures]]` picture: a placeholder until `set_images`.
struct Picture {
    name: String,
    view: wgpu::TextureView,
    sampler: wgpu::Sampler,
}

fn texture_format(format: BufferFormat) -> wgpu::TextureFormat {
    match format {
        BufferFormat::Rgba16float => wgpu::TextureFormat::Rgba16Float,
        BufferFormat::Rgba32float => wgpu::TextureFormat::Rgba32Float,
        BufferFormat::Rgba8 => wgpu::TextureFormat::Rgba8Unorm,
    }
}

/// A render pass that only clears `view`.
fn clear_pass(encoder: &mut wgpu::CommandEncoder, view: &wgpu::TextureView) {
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("simlab buffer clear"),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view,
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                store: wgpu::StoreOp::Store,
            },
        })],
        ..Default::default()
    });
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
    params: Vec<ParamSpec>,
    /// The current parameter values, resolved (for `steps` from a parameter).
    values: ParamValues,
    buffers: Vec<Buffer>,
    /// `[[shader.textures]]`, in manifest order.
    pictures: Vec<Picture>,
    /// Pictures are stored bottom row first (GLSL's bottom-left convention);
    /// WGSL keeps the top-left one.
    flip_pictures: bool,
    /// Group 1: every buffer's current image and sampler, then every
    /// picture. Present only with buffers or pictures.
    textures_layout: Option<wgpu::BindGroupLayout>,
    /// Group 1 bind groups by which image of each buffer is current (bit k
    /// for buffer k), made as needed.
    texture_groups: HashMap<u32, wgpu::BindGroup>,
    /// Bytes between uniform slots (the frame block, aligned for dynamic offsets).
    stride: u64,
    steps: Steps,
    reset_on_camera: bool,
    /// Any parameter change (but the `steps` one) starts over.
    reset_on_params: bool,
    /// These parameters' changes start over.
    reset_on_names: Vec<String>,
    /// Steps run since the buffers were last cleared (`iStep`).
    step: u32,
    /// Steps the next `encode` runs, planned by `update`.
    pending: u32,
    /// The buffers are cleared before the next steps.
    clear: bool,
    reset_requested: bool,
    /// The frame number of the last `update`: time moved when it grows.
    last_frame: Option<u64>,
    /// The view when the buffers last stepped (for `reset_on = ["camera"]`).
    stepped_view: Option<(OrbitCamera, Option<PlaneView>)>,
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
        let frame_size = std::mem::size_of::<FrameUniforms>() as u64;
        let align = u64::from(device.limits().min_uniform_buffer_offset_alignment);
        let stride = frame_size.div_ceil(align) * align;

        // Everything wgpu might reject is created inside one error scope.
        let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);

        let module = |stage: &Stage| {
            device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(&stage.label),
                source: wgpu::ShaderSource::Naga(Cow::Owned(stage.module.clone())),
            })
        };
        let fullscreen = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("simlab fullscreen vertex"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(prelude::FULLSCREEN_VERTEX)),
        });
        let fragment_module = module(&stages.fragment);
        let vertex_module = match &stages.vertex {
            Some(stage) => module(stage),
            None => fullscreen.clone(),
        };
        let vertex_entry = stages.vertex.as_ref().map_or("vs_fullscreen", |s| s.entry.as_str());

        // Group 0: the frame block (a dynamic offset picks a buffer pass's
        // step) and the parameters.
        let bind_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("simlab shader"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: true,
                        min_binding_size: wgpu::BufferSize::new(frame_size),
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
            ],
        });
        let uniform_buffer = |label: &str, size: u64| {
            device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(label),
                size,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        };
        let frame_buffer = uniform_buffer("simlab frame", stride);
        let params_buffer = uniform_buffer("simlab params", layout.size as u64);
        let frame_group = |frame: &wgpu::Buffer| {
            device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("simlab shader"),
                layout: &bind_layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                            buffer: frame,
                            offset: 0,
                            size: wgpu::BufferSize::new(frame_size),
                        }),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: params_buffer.as_entire_binding(),
                    },
                ],
            })
        };
        let bind_group = frame_group(&frame_buffer);

        // Group 1: each buffer's texture (binding 2k) and sampler (2k + 1),
        // then each picture's, numbered on after the buffers.
        let has_group_1 = !options.buffers.is_empty() || !options.textures.is_empty();
        let textures_layout = has_group_1.then(|| {
            let buffers = options
                .buffers
                .iter()
                .map(|b| (b.format != BufferFormat::Rgba32float, b.filter == BufferFilter::Linear));
            let pictures = options
                .textures
                .iter()
                .map(|t| (true, t.filter == BufferFilter::Linear));
            let entries: Vec<wgpu::BindGroupLayoutEntry> = buffers
                .chain(pictures)
                .enumerate()
                .flat_map(|(k, (filterable, filtering))| {
                    [
                        wgpu::BindGroupLayoutEntry {
                            binding: 2 * k as u32,
                            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                            ty: wgpu::BindingType::Texture {
                                sample_type: wgpu::TextureSampleType::Float { filterable },
                                view_dimension: wgpu::TextureViewDimension::D2,
                                multisampled: false,
                            },
                            count: None,
                        },
                        wgpu::BindGroupLayoutEntry {
                            binding: 2 * k as u32 + 1,
                            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                            ty: wgpu::BindingType::Sampler(if filtering {
                                wgpu::SamplerBindingType::Filtering
                            } else {
                                wgpu::SamplerBindingType::NonFiltering
                            }),
                            count: None,
                        },
                    ]
                })
                .collect();
            device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("simlab buffers"),
                entries: &entries,
            })
        });
        let groups: Vec<Option<&wgpu::BindGroupLayout>> = std::iter::once(Some(&bind_layout))
            .chain(textures_layout.as_ref().map(Some))
            .collect();
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("simlab shader"),
            bind_group_layouts: &groups,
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
                entry_point: Some(&stages.fragment.entry),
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

        // A full-screen pass of `stage` into `format` targets, without depth
        // (buffers) or ignoring it (the background, which the mesh covers).
        let fullscreen_pipeline = |label: &str,
                                   stage: &Stage,
                                   vertex_entry: &str,
                                   format: wgpu::TextureFormat,
                                   depth: Option<wgpu::DepthStencilState>| {
            let fragment = module(stage);
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &fullscreen,
                    entry_point: Some(vertex_entry),
                    buffers: &[],
                    compilation_options: Default::default(),
                },
                fragment: Some(wgpu::FragmentState {
                    module: &fragment,
                    entry_point: Some(&stage.entry),
                    targets: &[Some(format.into())],
                    compilation_options: Default::default(),
                }),
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: depth,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };

        // Background: the runtime's full-screen vertex stage plus the user's
        // fragment stage; it ignores depth so the mesh always covers it.
        let background = stages.background.as_ref().map(|stage| {
            fullscreen_pipeline(
                "simlab background",
                stage,
                "vs_fullscreen",
                color_format,
                Some(wgpu::DepthStencilState {
                    format: DEPTH_FORMAT,
                    depth_write_enabled: Some(false),
                    depth_compare: Some(wgpu::CompareFunction::Always),
                    stencil: Default::default(),
                    bias: Default::default(),
                }),
            )
        });

        let buffers: Vec<Buffer> = options
            .buffers
            .iter()
            .zip(&stages.buffers)
            .map(|(options, stage)| {
                let format = texture_format(options.format);
                let uniforms = uniform_buffer(&options.name, u64::from(MAX_STEPS) * stride);
                let (filter, address) = (
                    match options.filter {
                        BufferFilter::Linear => wgpu::FilterMode::Linear,
                        BufferFilter::Nearest => wgpu::FilterMode::Nearest,
                    },
                    match options.wrap {
                        BufferWrap::Clamp => wgpu::AddressMode::ClampToEdge,
                        BufferWrap::Repeat => wgpu::AddressMode::Repeat,
                    },
                );
                Buffer {
                    pipeline: fullscreen_pipeline(&options.name, stage, "vs_fullscreen_texel", format, None),
                    group: frame_group(&uniforms),
                    uniforms,
                    sampler: device.create_sampler(&wgpu::SamplerDescriptor {
                        label: Some(&options.name),
                        address_mode_u: address,
                        address_mode_v: address,
                        mag_filter: filter,
                        min_filter: filter,
                        ..Default::default()
                    }),
                    options: options.clone(),
                    format,
                    images: Vec::new(),
                    size: (1, 1),
                    current: 0,
                    realloc: true,
                }
            })
            .collect();

        let pictures: Vec<Picture> = options
            .textures
            .iter()
            .map(|t| Picture {
                name: t.name.clone(),
                view: textures::placeholder(device, &t.name),
                sampler: textures::sampler(device, t),
            })
            .collect();

        if let Some(error) = pollster::block_on(scope.pop()) {
            return Err(CompileError::plain(error_chain(&error)));
        }

        let mesh = mesh_mode.then(|| GridMesh::new(device, options.grid, options.size));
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
            params: params.to_vec(),
            values: resolve(params, &ParamValues::new()),
            buffers,
            pictures,
            flip_pictures: !sources.iter().any(|s| has_extension(&s.name, "wgsl")),
            textures_layout,
            texture_groups: HashMap::new(),
            stride,
            steps: options.steps.clone().unwrap_or(Steps::Count(1)),
            reset_on_camera: options.reset_on.iter().any(|r| r == RESET_ON_CAMERA),
            reset_on_params: options.reset_on.iter().any(|r| r == RESET_ON_PARAMS),
            reset_on_names: options
                .reset_on
                .iter()
                .filter(|r| *r != RESET_ON_CAMERA && *r != RESET_ON_PARAMS)
                .cloned()
                .collect(),
            step: 0,
            pending: 0,
            clear: false,
            reset_requested: false,
            last_frame: None,
            stepped_view: None,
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
    /// Buffers start over: their layout may have changed with the code.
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

    /// True when it keeps state between frames (`[[shader.buffers]]`).
    pub fn has_buffers(&self) -> bool {
        !self.buffers.is_empty()
    }

    /// Steps run since the buffers were last cleared (what `iStep` reads in
    /// the image pass after this frame's steps).
    pub fn steps_done(&self) -> u32 {
        self.step
    }

    /// Clears the buffers before the next frame (Restart).
    pub fn restart(&mut self) {
        self.reset_requested = true;
    }

    /// Uploads the pictures of `[[shader.textures]]`, in manifest order (as
    /// `textures::load_images` reads them). Until then each samples as
    /// transparent black.
    pub fn set_images(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        images: &[Image],
    ) -> Result<(), CompileError> {
        if images.len() != self.pictures.len() {
            return Err(CompileError::plain(format!(
                "{} textures declared, {} images given",
                self.pictures.len(),
                images.len()
            )));
        }
        for (picture, image) in self.pictures.iter_mut().zip(images) {
            picture.view = textures::upload(device, queue, &picture.name, image, self.flip_pictures);
        }
        self.texture_groups.clear();
        Ok(())
    }

    pub fn set_params(&mut self, queue: &wgpu::Queue, values: &ParamValues) {
        queue.write_buffer(&self.params_buffer, 0, &self.layout.pack(values));
        let values = resolve(&self.params, values);
        // A speed control (the `steps` parameter) never starts over unless
        // it is named on its own.
        let speed = match &self.steps {
            Steps::Param(name) => Some(name.as_str()),
            Steps::Count(_) => None,
        };
        let restarts = values.iter().any(|(name, v)| {
            self.values.get(name) != Some(v)
                && ((self.reset_on_params && Some(name.as_str()) != speed) || self.reset_on_names.contains(name))
        });
        if restarts {
            self.reset_requested = true;
        }
        self.values = values;
    }

    /// Steps per displayed frame: the manifest's count, or its parameter's value.
    fn steps_per_frame(&self) -> u32 {
        match &self.steps {
            Steps::Count(n) => (*n).min(MAX_STEPS),
            Steps::Param(name) => match self.values.get(name) {
                Some(ParamValue::Number(n)) if *n > 0.0 => (*n as u32).min(MAX_STEPS),
                Some(ParamValue::Number(_)) => 0,
                _ => 1,
            },
        }
    }

    /// Decides what the next `encode` does to the buffers, from one frame's
    /// inputs: how many steps (one batch when time moved; one when the
    /// buffers start over, even with time stopped, so they are never shown
    /// empty; none for a snapshot or a recording, which redraw the moment
    /// just shown), whether they are cleared first, and new sizes.
    fn plan_steps(&mut self, inputs: &FrameInputs) -> u32 {
        let target = (inputs.width.max(1), inputs.height.max(1));
        let advanced = self.last_frame.is_none_or(|f| inputs.frame > f);
        self.last_frame = Some(inputs.frame);
        let mut reset = std::mem::take(&mut self.reset_requested);
        if self.reset_on_camera
            && self
                .stepped_view
                .as_ref()
                .is_some_and(|(camera, plane)| *camera != self.camera || *plane != self.plane)
        {
            reset = true;
        }
        for buffer in &mut self.buffers {
            let wanted = buffer.wanted_size(target);
            // Only a moving frame resizes: a recording draws at its own
            // size between display frames and must not touch the state.
            if buffer.images.is_empty() || (advanced && wanted != buffer.size) {
                buffer.size = wanted;
                buffer.realloc = true;
                reset = true;
            }
        }
        if reset {
            self.step = 0;
            self.clear = true;
        }
        let steps = if advanced {
            self.steps_per_frame()
        } else {
            u32::from(reset)
        };
        if steps > 0 {
            self.stepped_view = Some((self.camera.clone(), self.plane.clone()));
        }
        self.pending = steps;
        steps
    }

    /// Uploads this frame's time, size, pointer and camera, and plans the
    /// buffers' steps (see [`Self::plan_steps`]).
    pub fn update(&mut self, queue: &wgpu::Queue, inputs: &FrameInputs) {
        let plane = self.plane.clone().unwrap_or_default();
        let mut image = FrameUniforms::new(inputs, &self.camera, &plane);
        if !self.buffers.is_empty() {
            let steps = self.plan_steps(inputs);
            for buffer in &self.buffers {
                if steps == 0 {
                    continue;
                }
                let own = buffer.inputs(inputs);
                let mut slots = vec![0u8; (u64::from(steps) * self.stride) as usize];
                for s in 0..steps {
                    let mut uniforms = FrameUniforms::new(&own, &self.camera, &plane);
                    uniforms.time[3] = (self.step + s) as f32;
                    let at = (u64::from(s) * self.stride) as usize;
                    let bytes = bytemuck::bytes_of(&uniforms);
                    slots[at..at + bytes.len()].copy_from_slice(bytes);
                }
                queue.write_buffer(&buffer.uniforms, 0, &slots);
            }
            image.time[3] = (self.step + steps) as f32;
        }
        queue.write_buffer(&self.frame_buffer, 0, bytemuck::bytes_of(&image));
    }

    /// The group 1 bind group for the buffers' current images.
    fn texture_group(&mut self, device: &wgpu::Device) -> Option<wgpu::BindGroup> {
        let Self {
            textures_layout,
            texture_groups,
            buffers,
            pictures,
            ..
        } = self;
        let layout = textures_layout.as_ref()?;
        let key = buffers
            .iter()
            .enumerate()
            .fold(0u32, |key, (k, b)| key | ((b.current as u32) << k));
        let group = texture_groups.entry(key).or_insert_with(|| {
            let buffers = buffers.iter().map(|b| (&b.images[b.current], &b.sampler));
            let pictures = pictures.iter().map(|p| (&p.view, &p.sampler));
            let entries: Vec<wgpu::BindGroupEntry> = buffers
                .chain(pictures)
                .enumerate()
                .flat_map(|(k, (view, sampler))| {
                    [
                        wgpu::BindGroupEntry {
                            binding: 2 * k as u32,
                            resource: wgpu::BindingResource::TextureView(view),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2 * k as u32 + 1,
                            resource: wgpu::BindingResource::Sampler(sampler),
                        },
                    ]
                })
                .collect();
            device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("simlab buffers"),
                layout,
                entries: &entries,
            })
        });
        Some(group.clone())
    }

    /// Allocates and clears the buffers as planned, then runs the planned
    /// steps: every buffer's pass in manifest order (each `repeat` times),
    /// each run reading the latest image of every buffer.
    fn run_buffers(&mut self, device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder) {
        let mut reallocated = false;
        for buffer in &mut self.buffers {
            if buffer.realloc {
                buffer.allocate(device);
                reallocated = true;
            }
        }
        if reallocated {
            self.texture_groups.clear();
        }
        if std::mem::take(&mut self.clear) {
            for buffer in &mut self.buffers {
                buffer.current = 0;
                for view in &buffer.images {
                    clear_pass(encoder, view);
                }
            }
        }
        for s in 0..self.pending {
            let offset = (u64::from(s) * self.stride) as u32;
            for i in 0..self.buffers.len() {
                for _ in 0..self.buffers[i].options.repeat {
                    let textures = self.texture_group(device);
                    let buffer = &self.buffers[i];
                    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some("simlab buffer"),
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: &buffer.images[1 - buffer.current],
                            depth_slice: None,
                            resolve_target: None,
                            ops: wgpu::Operations {
                                // Every texel is drawn; nothing to load.
                                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                                store: wgpu::StoreOp::Store,
                            },
                        })],
                        ..Default::default()
                    });
                    pass.set_pipeline(&buffer.pipeline);
                    pass.set_bind_group(0, &buffer.group, &[offset]);
                    pass.set_bind_group(1, textures.as_ref(), &[]);
                    pass.draw(0..3, 0..1);
                    drop(pass);
                    self.buffers[i].current ^= 1;
                }
            }
        }
        self.step += self.pending;
        self.pending = 0;
    }

    /// Records one frame into `target` (of `size`): the planned buffer
    /// steps, then the image pass.
    pub fn encode(
        &mut self,
        device: &wgpu::Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        size: (u32, u32),
    ) {
        if !self.buffers.is_empty() {
            self.run_buffers(device, encoder);
        }
        let textures = self.texture_group(device);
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
        pass.set_bind_group(0, &self.bind_group, &[0]);
        if let Some(textures) = &textures {
            pass.set_bind_group(1, textures, &[]);
        }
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
