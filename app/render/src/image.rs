//! CPU images: GPU readback, PNG files, and pixel access. Used for
//! thumbnails, snapshots and the rendering tests.

use std::io::Cursor;
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum ImageError {
    #[error("could not write PNG: {0}")]
    Encode(#[from] png::EncodingError),
    #[error("could not read PNG: {0}")]
    Decode(#[from] png::DecodingError),
    #[error("unsupported PNG layout: {0:?}")]
    Layout(png::ColorType),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("GPU readback failed: {0}")]
    Readback(String),
}

/// An 8-bit RGBA image, rows top to bottom, no padding.
#[derive(Clone, PartialEq, Eq)]
pub struct Image {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

impl std::fmt::Debug for Image {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Image({}x{})", self.width, self.height)
    }
}

impl Image {
    pub fn pixel(&self, x: u32, y: u32) -> Option<[u8; 4]> {
        (x < self.width && y < self.height).then(|| {
            let i = ((y * self.width + x) * 4) as usize;
            [self.rgba[i], self.rgba[i + 1], self.rgba[i + 2], self.rgba[i + 3]]
        })
    }

    pub fn encode_png(&self) -> Result<Vec<u8>, ImageError> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, self.width, self.height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.write_header()?.write_image_data(&self.rgba)?;
        }
        Ok(out)
    }

    pub fn save_png(&self, path: &Path) -> Result<(), ImageError> {
        std::fs::write(path, self.encode_png()?)?;
        Ok(())
    }

    /// Decodes a PNG of any common layout into RGBA8.
    pub fn from_png(bytes: &[u8]) -> Result<Self, ImageError> {
        let mut decoder = png::Decoder::new(Cursor::new(bytes));
        decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
        let mut reader = decoder.read_info()?;
        let mut buf = vec![0; reader.output_buffer_size().unwrap_or(0)];
        let info = reader.next_frame(&mut buf)?;
        buf.truncate(info.buffer_size());
        let rgba = match info.color_type {
            png::ColorType::Rgba => buf,
            png::ColorType::Rgb => buf.chunks_exact(3).flat_map(|p| [p[0], p[1], p[2], 255]).collect(),
            png::ColorType::GrayscaleAlpha => buf.chunks_exact(2).flat_map(|p| [p[0], p[0], p[0], p[1]]).collect(),
            png::ColorType::Grayscale => buf.iter().flat_map(|&g| [g, g, g, 255]).collect(),
            other => return Err(ImageError::Layout(other)),
        };
        Ok(Self {
            width: info.width,
            height: info.height,
            rgba,
        })
    }

    pub fn load_png(path: &Path) -> Result<Self, ImageError> {
        Self::from_png(&std::fs::read(path)?)
    }

    pub fn filled(width: u32, height: u32, rgba: [u8; 4]) -> Self {
        Self {
            width,
            height,
            rgba: rgba.repeat((width * height) as usize),
        }
    }

    fn put(&mut self, x: u32, y: u32, px: [u8; 4]) {
        if x < self.width && y < self.height {
            let i = ((y * self.width + x) * 4) as usize;
            self.rgba[i..i + 4].copy_from_slice(&px);
        }
    }

    /// Copies `src` into the `w` x `h` rectangle at (`x`, `y`), scaling by
    /// nearest neighbour.
    pub fn paste_scaled(&mut self, src: &Image, x: i64, y: i64, w: u32, h: u32) {
        for dy in 0..h {
            for dx in 0..w {
                let (tx, ty) = (x + i64::from(dx), y + i64::from(dy));
                if tx < 0 || ty < 0 {
                    continue;
                }
                let sx = (u64::from(dx) * u64::from(src.width) / u64::from(w.max(1))) as u32;
                let sy = (u64::from(dy) * u64::from(src.height) / u64::from(h.max(1))) as u32;
                if let Some(px) = src.pixel(sx, sy) {
                    self.put(tx as u32, ty as u32, px);
                }
            }
        }
    }

    /// Draws `top` over this image at (`x`, `y`), source-over with straight
    /// alpha (as WebKit snapshots use).
    pub fn blend_over(&mut self, top: &Image, x: i64, y: i64) {
        for ty in 0..top.height {
            for tx in 0..top.width {
                let (dx, dy) = (x + i64::from(tx), y + i64::from(ty));
                if dx < 0 || dy < 0 {
                    continue;
                }
                let (Some(src), Some(dst)) = (top.pixel(tx, ty), self.pixel(dx as u32, dy as u32)) else {
                    continue;
                };
                let a = u32::from(src[3]);
                let mix = |s: u8, d: u8| ((u32::from(s) * a + u32::from(d) * (255 - a) + 127) / 255) as u8;
                self.put(
                    dx as u32,
                    dy as u32,
                    [mix(src[0], dst[0]), mix(src[1], dst[1]), mix(src[2], dst[2]), 255],
                );
            }
        }
    }

    /// The transparent region around (`cx`, `cy`): walks out along the row
    /// and column until alpha turns opaque. `[left, top, right, bottom]`,
    /// right and bottom exclusive; `None` if (`cx`, `cy`) is opaque.
    pub fn find_hole(&self, cx: u32, cy: u32) -> Option<[u32; 4]> {
        let clear = |x: u32, y: u32| self.pixel(x, y).is_some_and(|p| p[3] < 128);
        if !clear(cx, cy) {
            return None;
        }
        let (mut left, mut right, mut top, mut bottom) = (cx, cx, cy, cy);
        while left > 0 && clear(left - 1, cy) {
            left -= 1;
        }
        while clear(right + 1, cy) {
            right += 1;
        }
        while top > 0 && clear(cx, top - 1) {
            top -= 1;
        }
        while clear(cx, bottom + 1) {
            bottom += 1;
        }
        Some([left, top, right + 1, bottom + 1])
    }

    /// Largest per-channel difference, or `None` if sizes differ. Used to
    /// compare renders with reference images.
    pub fn max_difference(&self, other: &Image) -> Option<u8> {
        (self.width == other.width && self.height == other.height).then(|| {
            self.rgba
                .iter()
                .zip(&other.rgba)
                .map(|(a, b)| a.abs_diff(*b))
                .max()
                .unwrap_or(0)
        })
    }

    /// Mean absolute per-channel difference, or `None` if sizes differ.
    pub fn mean_difference(&self, other: &Image) -> Option<f64> {
        (self.width == other.width && self.height == other.height).then(|| {
            let total: u64 = self
                .rgba
                .iter()
                .zip(&other.rgba)
                .map(|(a, b)| u64::from(a.abs_diff(*b)))
                .sum();
            total as f64 / self.rgba.len().max(1) as f64
        })
    }
}

