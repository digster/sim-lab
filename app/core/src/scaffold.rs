//! Creating experiments and algorithms from templates.
//!
//! Every template is a small, working algorithm: it opens and runs as soon
//! as it is created, so editing starts from something that moves. Each new
//! experiment and algorithm also gets a `README.md` stub: every one is
//! expected to explain itself (see the project's CLAUDE.md).

use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::library::{ALGORITHM_MANIFEST, EXPERIMENT_MANIFEST};

#[derive(Debug, thiserror::Error)]
pub enum ScaffoldError {
    #[error("a title is required")]
    EmptyTitle,
    #[error("\"{0}\" already exists")]
    Exists(String),
    #[error("\"shared\" is the folder an experiment's algorithms share files from; choose another title")]
    Reserved,
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

/// The starting points for a new algorithm.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export)]
pub enum Template {
    GlslFullscreen,
    WgslFullscreen,
    GlslMesh,
    GlslBuffers,
    RustNative,
    PythonFrames,
    PythonVideo,
    JsCanvas,
    TsCanvas,
}

/// A template as the "New algorithm" dialog lists it.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct TemplateInfo {
    pub id: Template,
    pub label: String,
    pub language: String,
    pub description: String,
}

impl Template {
    pub const ALL: [Template; 9] = [
        Template::GlslFullscreen,
        Template::WgslFullscreen,
        Template::GlslMesh,
        Template::GlslBuffers,
        Template::RustNative,
        Template::PythonFrames,
        Template::PythonVideo,
        Template::JsCanvas,
        Template::TsCanvas,
    ];

    pub fn info(self) -> TemplateInfo {
        let (label, language, description) = match self {
            Template::GlslFullscreen => (
                "GLSL fragment shader",
                "glsl",
                "A full-screen shader, ShaderToy style. Runs on the app's GPU surface.",
            ),
            Template::WgslFullscreen => (
                "WGSL fragment shader",
                "wgsl",
                "A full-screen WGSL shader. Runs on the app's GPU surface.",
            ),
            Template::GlslMesh => (
                "GLSL mesh (vertex + fragment)",
                "glsl",
                "A grid mesh displaced in a vertex shader, seen through an orbit camera.",
            ),
            Template::GlslBuffers => (
                "GLSL stateful shader (buffers)",
                "glsl",
                "A full-screen shader that keeps state between frames in a buffer: simulations on the GPU.",
            ),
            Template::RustNative => (
                "Rust program (GPU)",
                "rust",
                "Its own process with its own wgpu device, drawing into a surface shared with the app.",
            ),
            Template::PythonFrames => (
                "Python program (CPU frames)",
                "python",
                "Its own process (uv), sending NumPy frames to the app.",
            ),
            Template::PythonVideo => (
                "Python program (video clip)",
                "python",
                "Renders a clip offline (uv, NumPy) that the app plays on a loop: for simulations too slow to watch live.",
            ),
            Template::JsCanvas => (
                "JavaScript canvas sketch",
                "javascript",
                "A quick 2D sketch on a canvas, run in the web view (in a worker).",
            ),
            Template::TsCanvas => (
                "TypeScript canvas sketch",
                "typescript",
                "The canvas sketch in TypeScript: types are stripped when it runs, and editors check them.",
            ),
        };
        TemplateInfo {
            id: self,
            label: label.into(),
            language: language.into(),
            description: description.into(),
        }
    }
}

/// A folder name from a title: lower case, words joined by hyphens.
pub fn slugify(title: &str) -> String {
    let mut slug = String::new();
    for c in title.trim().chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
        } else if !slug.ends_with('-') && !slug.is_empty() {
            slug.push('-');
        }
    }
    slug.trim_end_matches('-').to_owned()
}

/// TOML string literal (quoted and escaped).
fn quoted(text: &str) -> String {
    toml::Value::String(text.to_owned()).to_string()
}

