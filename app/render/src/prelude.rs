//! Text the runtime puts in front of the user's shader code.
//!
//! The prelude declares the `frame` and `params` uniform blocks (and, for
//! GLSL, ShaderToy-style names), so an algorithm file contains only its own
//! logic. Error locations are mapped back past these lines (see
//! [`Prelude::lines`]), so messages point into the user's file.

use crate::params::ParamsLayout;

/// Which GLSL stage a prelude is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GlslStage {
    Vertex,
    Fragment,
}

/// A prelude plus a user source, joined.
#[derive(Debug, Clone)]
pub struct Prelude {
    pub source: String,
    /// Number of lines before the user's first line.
    pub lines: u32,
}

fn join(prelude: String, user: &str) -> Prelude {
    let lines = prelude.matches('\n').count() as u32;
    Prelude {
        source: format!("{prelude}{user}"),
        lines,
    }
}

/// GLSL 450 prelude. The user's own `#version` line (if any) is blanked
/// rather than removed, so line numbers stay put.
pub fn glsl(stage: GlslStage, params: &ParamsLayout, user: &str) -> Prelude {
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
         };\n",
    );
    text.push_str("layout(set = 0, binding = 1, std140) uniform SimLabParams {\n");
    text.push_str(&params.glsl_fields());
    text.push_str("};\n");
    // ShaderToy-style names. fragCoord and iMouse use a bottom-left origin,
    // like ShaderToy; gl_FragCoord itself is top-left (WebGPU convention).
    text.push_str(
        "#define iResolution _simlab_resolution.xyz\n\
         #define iTime _simlab_time.x\n\
         #define iTimeDelta _simlab_time.y\n\
         #define iFrame int(_simlab_time.z)\n\
         #define iMouse vec4(_simlab_mouse.x, _simlab_resolution.y - _simlab_mouse.y, _simlab_mouse.zw)\n\
         #define cameraPosition _simlab_camera.xyz\n\
         bool keyDown(int code) { return code >= 0 && code < 128 && (_simlab_keys[code >> 5] & (1u << uint(code & 31))) != 0u; }\n\
         const int KEY_SPACE = 32; const int KEY_ENTER = 13; const int KEY_SHIFT = 16;\n\
         const int KEY_LEFT = 37; const int KEY_UP = 38; const int KEY_RIGHT = 39; const int KEY_DOWN = 40;\n",
    );
    match stage {
        GlslStage::Fragment => text.push_str(
            "#define fragCoord vec2(gl_FragCoord.x, _simlab_resolution.y - gl_FragCoord.y)\n\
             layout(location = 0) out vec4 fragColor;\n",
        ),
        GlslStage::Vertex => text.push_str(
            "layout(location = 0) in vec3 position;\n\
             layout(location = 1) in vec2 uv;\n",
        ),
    }
    join(text, &blank_version_line(user))
}

/// WGSL prelude: the `frame` and `params` uniforms, and `VertexInput` for
/// vertex shaders in mesh mode.
pub fn wgsl(params: &ParamsLayout, user: &str) -> Prelude {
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
         }\n\
         @group(0) @binding(0) var<uniform> frame: SimLabFrame;\n\
         fn key_down(code: u32) -> bool { return code < 128u && (frame.keys[code >> 5u] & (1u << (code & 31u))) != 0u; }\n\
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
    join(text, user)
}

/// The runtime's own vertex stage for full-screen fragment shaders: one
/// triangle covering the target, passing `uv` (0..1, bottom-left origin).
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
        let p = glsl(GlslStage::Fragment, &layout, "void main() {}\n");
        let user_line = p.source.lines().nth(p.lines as usize).unwrap();
        assert_eq!(user_line, "void main() {}");

        let p = wgsl(&layout, "fn f() {}\n");
        assert_eq!(p.source.lines().nth(p.lines as usize).unwrap(), "fn f() {}");
    }

    #[test]
    fn user_version_line_is_blanked_not_removed() {
        let layout = ParamsLayout::new(&[]);
        let p = glsl(GlslStage::Vertex, &layout, "#version 450\nvoid main() {}\n");
        let user: Vec<_> = p.source.lines().skip(p.lines as usize).collect();
        assert_eq!(user, ["", "void main() {}"]);
        assert_eq!(p.source.matches("#version").count(), 1);
    }
}
