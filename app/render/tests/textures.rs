//! GPU tests for `[[shader.textures]]`: pictures sampled by name, upright
//! in both languages, alongside buffers, with blurred mip levels.

use simlab::gpu::Gpu;
use simlab_core::params::ParamValues;
use simlab_core::{BufferFilter, BufferFormat, BufferOptions, BufferWrap, ShaderOptions, Steps, TextureOptions};
use simlab_render::textures::load_images;
use simlab_render::{COLOR_FORMAT, FrameInputs, Image, OffscreenTarget, ShaderAlgorithm, SourceText};

const RED: [u8; 4] = [255, 0, 0, 255];
const GREEN: [u8; 4] = [0, 255, 0, 255];
const BLUE: [u8; 4] = [0, 0, 255, 255];
const WHITE: [u8; 4] = [255, 255, 255, 255];

fn gpu() -> Gpu {
    Gpu::new_headless("texture tests").expect("a GPU device")
}

fn src(name: &str, text: &str) -> SourceText {
    SourceText {
        name: name.into(),
        text: text.into(),
    }
}

fn texture(name: &str, filter: BufferFilter) -> TextureOptions {
    TextureOptions {
        name: name.into(),
        file: format!("{name}.png"),
        filter,
        wrap: BufferWrap::Clamp,
    }
}

/// A 2×2 picture, rows top to bottom: red, green / blue, white.
fn quadrants() -> Image {
    Image {
        width: 2,
        height: 2,
        rgba: [RED, GREEN, BLUE, WHITE].concat(),
    }
}

/// A 1-texel black and white checkerboard.
fn checkerboard(side: u32) -> Image {
    let rgba = (0..side * side)
        .flat_map(|i| {
            if (i % side + i / side).is_multiple_of(2) {
                [0, 0, 0, 255]
            } else {
                WHITE
            }
        })
        .collect();
    Image {
        width: side,
        height: side,
        rgba,
    }
}

fn compile(gpu: &Gpu, files: &[SourceText], options: &ShaderOptions) -> ShaderAlgorithm {
    let mut alg = ShaderAlgorithm::compile(&gpu.device, COLOR_FORMAT, files, &[], options).expect("compiles");
    alg.set_params(&gpu.queue, &ParamValues::new());
    alg
}

fn draw(gpu: &Gpu, alg: &mut ShaderAlgorithm, size: (u32, u32)) -> Image {
    let target = OffscreenTarget::new(&gpu.device, size, COLOR_FORMAT);
    alg.update(
        &gpu.queue,
        &FrameInputs {
            width: size.0,
            height: size.1,
            pixel_ratio: 1.0,
            time: 1.0 / 60.0,
            delta: 1.0 / 60.0,
            frame: 1,
            pointer: Default::default(),
            keys: Default::default(),
        },
    );
    let mut encoder = gpu.device.create_command_encoder(&Default::default());
    alg.encode(&gpu.device, &mut encoder, &target.view, size);
    gpu.queue.submit([encoder.finish()]);
    target.read(&gpu.device, &gpu.queue).expect("readback")
}

/// The four quadrants of a 16×16 readback (top-left origin), at their centres.
fn corners(img: &Image) -> [[u8; 4]; 4] {
    [(4, 4), (12, 4), (4, 12), (12, 12)].map(|(x, y)| img.pixel(x, y).unwrap())
}

#[test]
fn glsl_shows_a_picture_upright_with_its_bottom_left_uv() {
    let gpu = gpu();
    let options = ShaderOptions {
        textures: vec![texture("photo", BufferFilter::Nearest)],
        ..ShaderOptions::default()
    };
    let shader = "void main() {\n    fragColor = texture(photo, fragCoord / iResolution.xy);\n}\n";
    let mut alg = compile(&gpu, &[src("image.frag", shader)], &options);

    // Before the picture is uploaded it reads as transparent black.
    assert_eq!(corners(&draw(&gpu, &mut alg, (16, 16)))[0][..3], [0, 0, 0]);

    alg.set_images(&gpu.device, &gpu.queue, &[quadrants()]).unwrap();
    assert_eq!(corners(&draw(&gpu, &mut alg, (16, 16))), [RED, GREEN, BLUE, WHITE]);

    assert!(
        alg.set_images(&gpu.device, &gpu.queue, &[]).is_err(),
        "one image per texture"
    );
}

