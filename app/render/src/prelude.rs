//! Text the runtime puts in front of the user's shader code.
//!
//! The prelude declares the `frame` and `params` uniform blocks (and, for
//! GLSL, ShaderToy-style names), so an algorithm file contains only its own
//! logic. The user's files follow it: for GLSL, the `.glsl` libraries and
//! then the stage's own file; for WGSL, every `.wgsl` file in listed order.
//! [`Prelude::locate`] maps a line of the joined text back to the file it
//! came from, so messages point into the user's files.

use crate::params::ParamsLayout;

/// Which GLSL stage a prelude is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GlslStage {
    Vertex,
    /// The image the pane shows (or the background behind a mesh).
    Fragment,
    /// A `[[shader.buffers]]` pass, drawing into its buffer.
    Buffer,
}

/// What every stage can sample, by name: the buffers in manifest order, then
/// the pictures (`[[shader.textures]]`). Entry `k` is at bindings `2k`
/// (texture) and `2k + 1` (sampler) of group 1.
pub type BufferNames<'a> = &'a [&'a str];

/// GLSL declarations for the buffers: a texture and a sampler each, and the
/// buffer's name as a `sampler2D`, so `texture(state, uv)`,
/// `texelFetch(state, p, 0)` and `textureSize(state, 0)` work as written.
fn glsl_buffers(buffers: BufferNames<'_>) -> String {
    let mut text = String::new();
    for (k, name) in buffers.iter().enumerate() {
        let (t, s) = (2 * k, 2 * k + 1);
        text.push_str(&format!(
            "layout(set = 1, binding = {t}) uniform texture2D _simlab_buffer_{name};\n\
             layout(set = 1, binding = {s}) uniform sampler _simlab_sampler_{name};\n\
             #define {name} sampler2D(_simlab_buffer_{name}, _simlab_sampler_{name})\n"
        ));
    }
    text
}

/// WGSL declarations for the buffers: `<name>: texture_2d<f32>` and
/// `<name>_sampler`.
fn wgsl_buffers(buffers: BufferNames<'_>) -> String {
    let mut text = String::new();
    for (k, name) in buffers.iter().enumerate() {
        let (t, s) = (2 * k, 2 * k + 1);
        text.push_str(&format!(
            "@group(1) @binding({t}) var {name}: texture_2d<f32>;\n\
             @group(1) @binding({s}) var {name}_sampler: sampler;\n"
        ));
    }
    text
}

/// A user file inside the joined source.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Segment {
    pub file: String,
    /// Lines of the joined source before the file's first line.
    pub start: u32,
    /// Lines the file takes (a missing final newline is added).
    pub lines: u32,
}

/// The prelude and the user's files, joined.
#[derive(Debug, Clone)]
pub struct Prelude {
    pub source: String,
    /// Number of lines of Sim Lab's own declarations, before the first file.
    pub lines: u32,
    pub segments: Vec<Segment>,
}

impl Prelude {
    /// The file and 1-based line in it for a 1-based `line` of the joined
    /// source; `None` inside Sim Lab's declarations.
    pub fn locate(&self, line: u32) -> Option<(&str, u32)> {
        self.segments
            .iter()
            .find(|s| line > s.start && line <= s.start + s.lines)
            .map(|s| (s.file.as_str(), line - s.start))
    }

    /// The last file, the stage's own (libraries come first).
    pub fn main_file(&self) -> &str {
        self.segments.last().map_or("", |s| s.file.as_str())
    }
}

/// A user file to join: its name as listed, and its text.
pub type UserFile<'a> = (&'a str, &'a str);