/// Converts GPU readback rows (padded to `bytes_per_row`) to RGBA.
/// `bgra` says whether the texture was BGRA (the swapchain format).
pub fn from_padded_rows(width: u32, height: u32, bytes_per_row: u32, data: &[u8], bgra: bool) -> Image {
    let mut rgba = Vec::with_capacity((width * height * 4) as usize);
    for row in data.chunks(bytes_per_row as usize).take(height as usize) {
        for px in row[..(width * 4) as usize].chunks_exact(4) {
            if bgra {
                rgba.extend_from_slice(&[px[2], px[1], px[0], px[3]]);
            } else {
                rgba.extend_from_slice(px);
            }
        }
    }
    Image { width, height, rgba }
}

/// Copies an 8-bit RGBA or BGRA texture (with `COPY_SRC`) back to the CPU.
/// Blocks for one GPU round trip.
pub fn read_texture(device: &wgpu::Device, queue: &wgpu::Queue, texture: &wgpu::Texture) -> Result<Image, ImageError> {
    let (width, height) = (texture.width(), texture.height());
    let bgra = matches!(
        texture.format(),
        wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Bgra8UnormSrgb
    );
    let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
    let bytes_per_row = (width * 4).div_ceil(align) * align;
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("simlab readback"),
        size: u64::from(bytes_per_row) * u64::from(height),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_buffer(
        texture.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &buffer,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(bytes_per_row),
                rows_per_image: Some(height),
            },
        },
        texture.size(),
    );
    queue.submit([encoder.finish()]);
    let slice = buffer.slice(..);
    slice.map_async(wgpu::MapMode::Read, |_| {});
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .map_err(|e| ImageError::Readback(e.to_string()))?;
    let image = {
        let data = slice
            .get_mapped_range()
            .map_err(|e| ImageError::Readback(format!("{e:?}")))?;
        from_padded_rows(width, height, bytes_per_row, &data, bgra)
    };
    buffer.unmap();
    Ok(image)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn padded_bgra_rows_become_rgba() {
        let data = [
            1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 0, //
            9, 10, 11, 12, 13, 14, 15, 16, 0, 0, 0, 0,
        ];
        let img = from_padded_rows(2, 2, 12, &data, true);
        assert_eq!(img.pixel(0, 0), Some([3, 2, 1, 4]));
        assert_eq!(img.pixel(1, 1), Some([15, 14, 13, 16]));
        assert_eq!(from_padded_rows(2, 2, 12, &data, false).pixel(0, 0), Some([1, 2, 3, 4]));
    }

    #[test]
    fn compositing_helpers() {
        let mut base = Image::filled(4, 2, [0, 0, 200, 255]);
        let mut top = Image::filled(2, 1, [255, 255, 255, 255]);
        top.put(1, 0, [9, 9, 9, 0]);
        base.blend_over(&top, 1, 1);
        assert_eq!(base.pixel(1, 1), Some([255, 255, 255, 255]));
        assert_eq!(
            base.pixel(2, 1),
            Some([0, 0, 200, 255]),
            "transparent pixels leave the base"
        );

        let mut canvas = Image::filled(4, 4, [0, 0, 0, 255]);
        canvas.paste_scaled(&Image::filled(1, 1, [7, 7, 7, 255]), 1, 1, 2, 2);
        assert_eq!(canvas.pixel(2, 2), Some([7, 7, 7, 255]));
        assert_eq!(canvas.pixel(3, 3), Some([0, 0, 0, 255]));

        let mut page = Image::filled(10, 8, [1, 1, 1, 255]);
        for y in 2..6 {
            for x in 3..9 {
                page.put(x, y, [0, 0, 0, 0]);
            }
        }
        assert_eq!(page.find_hole(5, 3), Some([3, 2, 9, 6]));
        assert_eq!(page.find_hole(0, 0), None);
    }

    #[test]
    fn png_round_trip_and_differences() {
        let img = Image {
            width: 2,
            height: 1,
            rgba: vec![10, 20, 30, 255, 40, 50, 60, 255],
        };
        let back = Image::from_png(&img.encode_png().unwrap()).unwrap();
        assert_eq!(back, img);
        let mut other = img.clone();
        other.rgba[0] = 14;
        assert_eq!(img.max_difference(&other), Some(4));
        assert_eq!(img.mean_difference(&other), Some(0.5));
    }
}
