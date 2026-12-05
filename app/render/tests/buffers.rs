//! GPU tests for `[[shader.buffers]]`: state that persists between frames,
//! the orientation rules that make sampling read back what a pass wrote,
//! pointer input in buffer texels, and when buffers step and start over.

use simlab::gpu::Gpu;
use simlab_core::params::{ParamValue, ParamValues};
use simlab_core::{BufferFilter, BufferFormat, BufferOptions, BufferWrap, ParamSpec, ShaderOptions, Steps};
use simlab_render::{
    COLOR_FORMAT, CompileError, FrameInputs, Image, OffscreenTarget, Pointer, ShaderAlgorithm, SourceText,
};

fn gpu() -> Gpu {
    Gpu::new_headless("buffer tests").expect("a GPU device")
}

fn src(name: &str, text: &str) -> SourceText {
    SourceText {
        name: name.into(),
        text: text.into(),
    }
}

fn buffer(name: &str, file: Option<&str>) -> BufferOptions {
    BufferOptions {
        name: name.into(),
        file: file.map(Into::into),
        entry: None,
        format: BufferFormat::Rgba32float,
        filter: BufferFilter::Nearest,
        wrap: BufferWrap::Clamp,
        scale: None,
        width: None,
        height: None,
        repeat: 1,
    }
}

fn options(buffers: Vec<BufferOptions>, steps: u32) -> ShaderOptions {
    ShaderOptions {
        buffers,
        steps: Some(Steps::Count(steps)),
        ..ShaderOptions::default()
    }
}

fn compile(
    gpu: &Gpu,
    files: &[SourceText],
    params: &[ParamSpec],
    options: &ShaderOptions,
) -> Result<ShaderAlgorithm, CompileError> {
    let mut alg = ShaderAlgorithm::compile(&gpu.device, COLOR_FORMAT, files, params, options)?;
    alg.set_params(&gpu.queue, &ParamValues::new());
    Ok(alg)
}

/// Draws frame number `frame` at `size` (pointer optional) and reads it back.
fn frame(gpu: &Gpu, alg: &mut ShaderAlgorithm, size: (u32, u32), frame: u64, pointer: Option<(f32, f32)>) -> Image {
    let target = OffscreenTarget::new(&gpu.device, size, COLOR_FORMAT);
    let pointer = pointer.map_or_else(Pointer::default, |(x, y)| Pointer {
        x,
        y,
        pressed: true,
        inside: true,
    });
    alg.update(
        &gpu.queue,
        &FrameInputs {
            width: size.0,
            height: size.1,
            pixel_ratio: 1.0,
            time: frame as f32 / 60.0,
            delta: 1.0 / 60.0,
            frame,
            pointer,
            keys: Default::default(),
        },
    );
    let mut encoder = gpu.device.create_command_encoder(&Default::default());
    alg.encode(&gpu.device, &mut encoder, &target.view, size);
    gpu.queue.submit([encoder.finish()]);
    target.read(&gpu.device, &gpu.queue).expect("readback")
}

/// Channel `c` of pixel (x, y), top-left origin, as 0..1.
fn channel(img: &Image, x: u32, y: u32, c: usize) -> f32 {
    f32::from(img.pixel(x, y).unwrap()[c]) / 255.0
}

/// A counter: every step adds one to every texel. The image shows the
/// count / 20 in red and iStep / 20 in green. It samples by uv, so it reads
/// the buffer at any target size (a snapshot or a recording draws at its
/// own size); texelFetch at the image's fragCoord would read outside it.
const COUNT: &str = "void main() {\n    fragColor = texelFetch(count, ivec2(fragCoord), 0) + vec4(1.0);\n}\n";
const SHOW_COUNT: &str = "void main() {\n    float n = texture(count, fragCoord / iResolution.xy).r;\n    fragColor = vec4(n / 20.0, float(iStep) / 20.0, 0.0, 1.0);\n}\n";