fn join(prelude: String, files: &[UserFile<'_>], transform: impl Fn(&str) -> String) -> Prelude {
    let lines = prelude.matches('\n').count() as u32;
    let mut source = prelude;
    let mut segments = Vec::with_capacity(files.len());
    let mut start = lines;
    for (name, text) in files {
        let mut text = transform(text);
        if !text.ends_with('\n') {
            text.push('\n');
        }
        let count = text.matches('\n').count() as u32;
        segments.push(Segment {
            file: (*name).to_owned(),
            start,
            lines: count,
        });
        start += count;
        source.push_str(&text);
    }
    Prelude {
        source,
        lines,
        segments,
    }
}

/// GLSL 450 prelude, then `files` (the libraries, then the stage's own
/// file). A `#version` line in any of them is blanked rather than removed,
/// so line numbers stay put.
pub fn glsl(stage: GlslStage, params: &ParamsLayout, buffers: BufferNames<'_>, files: &[UserFile<'_>]) -> Prelude {
    let mut text = String::from(
        "#version 450\n\
         layout(set = 0, binding = 0, std140) uniform SimLabFrame {\n\
         \x20   vec4 _simlab_resolution;\n\
         \x20   vec4 _simlab_mouse;\n\
         \x20   vec4 _simlab_time;\n\
         \x20   mat4 view;\n\
         \x20   mat4 projection;\n\
         \x20   mat4 viewProjection;\n\
         \x20   mat4 inverseViewProjection;\n\
         \x20   vec4 _simlab_camera;\n\
         \x20   uvec4 _simlab_keys;\n\
         \x20   vec4 _simlab_plane;\n\
         };\n",
    );
    text.push_str("layout(set = 0, binding = 1, std140) uniform SimLabParams {\n");
    text.push_str(&params.glsl_fields());
    text.push_str("};\n");
    text.push_str(&glsl_buffers(buffers));
    // ShaderToy-style names. fragCoord and iMouse use a bottom-left origin,
    // like ShaderToy; gl_FragCoord itself is top-left (WebGPU convention).
    // iStep counts buffer steps since the buffers were last cleared.
    text.push_str(
        "#define iResolution _simlab_resolution.xyz\n\
         #define iTime _simlab_time.x\n\
         #define iTimeDelta _simlab_time.y\n\
         #define iFrame int(_simlab_time.z)\n\
         #define iStep int(_simlab_time.w)\n\
         #define iMouse vec4(_simlab_mouse.x, _simlab_resolution.y - _simlab_mouse.y, _simlab_mouse.zw)\n\
         #define cameraPosition _simlab_camera.xyz\n\
         bool keyDown(int code) { return code >= 0 && code < 128 && (_simlab_keys[code >> 5] & (1u << uint(code & 31))) != 0u; }\n\
         const int KEY_SPACE = 32; const int KEY_ENTER = 13; const int KEY_SHIFT = 16;\n\
         const int KEY_LEFT = 37; const int KEY_UP = 38; const int KEY_RIGHT = 39; const int KEY_DOWN = 40;\n\
         #define planeCenter _simlab_plane.xy\n\
         #define planeHeight _simlab_plane.z\n\
         vec2 planePoint(vec2 pixel) { return _simlab_plane.xy + (pixel - 0.5 * _simlab_resolution.xy) / _simlab_resolution.y * _simlab_plane.z; }\n",
    );
    match stage {
        GlslStage::Fragment => text.push_str(
            "#define fragCoord vec2(gl_FragCoord.x, _simlab_resolution.y - gl_FragCoord.y)\n\
             layout(location = 0) out vec4 fragColor;\n",
        ),
        // A buffer is stored with its rows in fragCoord order (row 0 holds
        // fragCoord.y = 0), so `texture(buffer, fragCoord / iResolution.xy)`
        // and `texelFetch(buffer, ivec2(fragCoord), 0)` read back the texel
        // a pass wrote at fragCoord, in every pass, the image's included,
        // where that row shows at the bottom as ShaderToy's does.
        GlslStage::Buffer => text.push_str(
            "#define fragCoord gl_FragCoord.xy\n\
             layout(location = 0) out vec4 fragColor;\n",
        ),
        GlslStage::Vertex => text.push_str(
            "layout(location = 0) in vec3 position;\n\
             layout(location = 1) in vec2 uv;\n",
        ),
    }
    join(text, files, blank_version_line)
}