fn new_folder(parent: &Path, title: &str) -> Result<(String, PathBuf), ScaffoldError> {
    let id = slugify(title);
    if id.is_empty() {
        return Err(ScaffoldError::EmptyTitle);
    }
    let dir = parent.join(&id);
    if dir.exists() {
        return Err(ScaffoldError::Exists(id));
    }
    std::fs::create_dir_all(&dir)?;
    Ok((id, dir))
}

/// Creates `<root>/<slug>/experiment.toml`. Returns the experiment id.
pub fn create_experiment(
    root: &Path,
    title: &str,
    description: &str,
    tags: &[String],
) -> Result<String, ScaffoldError> {
    let (id, dir) = new_folder(root, title)?;
    let tags: Vec<String> = tags.iter().map(|t| quoted(t)).collect();
    std::fs::write(
        dir.join(EXPERIMENT_MANIFEST),
        format!(
            "title = {}\ndescription = {}\ntags = [{}]\n",
            quoted(title.trim()),
            quoted(description.trim()),
            tags.join(", ")
        ),
    )?;
    std::fs::write(
        dir.join(README),
        templates::EXPERIMENT_README
            .replace("{title}", title.trim())
            .replace("{description}", description.trim()),
    )?;
    Ok(id)
}

/// The explainer every experiment and algorithm folder has.
pub use crate::readme::README;

/// A path from `from` to `to`: relative when they share a folder below the
/// root (an algorithm inside the repository, so the checkout can move),
/// otherwise `to` itself.
fn relative(from: &Path, to: &Path) -> PathBuf {
    let from: Vec<Component> = from.components().collect();
    let to_parts: Vec<Component> = to.components().collect();
    let common = from.iter().zip(&to_parts).take_while(|(a, b)| a == b).count();
    if common <= 1 {
        return to.to_owned();
    }
    let mut out = PathBuf::new();
    for _ in common..from.len() {
        out.push("..");
    }
    for part in &to_parts[common..] {
        out.push(part.as_os_str());
    }
    out
}