fn counter(gpu: &Gpu, steps: u32) -> ShaderAlgorithm {
    compile(
        gpu,
        &[src("count.frag", COUNT), src("image.frag", SHOW_COUNT)],
        &[],
        &options(vec![buffer("count", Some("count.frag"))], steps),
    )
    .expect("compiles")
}

fn count_of(img: &Image) -> f32 {
    (channel(img, 4, 4, 0) * 20.0).round()
}

#[test]
fn state_persists_and_steps_while_time_moves() {
    let gpu = gpu();
    let mut alg = counter(&gpu, 3);
    let size = (16, 8);
    let img = frame(&gpu, &mut alg, size, 1, None);
    assert_eq!(count_of(&img), 3.0, "three steps on the first frame");
    assert_eq!(
        (channel(&img, 4, 4, 1) * 20.0).round(),
        3.0,
        "the image's iStep counts them"
    );
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 2, None)), 6.0);

    // The same moment again (a snapshot, a recording frame): no steps, and
    // another size does not reallocate or clear anything.
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 2, None)), 6.0);
    assert_eq!(count_of(&frame(&gpu, &mut alg, (32, 16), 2, None)), 6.0);

    // Time moving at a new size: pane-sized buffers start over at that size.
    assert_eq!(count_of(&frame(&gpu, &mut alg, (32, 16), 3, None)), 3.0);

    // Restart clears them; then one batch of steps runs.
    alg.restart();
    assert_eq!(count_of(&frame(&gpu, &mut alg, (32, 16), 4, None)), 3.0);
    assert_eq!(alg.steps_done(), 3);
}

#[test]
fn glsl_reads_back_what_a_pass_wrote_with_a_bottom_left_origin() {
    let gpu = gpu();
    // The buffer writes its own uv and fragCoord-based uv; the image samples
    // it at its own uv: the result must be the image's uv, red to the right
    // and green upwards, exactly as without a buffer.
    for (name, write) in [
        (
            "uv varying",
            "layout(location = 0) in vec2 uv;\nvoid main() { fragColor = vec4(uv, 0.0, 1.0); }\n",
        ),
        (
            "fragCoord",
            "void main() { fragColor = vec4(fragCoord / iResolution.xy, 0.0, 1.0); }\n",
        ),
    ] {
        for scale in [1.0, 0.5] {
            let mut state = buffer("state", Some("state.frag"));
            state.format = BufferFormat::Rgba16float;
            state.filter = BufferFilter::Linear;
            state.scale = Some(scale);
            let show = "void main() { fragColor = texture(state, fragCoord / iResolution.xy); }\n";
            let mut alg = compile(
                &gpu,
                &[src("state.frag", write), src("image.frag", show)],
                &[],
                &options(vec![state], 1),
            )
            .expect("compiles");
            let img = frame(&gpu, &mut alg, (64, 32), 1, None);
            let (bottom_left, top_right) = (img.pixel(1, 30).unwrap(), img.pixel(62, 1).unwrap());
            assert!(
                bottom_left[0] < 16 && bottom_left[1] < 24,
                "{name} at {scale}: {bottom_left:?}"
            );
            assert!(
                top_right[0] > 235 && top_right[1] > 225,
                "{name} at {scale}: {top_right:?}"
            );
        }
    }
}

#[test]
fn wgsl_reads_back_what_a_pass_wrote_with_a_top_left_origin() {
    let gpu = gpu();
    let shader = "\
@fragment
fn fs_state(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    return vec4<f32>(p.xy / frame.resolution.xy, 0.0, 1.0);
}
@fragment
fn fs_main(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    return textureSample(state, state_sampler, p.xy / frame.resolution.xy);
}
";
    let mut state = buffer("state", None);
    state.format = BufferFormat::Rgba16float;
    state.filter = BufferFilter::Linear;
    let mut alg = compile(&gpu, &[src("s.wgsl", shader)], &[], &options(vec![state], 1)).expect("compiles");
    let img = frame(&gpu, &mut alg, (64, 32), 1, None);
    let (top_left, bottom_right) = (img.pixel(0, 0).unwrap(), img.pixel(63, 31).unwrap());
    assert!(top_left[0] < 8 && top_left[1] < 16, "{top_left:?}");
    assert!(bottom_right[0] > 245 && bottom_right[1] > 235, "{bottom_right:?}");
}