/// WGSL prelude: the `frame` and `params` uniforms, and `VertexInput` for
/// vertex shaders in mesh mode; then `files`, joined into one module.
pub fn wgsl(params: &ParamsLayout, buffers: BufferNames<'_>, files: &[UserFile<'_>]) -> Prelude {
    let mut text = String::from(
        "struct SimLabFrame {\n\
         \x20   resolution: vec4<f32>,\n\
         \x20   mouse: vec4<f32>,\n\
         \x20   time: vec4<f32>,\n\
         \x20   view: mat4x4<f32>,\n\
         \x20   projection: mat4x4<f32>,\n\
         \x20   view_projection: mat4x4<f32>,\n\
         \x20   inverse_view_projection: mat4x4<f32>,\n\
         \x20   camera: vec4<f32>,\n\
         \x20   keys: vec4<u32>,\n\
         \x20   plane: vec4<f32>,\n\
         }\n\
         @group(0) @binding(0) var<uniform> frame: SimLabFrame;\n\
         fn key_down(code: u32) -> bool { return code < 128u && (frame.keys[code >> 5u] & (1u << (code & 31u))) != 0u; }\n\
         fn plane_point(pixel: vec2<f32>) -> vec2<f32> { let r = frame.resolution.xy; return frame.plane.xy + vec2<f32>(pixel.x - 0.5 * r.x, 0.5 * r.y - pixel.y) / r.y * frame.plane.z; }\n\
         const KEY_SPACE: u32 = 32u; const KEY_ENTER: u32 = 13u; const KEY_SHIFT: u32 = 16u;\n\
         const KEY_LEFT: u32 = 37u; const KEY_UP: u32 = 38u; const KEY_RIGHT: u32 = 39u; const KEY_DOWN: u32 = 40u;\n\
         struct SimLabParams {\n",
    );
    text.push_str(&params.wgsl_fields());
    text.push_str(
        "}\n\
         @group(0) @binding(1) var<uniform> params: SimLabParams;\n\
         struct VertexInput {\n\
         \x20   @location(0) position: vec3<f32>,\n\
         \x20   @location(1) uv: vec2<f32>,\n\
         }\n",
    );
    text.push_str(&wgsl_buffers(buffers));
    join(text, files, str::to_owned)
}

/// The runtime's own vertex stage for full-screen fragment shaders: one
/// triangle covering the target, passing `uv` (0..1). `vs_fullscreen`
/// (images) gives it a bottom-left origin; `vs_fullscreen_texel` (buffer
/// passes) a top-left one, the texture's own, so in a buffer pass `uv` is
/// where `textureSample` reads this texel back.
pub const FULLSCREEN_VERTEX: &str = "\
struct FullscreenOut {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
}
@vertex
fn vs_fullscreen(@builtin(vertex_index) i: u32) -> FullscreenOut {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    var out: FullscreenOut;
    out.position = vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
    out.uv = uv;
    return out;
}
@vertex
fn vs_fullscreen_texel(@builtin(vertex_index) i: u32) -> FullscreenOut {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    var out: FullscreenOut;
    out.position = vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
    out.uv = vec2<f32>(uv.x, 1.0 - uv.y);
    return out;
}
";

fn blank_version_line(user: &str) -> String {
    let mut out = String::with_capacity(user.len());
    for line in user.split_inclusive('\n') {
        if line.trim_start().starts_with("#version") {
            out.push_str(if line.ends_with('\n') { "\n" } else { "" });
        } else {
            out.push_str(line);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_count_matches_prelude() {
        let layout = ParamsLayout::new(&[]);
        let p = glsl(GlslStage::Fragment, &layout, &[], &[("a.frag", "void main() {}\n")]);
        let user_line = p.source.lines().nth(p.lines as usize).unwrap();
        assert_eq!(user_line, "void main() {}");

        let p = wgsl(&layout, &[], &[("a.wgsl", "fn f() {}\n")]);
        assert_eq!(p.source.lines().nth(p.lines as usize).unwrap(), "fn f() {}");
    }

    #[test]
    fn lines_map_back_to_each_file() {
        let layout = ParamsLayout::new(&[]);
        // The library has no final newline; one is added so files stay on their own lines.
        let p = glsl(
            GlslStage::Fragment,
            &layout,
            &[],
            &[
                (
                    "../shared/lib.glsl",
                    "float a() { return 1.0; }\nfloat b() { return 2.0; }",
                ),
                ("main.frag", "void main() {}\n"),
            ],
        );
        let first = p.lines + 1;
        assert_eq!(p.locate(first), Some(("../shared/lib.glsl", 1)));
        assert_eq!(p.locate(first + 1), Some(("../shared/lib.glsl", 2)));
        assert_eq!(p.locate(first + 2), Some(("main.frag", 1)));
        assert_eq!(p.locate(first + 3), None);
        assert_eq!(p.locate(1), None, "Sim Lab's own declarations");
        assert_eq!(p.source.lines().nth((first + 1) as usize).unwrap(), "void main() {}");
        assert_eq!(p.main_file(), "main.frag");
    }

    #[test]
    fn user_version_line_is_blanked_not_removed() {
        let layout = ParamsLayout::new(&[]);
        let p = glsl(
            GlslStage::Vertex,
            &layout,
            &[],
            &[("a.vert", "#version 450\nvoid main() {}\n")],
        );
        let user: Vec<_> = p.source.lines().skip(p.lines as usize).collect();
        assert_eq!(user, ["", "void main() {}"]);
        assert_eq!(p.source.matches("#version").count(), 1);
    }
}
