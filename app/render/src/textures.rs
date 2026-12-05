//! Pictures a shader samples (`[[shader.textures]]`).
//!
//! Each is read from a PNG and uploaded with a full mip chain, so
//! `textureLod(photo, uv, 4.0)` reads a cheap blur of it: a backdrop seen
//! through frosted glass or a raindrop. Values are stored as they are in the
//! file (display-ready sRGB, like the colours shaders write); the mip levels
//! are averaged in linear light, so a blurred picture does not darken.
//!
//! Orientation follows the language's convention for buffers: GLSL samples
//! with a bottom-left origin (`fragCoord / iResolution.xy`, ShaderToy's), so
//! the rows are uploaded bottom first; WGSL keeps the texture's own top-left
//! origin. Either way `uv` (0, 0) .. (1, 1) shows the picture upright.

use std::path::Path;

use simlab_core::{BufferFilter, BufferWrap, TextureOptions};

use crate::image::{Image, ImageError};

/// The format pictures are stored in: 8-bit values exactly as in the file.
const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;

/// A picture that could not be read, named by the file the manifest gives.
#[derive(Debug, thiserror::Error)]
#[error("could not read texture {file}: {source}")]
pub struct TextureError {
    pub file: String,
    #[source]
    pub source: ImageError,
}

/// Reads the PNG of every `[[shader.textures]]` entry, in manifest order,
/// relative to the algorithm's folder `dir` (shared files as `../shared/...`).
pub fn load_images(dir: &Path, textures: &[TextureOptions]) -> Result<Vec<Image>, TextureError> {
    textures
        .iter()
        .map(|t| {
            Image::load_png(&dir.join(&t.file)).map_err(|source| TextureError {
                file: t.file.clone(),
                source,
            })
        })
        .collect()
}

/// The sampler a texture's options ask for. Linear filtering also blends
/// between mip levels (trilinear), so `textureLod` with a fractional level
/// blurs smoothly.
pub(crate) fn sampler(device: &wgpu::Device, options: &TextureOptions) -> wgpu::Sampler {
    let address = match options.wrap {
        BufferWrap::Clamp => wgpu::AddressMode::ClampToEdge,
        BufferWrap::Repeat => wgpu::AddressMode::Repeat,
    };
    let (filter, mipmap) = match options.filter {
        BufferFilter::Linear => (wgpu::FilterMode::Linear, wgpu::MipmapFilterMode::Linear),
        BufferFilter::Nearest => (wgpu::FilterMode::Nearest, wgpu::MipmapFilterMode::Nearest),
    };
    device.create_sampler(&wgpu::SamplerDescriptor {
        label: Some(&options.name),
        address_mode_u: address,
        address_mode_v: address,
        mag_filter: filter,
        min_filter: filter,
        mipmap_filter: mipmap,
        ..Default::default()
    })
}

/// A 1×1 transparent texture, bound until the real picture is uploaded
/// (a fresh texture is zero-filled), so a shader compiled without its
/// pictures still draws.
pub(crate) fn placeholder(device: &wgpu::Device, label: &str) -> wgpu::TextureView {
    create(device, label, (1, 1), 1).create_view(&Default::default())
}

/// Uploads `image` with its mip chain; `flip` stores the rows bottom first
/// (GLSL's convention, see the module docs).
pub(crate) fn upload(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    label: &str,
    image: &Image,
    flip: bool,
) -> wgpu::TextureView {
    let base = if flip { flipped(image) } else { image.clone() };
    let mut levels = vec![base];
    while let Some(next) = half(levels.last().expect("the base level")) {
        levels.push(next);
    }
    let texture = create(device, label, (image.width, image.height), levels.len() as u32);
    for (level, img) in levels.iter().enumerate() {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &texture,
                mip_level: level as u32,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            &img.rgba,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(img.width * 4),
                rows_per_image: Some(img.height),
            },
            wgpu::Extent3d {
                width: img.width,
                height: img.height,
                depth_or_array_layers: 1,
            },
        );
    }
    texture.create_view(&Default::default())
}

fn create(device: &wgpu::Device, label: &str, (width, height): (u32, u32), levels: u32) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d {
            width: width.max(1),
            height: height.max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: levels,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    })
}

/// The image upside down (rows in reverse order).
fn flipped(image: &Image) -> Image {
    let row = (image.width * 4) as usize;
    let rgba = image.rgba.chunks_exact(row).rev().flatten().copied().collect();
    Image { rgba, ..image.clone() }
}

/// The next mip level: half the size (rounded down, at least 1), each texel
/// the average of the 2×2 (or fewer, at an odd edge) texels it covers, in
/// linear light. `None` once the image is 1×1.
fn half(image: &Image) -> Option<Image> {
    if image.width == 1 && image.height == 1 {
        return None;
    }
    let (w, h) = ((image.width / 2).max(1), (image.height / 2).max(1));
    let lut = srgb_to_linear_table();
    let mut rgba = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h {
        for x in 0..w {
            let mut sum = [0.0f32; 4];
            let mut count = 0.0;
            for (sx, sy) in [
                (2 * x, 2 * y),
                (2 * x + 1, 2 * y),
                (2 * x, 2 * y + 1),
                (2 * x + 1, 2 * y + 1),
            ] {
                if let Some(p) = image.pixel(sx.min(image.width - 1), sy.min(image.height - 1)) {
                    for c in 0..3 {
                        sum[c] += lut[usize::from(p[c])];
                    }
                    sum[3] += f32::from(p[3]) / 255.0;
                    count += 1.0;
                }
            }
            for (c, s) in sum.iter().enumerate() {
                let v = s / count;
                let encoded = if c < 3 { linear_to_srgb(v) } else { v };
                rgba.push((encoded * 255.0).round().clamp(0.0, 255.0) as u8);
            }
        }
    }
    Some(Image {
        width: w,
        height: h,
        rgba,
    })
}

/// sRGB-encoded 8-bit value to linear light, for all 256 values.
fn srgb_to_linear_table() -> [f32; 256] {
    std::array::from_fn(|i| {
        let c = i as f32 / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    })
}

fn linear_to_srgb(c: f32) -> f32 {
    if c <= 0.003_130_8 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mip_levels_halve_down_to_one_texel() {
        let mut image = Image::filled(5, 3, [0, 0, 0, 255]);
        let mut sizes = Vec::new();
        while let Some(next) = half(&image) {
            sizes.push((next.width, next.height));
            image = next;
        }
        assert_eq!(sizes, [(2, 1), (1, 1)]);
    }

    #[test]
    fn mips_average_in_linear_light() {
        // Black and white texels average to linear 0.5, which is sRGB 188,
        // not the 128 a naive average of the stored values would give.
        let image = Image {
            width: 2,
            height: 1,
            rgba: vec![0, 0, 0, 255, 255, 255, 255, 255],
        };
        let level = half(&image).unwrap();
        assert_eq!(level.pixel(0, 0), Some([188, 188, 188, 255]));
    }

    #[test]
    fn flipping_reverses_rows() {
        let image = Image {
            width: 1,
            height: 2,
            rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
        };
        assert_eq!(flipped(&image).rgba, [5, 6, 7, 8, 1, 2, 3, 4]);
    }
}
