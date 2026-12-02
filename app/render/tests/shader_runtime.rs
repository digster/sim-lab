//! GPU tests for the shader runtime: compile real shaders, render them
//! off-screen, read the pixels back. Needs a Metal device (any Mac).

use simlab::gpu::Gpu;
use simlab_core::params::{ParamValue, ParamValues};
use simlab_core::{ParamSpec, ShaderOptions};
use simlab_render::{
    BlitPass, COLOR_FORMAT, CompileError, Fit, FrameInputs, Image, Keys, OffscreenTarget, Pointer, ShaderAlgorithm,
    SourceText, key_code,
};

fn gpu() -> Gpu {
    Gpu::new_headless("render tests").expect("a Metal device")
}

fn src(name: &str, text: &str) -> SourceText {
    SourceText {
        name: name.into(),
        text: text.into(),
    }
}

fn compile(gpu: &Gpu, files: &[SourceText], params: &[ParamSpec]) -> Result<ShaderAlgorithm, CompileError> {
    ShaderAlgorithm::compile(&gpu.device, COLOR_FORMAT, files, params, &ShaderOptions::default())
}

/// Renders one frame at `size` and reads it back.
fn render(gpu: &Gpu, alg: &mut ShaderAlgorithm, size: (u32, u32), values: &ParamValues) -> Image {
    render_with_keys(gpu, alg, size, values, Keys::default())
}

fn render_with_keys(gpu: &Gpu, alg: &mut ShaderAlgorithm, size: (u32, u32), values: &ParamValues, keys: Keys) -> Image {
    let target = OffscreenTarget::new(&gpu.device, size, COLOR_FORMAT);
    alg.set_params(&gpu.queue, values);
    alg.update(
        &gpu.queue,
        &FrameInputs {
            width: size.0,
            height: size.1,
            pixel_ratio: 1.0,
            time: 1.0,
            delta: 1.0 / 60.0,
            frame: 60,
            pointer: Pointer::default(),
            keys,
        },
    );
    let mut encoder = gpu.device.create_command_encoder(&Default::default());
    alg.encode(&gpu.device, &mut encoder, &target.view, size);
    gpu.queue.submit([encoder.finish()]);
    target.read(&gpu.device, &gpu.queue).expect("readback")
}

fn close(px: [u8; 4], rgb: [u8; 3]) -> bool {
    (0..3).all(|i| px[i].abs_diff(rgb[i]) <= 2)
}

#[test]
fn wgsl_fullscreen_reads_params() {
    let gpu = gpu();
    let params = vec![
        ParamSpec::Color {
            name: "tint".into(),
            label: None,
            default: "#ff8000".into(),
        },
        ParamSpec::Float {
            name: "gain".into(),
            label: None,
            min: 0.0,
            max: 1.0,
            default: 1.0,
            step: None,
        },
    ];
    let shader = "@fragment\nfn fs_main() -> @location(0) vec4<f32> {\n    return vec4<f32>(params.tint * params.gain, 1.0);\n}\n";
    let mut alg = compile(&gpu, &[src("tint.wgsl", shader)], &params).expect("compiles");
    assert!(!alg.uses_mesh());

    let img = render(&gpu, &mut alg, (8, 4), &ParamValues::new());
    assert!(close(img.pixel(3, 2).unwrap(), [255, 128, 0]), "{:?}", img.pixel(3, 2));

    let mut values = ParamValues::new();
    values.insert("gain".into(), ParamValue::Number(0.5));
    let img = render(&gpu, &mut alg, (8, 4), &values);
    assert!(close(img.pixel(3, 2).unwrap(), [128, 64, 0]), "{:?}", img.pixel(3, 2));
}

#[test]
fn glsl_fullscreen_uses_shadertoy_conventions() {
    let gpu = gpu();
    // Red grows to the right, green grows upwards (bottom-left origin).
    let shader = "#version 450\nvoid main() {\n    vec2 uv = fragCoord / iResolution.xy;\n    fragColor = vec4(uv, iTime / 2.0, 1.0);\n}\n";
    let mut alg = compile(&gpu, &[src("uv.frag", shader)], &[]).expect("compiles");
    let img = render(&gpu, &mut alg, (64, 32), &ParamValues::new());

    let bottom_left = img.pixel(0, 31).unwrap();
    let top_right = img.pixel(63, 0).unwrap();
    assert!(bottom_left[0] < 8 && bottom_left[1] < 8, "{bottom_left:?}");
    assert!(top_right[0] > 245 && top_right[1] > 245, "{top_right:?}");
    assert!(
        close([0, 0, top_right[2], 0], [0, 0, 128]),
        "iTime = 1 gives blue 0.5: {top_right:?}"
    );
}