/// Creates a new algorithm in `experiment_dir` from `template`. `sdk_root`
/// is the repository's `sdk/` folder (native templates depend on it).
/// Returns the algorithm id.
pub fn create_algorithm(
    experiment_dir: &Path,
    title: &str,
    template: Template,
    sdk_root: &Path,
) -> Result<String, ScaffoldError> {
    if slugify(title) == crate::manifest::SHARED_FOLDER {
        return Err(ScaffoldError::Reserved);
    }
    let (id, dir) = new_folder(experiment_dir, title)?;
    // Resolve `..` and symlinks (/tmp is /private/tmp) before comparing.
    let resolve = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_owned());
    let sdk = relative(&resolve(&dir), &resolve(sdk_root));
    let sdk = sdk.display().to_string();
    let title_q = quoted(title.trim());
    let speed = "\n[[params]]\nname = \"speed\"\nlabel = \"Speed\"\ntype = \"float\"\nmin = 0.0\nmax = 4.0\ndefault = 1.0\nstep = 0.05\n";
    let files: Vec<(String, String)> = match template {
        Template::GlslFullscreen => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"glsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"main.frag\"]\n{speed}"
                ),
            ),
            ("main.frag".into(), templates::GLSL_FRAGMENT.into()),
        ],
        Template::WgslFullscreen => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"wgsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"main.wgsl\"]\n{speed}"
                ),
            ),
            ("main.wgsl".into(), templates::WGSL_FRAGMENT.into()),
        ],
        Template::GlslMesh => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"glsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"surface.vert\", \"surface.frag\"]\n\n[shader]\ngrid = 160\nsize = 24.0\ncamera = {{ distance = 22.0, pitch = 30.0 }}\n{speed}"
                ),
            ),
            ("surface.vert".into(), templates::GLSL_MESH_VERTEX.into()),
            ("surface.frag".into(), templates::GLSL_MESH_FRAGMENT.into()),
        ],
        Template::GlslBuffers => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"glsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"state.frag\", \"image.frag\"]\n\n[shader]\nsteps = 4\n\n[[shader.buffers]]\nname = \"state\"\nfile = \"state.frag\"\nscale = 0.5\n{speed}"
                ),
            ),
            ("state.frag".into(), templates::GLSL_BUFFER_STATE.into()),
            ("image.frag".into(), templates::GLSL_BUFFER_IMAGE.into()),
        ],
        Template::RustNative => {
            let package = format!("simlab-{id}");
            vec![
                (
                    ALGORITHM_MANIFEST.into(),
                    format!(
                        "title = {title_q}\nlanguage = \"rust\"\nruntime = \"native\"\noutput = \"surface\"\nbuild = \"cargo build --release\"\nrun = \"./target/release/{package}\"\nfiles = [\"src/main.rs\", \"Cargo.toml\"]\n{speed}"
                    ),
                ),
                (
                    "Cargo.toml".into(),
                    templates::RUST_CARGO
                        .replace("{package}", &package)
                        .replace("{sdk}", &sdk),
                ),
                ("src/main.rs".into(), templates::RUST_MAIN.into()),
            ]
        }
        Template::PythonFrames => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"python\"\nruntime = \"native\"\noutput = \"frames\"\nbuild = \"uv sync --quiet\"\nrun = \"uv run --quiet python main.py\"\nfiles = [\"main.py\", \"pyproject.toml\"]\n{speed}"
                ),
            ),
            (
                "pyproject.toml".into(),
                templates::PYTHON_PROJECT
                    .replace("{package}", &id)
                    .replace("{sdk}", &sdk),
            ),
            ("main.py".into(), templates::PYTHON_MAIN.into()),
        ],
        Template::PythonVideo => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"python\"\nruntime = \"native\"\noutput = \"video\"\nbuild = \"uv sync --quiet\"\nrun = \"uv run --quiet python main.py\"\nfiles = [\"main.py\", \"pyproject.toml\"]\n\n[[params]]\nname = \"seconds\"\nlabel = \"Clip length (s)\"\ntype = \"int\"\nmin = 1\nmax = 10\ndefault = 3\n"
                ),
            ),
            (
                "pyproject.toml".into(),
                templates::PYTHON_PROJECT
                    .replace("{package}", &id)
                    .replace("{sdk}", &sdk),
            ),
            ("main.py".into(), templates::PYTHON_VIDEO_MAIN.into()),
        ],
        Template::JsCanvas => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"javascript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = [\"main.js\"]\n{speed}"
                ),
            ),
            ("main.js".into(), templates::JS_MAIN.into()),
        ],
        Template::TsCanvas => vec![
            (
                ALGORITHM_MANIFEST.into(),
                format!(
                    "title = {title_q}\nlanguage = \"typescript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = [\"main.ts\"]\n{speed}"
                ),
            ),
            ("main.ts".into(), templates::TS_MAIN.replace("{sdk}", &sdk)),
        ],
    };
    let readme = templates::ALGORITHM_README
        .replace("{title}", title.trim())
        .replace("{template}", &template.info().label);
    for (name, text) in files.into_iter().chain([(README.to_owned(), readme)]) {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(path, text)?;
    }
    Ok(id)
}

/// Template sources. Kept small, commented and runnable. Public so the
/// render crate's tests can compile the shader ones.
pub mod templates {
    pub const EXPERIMENT_README: &str = r#"# {title}

{description}

## The problem

What this experiment explores, and why it is hard or interesting.

## The algorithms

| Algorithm | Idea | Strengths | Weaknesses |
|-----------|------|-----------|------------|

## What to look for

What differs between the algorithms when you open them, or compare two side
by side.

## Further reading
"#;

    pub const ALGORITHM_README: &str = r#"# {title}

Started from the "{template}" template. Replace this with an explanation
for someone meeting the algorithm for the first time.

## The idea

## How it works

The key steps or equations, and where they are in the source files.

## Parameters

| Parameter | Effect |
|-----------|--------|

## What to look for

## Limits

## References
"#;