#[test]
fn buffers_see_the_pointer_in_their_own_texels() {
    let gpu = gpu();
    // Paint a disc under the pointer, keep what was painted.
    let paint = "void main() {\n    vec4 old = texture(ink, fragCoord / iResolution.xy);\n    float d = distance(fragCoord, iMouse.xy);\n    fragColor = max(old, vec4(d < 3.0 && iMouse.z > 0.5 ? 1.0 : 0.0));\n}\n";
    let show = "void main() { fragColor = vec4(texture(ink, fragCoord / iResolution.xy).rrr, 1.0); }\n";
    for scale in [1.0, 0.5] {
        let mut ink = buffer("ink", Some("ink.frag"));
        ink.format = BufferFormat::Rgba8;
        ink.scale = Some(scale);
        let mut alg = compile(
            &gpu,
            &[src("ink.frag", paint), src("image.frag", show)],
            &[],
            &options(vec![ink], 1),
        )
        .expect("compiles");
        // The pointer in pane pixels, top-left origin, as the app sends it.
        frame(&gpu, &mut alg, (64, 32), 1, Some((12.0, 8.0)));
        let img = frame(&gpu, &mut alg, (64, 32), 2, None);
        assert!(
            channel(&img, 12, 8, 0) > 0.5,
            "painted under the pointer at scale {scale}"
        );
        assert!(
            channel(&img, 50, 8, 0) < 0.1 && channel(&img, 12, 24, 0) < 0.1,
            "nowhere else at {scale}"
        );
    }
}

#[test]
fn passes_read_the_latest_contents_in_manifest_order() {
    let gpu = gpu();
    let add = "void main() { fragColor = texelFetch(a, ivec2(fragCoord), 0) + vec4(1.0); }\n";
    let copy = "void main() { fragColor = texelFetch(a, ivec2(fragCoord), 0); }\n";
    let show = "void main() { fragColor = vec4(texelFetch(a, ivec2(fragCoord), 0).r / 20.0, texelFetch(b, ivec2(fragCoord), 0).r / 20.0, 0.0, 1.0); }\n";
    let files = [src("a.frag", add), src("b.frag", copy), src("image.frag", show)];
    let values = |img: &Image| {
        (
            (channel(img, 2, 2, 0) * 20.0).round(),
            (channel(img, 2, 2, 1) * 20.0).round(),
        )
    };

    // b after a: b copies this step's a.
    let mut alg = compile(
        &gpu,
        &files,
        &[],
        &options(vec![buffer("a", Some("a.frag")), buffer("b", Some("b.frag"))], 2),
    )
    .unwrap();
    assert_eq!(values(&frame(&gpu, &mut alg, (8, 8), 1, None)), (2.0, 2.0));
    // b before a: b copies the previous step's a.
    let mut alg = compile(
        &gpu,
        &files,
        &[],
        &options(vec![buffer("b", Some("b.frag")), buffer("a", Some("a.frag"))], 2),
    )
    .unwrap();
    assert_eq!(values(&frame(&gpu, &mut alg, (8, 8), 1, None)), (2.0, 1.0));

    // repeat runs a pass several times per step, each reading the last.
    let mut repeated = buffer("a", Some("a.frag"));
    repeated.repeat = 4;
    let mut alg = compile(
        &gpu,
        &[
            src("a.frag", add),
            src(
                "image.frag",
                "void main() { fragColor = vec4(texelFetch(a, ivec2(fragCoord), 0).r / 20.0); }\n",
            ),
        ],
        &[],
        &options(vec![repeated], 2),
    )
    .unwrap();
    assert_eq!(
        (channel(&frame(&gpu, &mut alg, (8, 8), 1, None), 2, 2, 0) * 20.0).round(),
        8.0
    );
}