#[test]
fn glsl_errors_point_into_the_users_file() {
    let gpu = gpu();
    let shader = "void main() {\n    vec3 c = vec3(1.0);\n    fragColor = vec4(c, undefinedThing);\n}\n";
    let err = compile(&gpu, &[src("broken.frag", shader)], &[]).err().expect("fails");
    assert_eq!(err.file.as_deref(), Some("broken.frag"));
    assert_eq!(err.line, Some(3), "{err}");
    assert!(err.to_string().starts_with("broken.frag:3:"), "{err}");
}

#[test]
fn wgsl_errors_point_into_the_users_file() {
    let gpu = gpu();
    let shader = "@fragment\nfn fs_main() -> @location(0) vec4<f32> {\n    let x: f32 = 1.0;\n    return vec4<f32>(x, y, 0.0, 1.0);\n}\n";
    let err = compile(&gpu, &[src("broken.wgsl", shader)], &[]).err().expect("fails");
    assert_eq!(err.line, Some(4), "{err}");
    assert!(err.message.contains('y'), "{err}");
}

#[test]
fn glsl_libraries_come_before_every_stage() {
    let gpu = gpu();
    // A shared library (no final newline) used by the fragment stage.
    let library = "vec3 orange() { return vec3(1.0, 0.5, 0.0); }";
    let shader = "void main() {\n    fragColor = vec4(orange(), 1.0);\n}\n";
    let mut alg = compile(
        &gpu,
        &[src("../shared/colors.glsl", library), src("main.frag", shader)],
        &[],
    )
    .expect("compiles");
    let img = render(&gpu, &mut alg, (4, 4), &ParamValues::new());
    assert!(close(img.pixel(1, 1).unwrap(), [255, 128, 0]), "{:?}", img.pixel(1, 1));

    // An error in the library is reported in the library, at its own line.
    let broken = "float ok() { return 1.0; }\nfloat bad() { return missingName; }\n";
    let err = compile(
        &gpu,
        &[src("../shared/colors.glsl", broken), src("main.frag", shader)],
        &[],
    )
    .err()
    .expect("fails");
    assert_eq!(err.file.as_deref(), Some("../shared/colors.glsl"), "{err}");
    assert_eq!(err.line, Some(2), "{err}");
    // And one in the stage's own file at its line, past the library's.
    let err = compile(
        &gpu,
        &[
            src("../shared/colors.glsl", library),
            src("main.frag", "void main() {\n    fragColor = nope;\n}\n"),
        ],
        &[],
    )
    .err()
    .expect("fails");
    assert_eq!((err.file.as_deref(), err.line), (Some("main.frag"), Some(2)), "{err}");
}

#[test]
fn wgsl_files_join_into_one_module() {
    let gpu = gpu();
    let library = "fn teal() -> vec3<f32> {\n    return vec3<f32>(0.0, 0.5, 0.5);\n}\n";
    let main = "@fragment\nfn fs_main() -> @location(0) vec4<f32> {\n    return vec4<f32>(teal(), 1.0);\n}\n";
    let mut alg = compile(&gpu, &[src("../shared/lib.wgsl", library), src("main.wgsl", main)], &[]).expect("compiles");
    let img = render(&gpu, &mut alg, (4, 4), &ParamValues::new());
    assert!(close(img.pixel(2, 2).unwrap(), [0, 128, 128]), "{:?}", img.pixel(2, 2));

    let broken = "@fragment\nfn fs_main() -> @location(0) vec4<f32> {\n    return vec4<f32>(teal(), oops);\n}\n";
    let err = compile(
        &gpu,
        &[src("../shared/lib.wgsl", library), src("main.wgsl", broken)],
        &[],
    )
    .err()
    .expect("fails");
    assert_eq!((err.file.as_deref(), err.line), (Some("main.wgsl"), Some(3)), "{err}");
}