    pub const GLSL_FRAGMENT: &str = r#"// A full-screen GLSL shader. Sim Lab provides fragCoord, iResolution, iTime,
// iMouse and each parameter by name (see docs/shader-runtime.md).

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    vec3 col = 0.5 + 0.5 * cos(iTime * speed + uv.xyx * 3.0 + vec3(0.0, 2.0, 4.0));
    // A ring that follows the pointer while it is over the pane.
    float d = length(fragCoord - iMouse.xy) / iResolution.y;
    col += iMouse.w * smoothstep(0.012, 0.0, abs(d - 0.06));
    // Keys reach the shader while the output has focus (click it first).
    if (keyDown(KEY_SPACE)) col = 1.0 - col;
    fragColor = vec4(col, 1.0);
}
"#;

    pub const WGSL_FRAGMENT: &str = r#"// A full-screen WGSL shader. Sim Lab provides `frame` (resolution, time,
// mouse, camera) and `params` (see docs/shader-runtime.md).

@fragment
fn fs_main(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let uv = pos.xy / frame.resolution.xy;
    let t = frame.time.x * params.speed;
    var col = 0.5 + 0.5 * cos(t + vec3<f32>(uv.x, uv.y, uv.x) * 3.0 + vec3<f32>(0.0, 2.0, 4.0));
    // A ring that follows the pointer while it is over the pane.
    let d = distance(pos.xy, frame.mouse.xy) / frame.resolution.y;
    col += frame.mouse.w * smoothstep(0.012, 0.0, abs(d - 0.06));
    // Keys reach the shader while the output has focus (click it first).
    if (key_down(KEY_SPACE)) { col = 1.0 - col; }
    return vec4<f32>(col, 1.0);
}
"#;

    pub const GLSL_MESH_VERTEX: &str = r#"// Mesh mode: Sim Lab draws a grid (`position`, `uv`) and supplies the orbit
// camera (`viewProjection`). Drag in the pane to orbit, scroll to zoom.

layout(location = 0) out vec3 vWorld;

void main() {
    vec3 p = position;
    p.y = sin(p.x * 0.6 + iTime * speed) * cos(p.z * 0.5 + iTime * speed * 0.7);
    vWorld = p;
    gl_Position = viewProjection * vec4(p, 1.0);
}
"#;

    pub const GLSL_MESH_FRAGMENT: &str = r#"layout(location = 0) in vec3 vWorld;

void main() {
    // Flat normals from screen-space derivatives.
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float light = 0.3 + 0.7 * clamp(dot(n, normalize(vec3(0.4, 1.0, 0.3))), 0.0, 1.0);
    fragColor = vec4(vec3(0.25, 0.55, 0.85) * light, 1.0);
}
"#;

    pub const GLSL_BUFFER_STATE: &str = r#"// The buffer pass: it draws the buffer `state` (see algorithm.toml) and
// runs `steps` times per frame, each time reading the last result. Here
// heat spreads to the neighbours and slowly cools; wandering sources and
// the pointer (click and drag) add heat. See docs/shader-runtime.md,
// "Buffers".

float heatAt(vec2 pixel) {
    return texture(state, pixel / iResolution.xy).r;
}

void main() {
    // Diffusion: the average of the four neighbours.
    float heat = 0.25 * (heatAt(fragCoord + vec2(1.0, 0.0)) + heatAt(fragCoord - vec2(1.0, 0.0))
        + heatAt(fragCoord + vec2(0.0, 1.0)) + heatAt(fragCoord - vec2(0.0, 1.0)));
    heat *= 0.996;
    // Three sources wander on Lissajous paths.
    for (int i = 0; i < 3; i++) {
        float t = iTime * speed * (0.5 + 0.25 * float(i)) + 2.1 * float(i);
        vec2 p = (0.5 + vec2(0.38 * cos(1.3 * t), 0.36 * sin(t))) * iResolution.xy;
        vec2 d = fragCoord - p;
        heat += 0.35 * exp(-dot(d, d) / 18.0);
    }
    // The pointer, while pressed.
    if (iMouse.z > 0.5) {
        vec2 d = fragCoord - iMouse.xy;
        heat += exp(-dot(d, d) / 30.0);
    }
    fragColor = vec4(min(heat, 8.0), 0.0, 0.0, 1.0);
}
"#;

    pub const GLSL_BUFFER_IMAGE: &str = r#"// The image pass: it reads the buffer by uv (so it works at any size)