#[test]
fn steps_follow_a_parameter_and_changes_can_start_over() {
    let gpu = gpu();
    let params = vec![
        ParamSpec::Int {
            name: "speed".into(),
            label: None,
            min: 0,
            max: 8,
            default: 2,
        },
        ParamSpec::Float {
            name: "gain".into(),
            label: None,
            min: 0.0,
            max: 1.0,
            default: 0.5,
            step: None,
        },
    ];
    let mut opts = options(vec![buffer("count", Some("count.frag"))], 1);
    opts.steps = Some(Steps::Param("speed".into()));
    opts.reset_on = vec!["params".into(), "camera".into()];
    let mut alg = compile(
        &gpu,
        &[src("count.frag", COUNT), src("image.frag", SHOW_COUNT)],
        &params,
        &opts,
    )
    .unwrap();
    let size = (8, 8);
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 1, None)), 2.0, "speed's default");

    let mut values = ParamValues::new();
    values.insert("speed".into(), ParamValue::Number(5.0));
    alg.set_params(&gpu.queue, &values);
    assert_eq!(
        count_of(&frame(&gpu, &mut alg, size, 2, None)),
        7.0,
        "a speed change goes on"
    );

    values.insert("gain".into(), ParamValue::Number(0.9));
    alg.set_params(&gpu.queue, &values);
    assert_eq!(
        count_of(&frame(&gpu, &mut alg, size, 3, None)),
        5.0,
        "another change starts over"
    );

    // Paused (the same frame) and the camera moves: start over with one step,
    // so the image is never empty.
    alg.drag(10.0, 0.0, 1.0, size);
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 3, None)), 1.0);

    // Speed 0: the simulation stands still while the image still draws.
    values.insert("speed".into(), ParamValue::Number(0.0));
    alg.set_params(&gpu.queue, &values);
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 4, None)), 1.0);
}

#[test]
fn only_the_named_parameters_start_over() {
    let gpu = gpu();
    let float = |name: &str| ParamSpec::Float {
        name: name.into(),
        label: None,
        min: 0.0,
        max: 4.0,
        default: 1.0,
        step: None,
    };
    let mut opts = options(vec![buffer("count", Some("count.frag"))], 2);
    opts.reset_on = vec!["light".into()];
    let mut alg = compile(
        &gpu,
        &[src("count.frag", COUNT), src("image.frag", SHOW_COUNT)],
        &[float("light"), float("exposure")],
        &opts,
    )
    .unwrap();
    let size = (8, 8);
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 1, None)), 2.0);
    let mut values = ParamValues::new();
    values.insert("exposure".into(), ParamValue::Number(2.0));
    alg.set_params(&gpu.queue, &values);
    assert_eq!(
        count_of(&frame(&gpu, &mut alg, size, 2, None)),
        4.0,
        "exposure only changes the display"
    );
    values.insert("light".into(), ParamValue::Number(3.0));
    alg.set_params(&gpu.queue, &values);
    assert_eq!(
        count_of(&frame(&gpu, &mut alg, size, 3, None)),
        2.0,
        "light starts over"
    );
    // The camera is not listed: moving it carries on.
    alg.drag(5.0, 0.0, 1.0, size);
    assert_eq!(count_of(&frame(&gpu, &mut alg, size, 4, None)), 4.0);
}

#[test]
fn buffer_errors_name_their_file_or_entry_point() {
    let gpu = gpu();
    let broken = "void main() {\n    fragColor = vec4(oops);\n}\n";
    let err = compile(
        &gpu,
        &[src("count.frag", broken), src("image.frag", SHOW_COUNT)],
        &[],
        &options(vec![buffer("count", Some("count.frag"))], 1),
    )
    .err()
    .expect("fails");
    assert_eq!((err.file.as_deref(), err.line), (Some("count.frag"), Some(2)), "{err}");

    let wgsl = "@fragment\nfn fs_main() -> @location(0) vec4<f32> { return vec4<f32>(1.0); }\n";
    let err = compile(
        &gpu,
        &[src("a.wgsl", wgsl)],
        &[],
        &options(vec![buffer("cells", None)], 1),
    )
    .err()
    .expect("fails");
    assert!(err.message.contains("fs_cells"), "{err}");
}