#[test]
fn plane_view_pans_and_zooms_around_the_pointer() {
    let gpu = gpu();
    // White where the plane point's x is positive: the boundary is x = 0.
    let glsl =
        "void main() {\n    float x = planePoint(fragCoord).x;\n    fragColor = vec4(vec3(step(0.0, x)), 1.0);\n}\n";
    let wgsl = "@fragment\nfn fs_main(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {\n    return vec4<f32>(vec3<f32>(step(0.0, plane_point(p.xy).x)), 1.0);\n}\n";
    let options = ShaderOptions {
        plane: Some(simlab_core::PlaneOptions {
            center: [0.0, 0.0],
            height: 2.0,
        }),
        ..ShaderOptions::default()
    };
    for file in [src("half.frag", glsl), src("half.wgsl", wgsl)] {
        let mut alg = ShaderAlgorithm::compile(&gpu.device, COLOR_FORMAT, &[file], &[], &options).expect("compiles");
        let size = (64, 32);
        let white = |img: &Image, x: u32| img.pixel(x, 16).unwrap()[0] > 128;
        let img = render(&gpu, &mut alg, size, &ParamValues::new());
        assert!(!white(&img, 30) && white(&img, 34), "the boundary starts at the centre");

        // Drag right by 16 pixels: the plane moves with the pointer.
        alg.drag(16.0, 0.0, 2.0, size);
        let img = render(&gpu, &mut alg, size, &ParamValues::new());
        assert!(!white(&img, 46) && white(&img, 50), "the boundary followed the drag");

        // Zoom in around the boundary itself: it stays where it is.
        alg.wheel(-400.0, 48.0, 16.0, size);
        let img = render(&gpu, &mut alg, size, &ParamValues::new());
        assert!(
            !white(&img, 46) && white(&img, 50),
            "zooming kept the point under the pointer"
        );
        assert!(alg.plane.as_ref().unwrap().height < 1.0);
    }

    // Without [shader] plane, dragging orbits as before.
    let mut orbit = compile(&gpu, &[src("o.frag", glsl)], &[]).expect("compiles");
    let yaw = orbit.camera.yaw;
    orbit.drag(20.0, 0.0, 2.0, (64, 32));
    assert!(orbit.plane.is_none() && orbit.camera.yaw != yaw);
}

#[test]
fn wgsl_without_fs_main_is_explained() {
    let gpu = gpu();
    let err = compile(&gpu, &[src("a.wgsl", "fn helper() -> f32 { return 1.0; }\n")], &[])
        .err()
        .expect("fails");
    assert!(err.message.contains("fs_main"), "{err}");
}

#[test]
fn pipeline_errors_are_reported_not_panicked() {
    let gpu = gpu();
    // The runtime's full-screen vertex stage only outputs location 0.
    let shader = "layout(location = 3) in vec3 notProvided;\nvoid main() { fragColor = vec4(notProvided, 1.0); }\n";
    let err = compile(&gpu, &[src("bad.frag", shader)], &[]).err().expect("fails");
    assert!(err.file.is_none());
    assert!(!err.message.is_empty());
}

#[test]
fn glsl_mesh_mode_draws_the_grid_through_the_camera() {
    let gpu = gpu();
    let vert = "layout(location = 0) out vec2 vUv;\nvoid main() {\n    vUv = uv;\n    gl_Position = viewProjection * vec4(position, 1.0);\n}\n";
    let frag = "layout(location = 0) in vec2 vUv;\nvoid main() { fragColor = vec4(1.0, vUv, 1.0); }\n";
    let mut alg = compile(&gpu, &[src("plane.vert", vert), src("plane.frag", frag)], &[]).expect("compiles");
    assert!(alg.uses_mesh());

    let img = render(&gpu, &mut alg, (64, 48), &ParamValues::new());
    // The camera looks down at the plane's centre from 25 degrees up: the
    // centre is on the plane (red), the top rows are sky (cleared black).
    let centre = img.pixel(32, 24).unwrap();
    assert_eq!(centre[0], 255, "plane at the centre: {centre:?}");
    assert!(
        close(img.pixel(32, 0).unwrap(), [0, 0, 0]),
        "sky at the top: {:?}",
        img.pixel(32, 0)
    );
}