// and maps heat to colour. Hold Space to see the raw values.

void main() {
    float heat = texture(state, fragCoord / iResolution.xy).r;
    float t = 1.0 - exp(-heat * 0.9);
    vec3 col = mix(vec3(0.02, 0.03, 0.08), vec3(0.75, 0.12, 0.25), smoothstep(0.0, 0.5, t));
    col = mix(col, vec3(1.0, 0.75, 0.3), smoothstep(0.45, 0.95, t));
    if (keyDown(KEY_SPACE)) col = vec3(heat * 0.25);
    fragColor = vec4(col, 1.0);
}
"#;

    pub const RUST_CARGO: &str = r#"[package]
name = "{package}"
version = "0.1.0"
edition = "2024"
publish = false

# Builds on its own, outside the Sim Lab workspace.
[workspace]

[dependencies]
simlab-sdk = { path = "{sdk}/rust" }
wgpu = "30.0.2"
"#;

    pub const RUST_MAIN: &str = r#"//! A native Sim Lab program: its own process and wgpu device, drawing into
//! the surfaces the app shares with it (see docs/native-programs.md).

use std::time::{Duration, Instant};

use simlab::gpu::Gpu;
use simlab::protocol::{PointerKind, ToProgram};
use simlab::Program;

const SHADER: &str = r"
// 32 bytes: size, pointer, time, inverted (0/1), padding to 16-byte multiple.
struct U { size: vec2<f32>, pointer: vec2<f32>, time: f32, inverted: f32, _pad: vec2<f32> };
@group(0) @binding(0) var<uniform> u: U;

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let uv = pos.xy / u.size;
    var col = 0.5 + 0.5 * cos(u.time + vec3<f32>(uv.x, uv.y, uv.x) * 3.0 + vec3<f32>(0.0, 2.0, 4.0));
    let d = distance(pos.xy, u.pointer) / u.size.y;
    col += smoothstep(0.012, 0.0, abs(d - 0.06));
    if (u.inverted > 0.5) { col = 1.0 - col; }
    return vec4<f32>(col, 1.0);
}
";

fn main() {
    let mut program = Program::connect();
    let gpu = Gpu::new_headless("my program").expect("a Metal device");
    let mut target = program.shared_target(&gpu.device).expect("shared surfaces from Sim Lab");

    let module = gpu.device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(SHADER.into()),
    });
    let uniforms = gpu.device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: 32,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let pipeline = gpu.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: None,
        layout: None,
        vertex: wgpu::VertexState {
            module: &module,
            entry_point: Some("vs"),
            buffers: &[],
            compilation_options: Default::default(),
        },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs"),
            targets: &[Some(target.format().into())],
            compilation_options: Default::default(),
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    let bind_group = gpu.device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[wgpu::BindGroupEntry { binding: 0, resource: uniforms.as_entire_binding() }],
    });

    let (mut pointer, mut time, mut last) = ([-100.0f32; 2], 0.0f32, Instant::now());
    loop {
        for event in program.events() {
            match event {
                ToProgram::Surface { .. } => {
                    target.refresh(&gpu.device).expect("resized surfaces");
                }
                // Hide the ring when the pointer leaves the pane.
                ToProgram::Pointer { kind: PointerKind::Leave, .. } => pointer = [-100.0; 2],
                ToProgram::Pointer { x, y, .. } => pointer = [x, y],
                ToProgram::Quit => return,
                _ => {}
            }
        }
        let now = Instant::now();
        if !program.paused() {
            time += (now - last).as_secs_f32() * program.param("speed", 1.0) as f32;
        }
        last = now;

        let (w, h) = target.size();
        // Keys arrive while the output has focus (click it first).
        let inverted = if program.key_down("Space") { 1.0 } else { 0.0 };
        let data = [w as f32, h as f32, pointer[0], pointer[1], time, inverted, 0.0, 0.0];
        gpu.queue.write_buffer(&uniforms, 0, &data.iter().flat_map(|f| f.to_le_bytes()).collect::<Vec<u8>>());
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: None,
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target.view(),
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &bind_group, &[]);
            pass.draw(0..3, 0..1);
        }
        gpu.queue.submit([encoder.finish()]);
        target.present(&gpu.device);
        std::thread::sleep(Duration::from_millis(16));
    }
}
"#;

    pub const JS_MAIN: &str = r#"// A web sketch: an ES module run in a worker, drawing on a canvas the