/// A mesh whose vertex stage reads a buffer (a height field, say): the
/// buffer pass writes a colour and a lift; each vertex samples both at its
/// own grid `uv`, which is the buffer's 0..1 coordinate.
fn mesh_reading_a_buffer(gpu: &Gpu, files: &[SourceText], wgsl: bool) -> ShaderAlgorithm {
    let mut state = buffer("state", (!wgsl).then_some("state.frag"));
    state.format = BufferFormat::Rgba16float;
    compile(gpu, files, &[], &options(vec![state], 1)).expect("compiles")
}

#[test]
fn a_mesh_vertex_stage_reads_buffers_in_glsl() {
    let gpu = gpu();
    // Vertex stages have no derivatives: sample with textureLod or texelFetch.
    let vert = "layout(location = 0) out vec3 vColor;\nvoid main() {\n    vec4 s = textureLod(state, uv, 0.0);\n    vColor = s.rgb;\n    gl_Position = viewProjection * vec4(position + vec3(0.0, s.a, 0.0), 1.0);\n}\n";
    let frag = "layout(location = 0) in vec3 vColor;\nvoid main() { fragColor = vec4(vColor, 1.0); }\n";
    let files = |lift: &str| {
        vec![
            src(
                "state.frag",
                &format!("void main() {{ fragColor = vec4(0.25, 0.5, 0.75, {lift}); }}\n"),
            ),
            src("ground.vert", vert),
            src("ground.frag", frag),
        ]
    };
    let mut alg = mesh_reading_a_buffer(&gpu, &files("0.0"), false);
    let centre = frame(&gpu, &mut alg, (64, 48), 1, None).pixel(32, 24).unwrap();
    assert!(
        close(centre, [64, 128, 191]),
        "the buffer's colour on the mesh: {centre:?}"
    );

    // Lifted far above the camera by the buffer: the centre shows nothing.
    let mut lifted = mesh_reading_a_buffer(&gpu, &files("1000.0"), false);
    let centre = frame(&gpu, &mut lifted, (64, 48), 1, None).pixel(32, 24).unwrap();
    assert!(close(centre, [0, 0, 0]), "displaced out of view: {centre:?}");
}

#[test]
fn a_mesh_vertex_stage_reads_buffers_in_wgsl() {
    let gpu = gpu();
    let shader = "\
struct Out { @builtin(position) position: vec4<f32>, @location(0) color: vec3<f32> }
@fragment
fn fs_state() -> @location(0) vec4<f32> { return vec4<f32>(0.25, 0.5, 0.75, 0.0); }
@vertex
fn vs_main(v: VertexInput) -> Out {
    let s = textureSampleLevel(state, state_sampler, v.uv, 0.0);
    var out: Out;
    out.position = frame.view_projection * vec4<f32>(v.position + vec3<f32>(0.0, s.a, 0.0), 1.0);
    out.color = s.rgb;
    return out;
}
@fragment
fn fs_main(in: Out) -> @location(0) vec4<f32> { return vec4<f32>(in.color, 1.0); }
";
    let mut alg = mesh_reading_a_buffer(&gpu, &[src("ground.wgsl", shader)], true);
    let centre = frame(&gpu, &mut alg, (64, 48), 1, None).pixel(32, 24).unwrap();
    assert!(
        close(centre, [64, 128, 191]),
        "the buffer's colour on the mesh: {centre:?}"
    );
}

/// Within 2 of an RGB colour (GPUs round differently).
fn close(px: [u8; 4], rgb: [u8; 3]) -> bool {
    px.iter().zip(rgb).all(|(a, b)| a.abs_diff(b) <= 2)
}