#[test]
fn mesh_mode_background_fills_what_the_mesh_does_not_cover() {
    let gpu = gpu();
    let vert = "void main() { gl_Position = viewProjection * vec4(position, 1.0); }\n";
    let frag = "void main() { fragColor = vec4(1.0, 0.0, 0.0, 1.0); }\n";
    let sky = "void main() { fragColor = vec4(0.0, 0.0, 1.0, 1.0); }\n";
    let options = ShaderOptions {
        background: Some("sky.frag".into()),
        ..Default::default()
    };
    let mut alg = ShaderAlgorithm::compile(
        &gpu.device,
        COLOR_FORMAT,
        &[src("plane.vert", vert), src("plane.frag", frag), src("sky.frag", sky)],
        &[],
        &options,
    )
    .expect("compiles");
    let img = render(&gpu, &mut alg, (64, 48), &ParamValues::new());
    assert!(
        close(img.pixel(32, 0).unwrap(), [0, 0, 255]),
        "sky behind: {:?}",
        img.pixel(32, 0)
    );
    assert!(
        close(img.pixel(32, 30).unwrap(), [255, 0, 0]),
        "mesh in front: {:?}",
        img.pixel(32, 30)
    );
}

#[test]
fn blit_stretches_and_letterboxes() {
    let gpu = gpu();
    let blit = BlitPass::new(&gpu.device, COLOR_FORMAT);
    let image = Image {
        width: 2,
        height: 1,
        rgba: vec![255, 0, 0, 255, 0, 0, 255, 255],
    };
    let source = blit.upload(&gpu.device, &gpu.queue, &image);

    let draw = |fit| {
        let target = OffscreenTarget::new(&gpu.device, (8, 8), COLOR_FORMAT);
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        blit.encode(&gpu.queue, &mut encoder, &target.view, (8, 8), &source, fit);
        gpu.queue.submit([encoder.finish()]);
        target.read(&gpu.device, &gpu.queue).unwrap()
    };

    let stretched = draw(Fit::Stretch);
    assert!(close(stretched.pixel(0, 0).unwrap(), [255, 0, 0]));
    assert!(close(stretched.pixel(7, 7).unwrap(), [0, 0, 255]));

    // A 2:1 image in a square: bands of black above and below.
    let contained = draw(Fit::Contain);
    assert!(close(contained.pixel(4, 0).unwrap(), [0, 0, 0]));
    assert!(close(contained.pixel(0, 4).unwrap(), [255, 0, 0]));
}

#[test]
fn shaders_read_held_keys() {
    let gpu = gpu();
    let glsl = "void main() {\n    if (keyDown(KEY_SPACE)) fragColor = vec4(1.0, 0.0, 0.0, 1.0);\n    else if (keyDown(65)) fragColor = vec4(0.0, 0.0, 1.0, 1.0);\n    else fragColor = vec4(0.0, 1.0, 0.0, 1.0);\n}\n";
    let wgsl = "@fragment\nfn fs_main() -> @location(0) vec4<f32> {\n    if (key_down(KEY_SPACE)) { return vec4<f32>(1.0, 0.0, 0.0, 1.0); }\n    if (key_down(65u)) { return vec4<f32>(0.0, 0.0, 1.0, 1.0); }\n    return vec4<f32>(0.0, 1.0, 0.0, 1.0);\n}\n";
    for (name, text) in [("keys.frag", glsl), ("keys.wgsl", wgsl)] {
        let mut alg = compile(&gpu, &[src(name, text)], &[]).unwrap_or_else(|e| panic!("{name}: {e}"));
        let mut shown = |keys: Keys| {
            let image = render_with_keys(&gpu, &mut alg, (8, 8), &ParamValues::new(), keys);
            image.pixel(4, 4).unwrap()
        };
        let mut keys = Keys::default();
        assert!(close(shown(keys), [0, 255, 0]), "{name}: no keys");
        keys.set(key_code("KeyA").unwrap(), true);
        assert!(close(shown(keys), [0, 0, 255]), "{name}: A held");
        keys.set(key_code("Space").unwrap(), true);
        assert!(close(shown(keys), [255, 0, 0]), "{name}: space and A held");
    }
}