// size of the output pane (see docs/web-runtime.md). `lab` holds the
// canvas, its 2D context (`lab.ctx`), time, pointer and parameters.

export function draw(lab) {
  const { ctx, width, height, time, pointer, params } = lab;
  const t = time * params.speed;
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `hsl(${(t * 40) % 360} 70% 45%)`);
  gradient.addColorStop(1, `hsl(${(t * 40 + 120) % 360} 70% 35%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  // Keys arrive while the output has focus (click it first).
  if (lab.keys.has("Space")) {
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
  }

  // A ring that follows the pointer while it is over the pane.
  if (pointer.inside) {
    ctx.strokeStyle = "white";
    ctx.lineWidth = 3 * lab.pixelRatio;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 24 * lab.pixelRatio, 0, Math.PI * 2);
    ctx.stroke();
  }
}
"#;

    pub const PYTHON_VIDEO_MAIN: &str = r#""""A native Sim Lab program with video output (see docs/native-programs.md).

For simulations too slow to watch live: compute every frame first, as long
as that takes, write them into a clip, and Sim Lab plays it on a loop.
Changing a parameter takes effect on Restart (it renders again).
"""

import numpy as np

import simlab

lab = simlab.connect()
width, height, fps = 640, 360, 30
total = fps * int(lab.param("seconds", 3))
y, x = np.mgrid[0:height, 0:width] / np.array([height, width]).reshape(2, 1, 1)

with lab.video(width, height, fps=fps) as clip:
    for i in range(total):
        # One full turn of the colour wheel per clip, so it loops seamlessly.
        phase = 2 * np.pi * i / total
        rgb = 0.5 + 0.5 * np.cos(phase + np.stack([x, y, x], axis=-1) * 3.0 + np.array([0.0, 2.0, 4.0]))
        clip.write((rgb * 255).astype(np.uint8))
        if i % fps == 0:
            print(f"rendered {i} of {total} frames", flush=True)
print("clip done; Sim Lab plays it on a loop", flush=True)
"#;

    pub const TS_MAIN: &str = r#"/// <reference path="{sdk}/web/simlab.d.ts" />
// A TypeScript web sketch: an ES module run in a worker, drawing on a canvas
// the size of the output pane (see docs/web-runtime.md). Sim Lab strips the
// types when it runs; the reference above lets editors check them.

export function draw(lab: Lab): void {
  const { ctx, width, height, time, pointer } = lab;
  const t = time * (lab.params.speed as number);
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `hsl(${(t * 40) % 360} 70% 45%)`);
  gradient.addColorStop(1, `hsl(${(t * 40 + 120) % 360} 70% 35%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  // Keys arrive while the output has focus (click it first).
  if (lab.keys.has("Space")) {
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
  }

  // A ring that follows the pointer while it is over the pane.
  if (pointer.inside) {
    ctx.strokeStyle = "white";
    ctx.lineWidth = 3 * lab.pixelRatio;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 24 * lab.pixelRatio, 0, Math.PI * 2);
    ctx.stroke();
  }
}
"#;

    pub const PYTHON_PROJECT: &str = r#"[project]
name = "{package}"
version = "0.1.0"
requires-python = ">=3.10"
dependencies = ["numpy>=2", "simlab"]

[tool.uv]
package = false

[tool.uv.sources]
simlab = { path = "{sdk}/python", editable = true }
"#;

    pub const PYTHON_MAIN: &str = r#""""A native Sim Lab program sending CPU frames (see docs/native-programs.md)."""

import time

import numpy as np

import simlab

lab = simlab.connect()
width, height = 640, 400
frames = lab.frames(width, height)
y, x = np.mgrid[0:height, 0:width] / np.array([height, width]).reshape(2, 1, 1)
pointer = (-100.0, -100.0)
t = 0.0
last = time.perf_counter()