#[test]
fn wgsl_shows_a_picture_upright_with_its_top_left_position() {
    let gpu = gpu();
    let options = ShaderOptions {
        textures: vec![texture("photo", BufferFilter::Nearest)],
        ..ShaderOptions::default()
    };
    let shader = "@fragment\nfn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {\n    return textureSample(photo, photo_sampler, position.xy / frame.resolution.xy);\n}\n";
    let mut alg = compile(&gpu, &[src("image.wgsl", shader)], &options);
    alg.set_images(&gpu.device, &gpu.queue, &[quadrants()]).unwrap();
    assert_eq!(corners(&draw(&gpu, &mut alg, (16, 16))), [RED, GREEN, BLUE, WHITE]);
}

#[test]
fn pictures_follow_the_buffers_and_every_pass_sees_them() {
    // A buffer pass copies the picture; the image shows the buffer. The
    // picture's bindings come after the buffer's in group 1.
    let gpu = gpu();
    let options = ShaderOptions {
        buffers: vec![BufferOptions {
            name: "copy".into(),
            file: Some("copy.frag".into()),
            entry: None,
            format: BufferFormat::Rgba16float,
            filter: BufferFilter::Nearest,
            wrap: BufferWrap::Clamp,
            scale: None,
            width: None,
            height: None,
            repeat: 1,
        }],
        textures: vec![texture("photo", BufferFilter::Nearest)],
        steps: Some(Steps::Count(1)),
        ..ShaderOptions::default()
    };
    let copy = "void main() {\n    fragColor = texture(photo, fragCoord / iResolution.xy);\n}\n";
    let image = "void main() {\n    fragColor = texture(copy, fragCoord / iResolution.xy);\n}\n";
    let mut alg = compile(&gpu, &[src("copy.frag", copy), src("image.frag", image)], &options);
    alg.set_images(&gpu.device, &gpu.queue, &[quadrants()]).unwrap();
    assert_eq!(corners(&draw(&gpu, &mut alg, (16, 16))), [RED, GREEN, BLUE, WHITE]);
}

#[test]
fn coarser_mip_levels_blur_in_linear_light() {
    let gpu = gpu();
    let options = ShaderOptions {
        textures: vec![texture("photo", BufferFilter::Linear)],
        ..ShaderOptions::default()
    };
    // Level 6 of a 64×64 checkerboard is its single average texel.
    let shader = "void main() {\n    fragColor = textureLod(photo, fragCoord / iResolution.xy, 6.0);\n}\n";
    let mut alg = compile(&gpu, &[src("image.frag", shader)], &options);
    alg.set_images(&gpu.device, &gpu.queue, &[checkerboard(64)]).unwrap();
    let px = draw(&gpu, &mut alg, (16, 16)).pixel(8, 8).unwrap();
    // Linear 0.5 is sRGB 188; a plain average of the stored values would be 128.
    for c in &px[..3] {
        assert!((186..=190).contains(c), "{px:?}");
    }
}

#[test]
fn images_load_from_the_manifest_files() {
    let dir = tempfile::tempdir().unwrap();
    quadrants().save_png(&dir.path().join("photo.png")).unwrap();
    let images = load_images(dir.path(), &[texture("photo", BufferFilter::Linear)]).unwrap();
    assert_eq!(images, [quadrants()]);

    let error = load_images(dir.path(), &[texture("night", BufferFilter::Linear)]).unwrap_err();
    assert!(error.to_string().contains("night.png"), "{error}");
}