while lab.running:
    for event in lab.poll():
        if isinstance(event, simlab.PointerEvent):
            # Hide the ring when the pointer leaves the pane.
            pointer = (-100.0, -100.0) if event.kind == "leave" else (event.x, event.y)
    now = time.perf_counter()
    if not lab.paused:
        t += (now - last) * float(lab.param("speed", 1.0))
    last = now

    rgb = 0.5 + 0.5 * np.cos(t + np.stack([x, y, x], axis=-1) * 3.0 + np.array([0.0, 2.0, 4.0]))
    ring = np.abs(np.hypot(x * width - pointer[0], y * height - pointer[1]) - 24.0) < 2.0
    rgb[ring] = 1.0
    # Keys arrive while the output has focus (click it first).
    if lab.key_down("Space"):
        rgb = 1.0 - rgb
    frames.write((rgb * 255).astype(np.uint8))
    time.sleep(1 / 30)
"#;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Library;

    #[test]
    fn slugs_are_folder_safe() {
        assert_eq!(slugify("  Gerstner Waves! "), "gerstner-waves");
        assert_eq!(slugify("FFT/Ocean (CPU)"), "fft-ocean-cpu");
        assert_eq!(slugify("???"), "");
    }

    #[test]
    fn relative_paths_climb_to_the_sdk() {
        assert_eq!(
            relative(Path::new("/r/experiments/water/alg"), Path::new("/r/sdk")),
            Path::new("../../../sdk")
        );
        // Nothing in common but the root: keep it absolute.
        assert_eq!(
            relative(Path::new("/tmp/lib/exp/alg"), Path::new("/r/sdk")),
            Path::new("/r/sdk")
        );
    }

    #[test]
    fn experiments_are_created_once() {
        let root = tempfile::tempdir().unwrap();
        let id = create_experiment(root.path(), "Particle \"Systems\"", "Flocks.", &["simulation".into()]).unwrap();
        assert_eq!(id, "particle-systems");
        let lib = Library::scan(root.path()).unwrap();
        let exp = lib.experiment(&id).unwrap();
        assert_eq!(exp.title(), "Particle \"Systems\"", "quotes survive TOML escaping");
        assert_eq!(exp.manifest.as_ref().unwrap().tags, ["simulation"]);
        assert!(matches!(
            create_experiment(root.path(), "Particle Systems", "", &[]),
            Err(ScaffoldError::Exists(_))
        ));
        assert!(matches!(
            create_experiment(root.path(), "  ", "", &[]),
            Err(ScaffoldError::EmptyTitle)
        ));
        assert!(matches!(
            create_algorithm(&root.path().join(&id), "Shared", Template::GlslFullscreen, root.path()),
            Err(ScaffoldError::Reserved)
        ));
        assert!(!root.path().join(&id).join("shared").exists());
        let readme = std::fs::read_to_string(root.path().join(&id).join(README)).unwrap();
        assert!(readme.starts_with("# Particle \"Systems\"\n\nFlocks."), "{readme}");
    }

    #[test]
    fn every_template_creates_a_runnable_algorithm() {
        let root = tempfile::tempdir().unwrap();
        let exp = create_experiment(root.path(), "Exp", "", &[]).unwrap();
        for template in Template::ALL {
            let title = format!("New {}", template.info().label);
            let id = create_algorithm(&root.path().join(&exp), &title, template, Path::new("/repo/sdk")).unwrap();
            let lib = Library::scan(root.path()).unwrap();
            let alg = lib.algorithm(&exp, &id).unwrap();
            let errors: Vec<_> = alg
                .issues
                .iter()
                .filter(|i| i.severity == crate::Severity::Error)
                .collect();
            assert!(alg.runnable(), "{template:?}: {errors:?}");
            assert_eq!(alg.manifest.as_ref().unwrap().language, template.info().language);
            let readme = std::fs::read_to_string(alg.dir.join(README)).unwrap();
            assert!(readme.starts_with(&format!("# {title}\n")), "{template:?}: {readme}");
        }
    }
}
