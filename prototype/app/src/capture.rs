//! Images for the self-check, without needing Screen Recording permission.
//!
//! Two sources, each captured by its owner:
//! - **output**: the compositor renders its current frame a second time into
//!   an offscreen texture and reads it back (see `compositor.rs`), so this is
//!   exactly what the pane shows;
//! - **page**: WebKit's own snapshot of the page, in which the cut-out is
//!   transparent (see `NativeLayer::snapshot_page`).
//!
//! [`Image::blend_over`] layers the page over the output at the native view's
//! frame to reconstruct the window, and [`find_hole`] locates the cut-out as
//! WebKit actually drew it, so alignment can be measured from pixels.

use std::io::Cursor;
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum CaptureError {
    #[error("could not write PNG: {0}")]
    Encode(#[from] png::EncodingError),
    #[error("could not read PNG: {0}")]
    Decode(#[from] png::DecodingError),
    #[error("unsupported PNG layout: {0:?}")]
    Layout(png::ColorType),
    #[error(transparent)]
    Io(#[from] std::io::Error),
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
    pub fn filled(width: u32, height: u32, rgba: [u8; 4]) -> Self {
        Self {
            width,
            height,
            rgba: rgba.repeat((width * height) as usize),
        }
    }

    fn index(&self, x: u32, y: u32) -> Option<usize> {
        (x < self.width && y < self.height).then(|| ((y * self.width + x) * 4) as usize)
    }

    pub fn pixel(&self, x: u32, y: u32) -> Option<[u8; 4]> {
        let i = self.index(x, y)?;
        Some([self.rgba[i], self.rgba[i + 1], self.rgba[i + 2], self.rgba[i + 3]])
    }

    fn put(&mut self, x: u32, y: u32, px: [u8; 4]) {
        if let Some(i) = self.index(x, y) {
            self.rgba[i..i + 4].copy_from_slice(&px);
        }
    }

    pub fn save_png(&self, path: &Path) -> Result<(), CaptureError> {
        let file = std::io::BufWriter::new(std::fs::File::create(path)?);
        let mut encoder = png::Encoder::new(file, self.width, self.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header()?.write_image_data(&self.rgba)?;
        Ok(())
    }

    /// Decodes a PNG of any common layout into RGBA8.
    pub fn from_png(bytes: &[u8]) -> Result<Self, CaptureError> {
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
            other => return Err(CaptureError::Layout(other)),
        };
        Ok(Self {
            width: info.width,
            height: info.height,
            rgba,
        })
    }

    /// Copies `src` into the rectangle at (`x`, `y`) of size `w` x `h`,
    /// scaling by nearest neighbour when the sizes differ.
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

    /// Draws `top` over this image at (`x`, `y`) with source-over blending.
    /// WebKit snapshots use straight (non-premultiplied) alpha.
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
}

/// Converts a GPU readback (BGRA rows padded to `bytes_per_row`) to RGBA.
pub fn from_bgra_rows(width: u32, height: u32, bytes_per_row: u32, data: &[u8]) -> Image {
    let mut rgba = Vec::with_capacity((width * height * 4) as usize);
    for row in data.chunks(bytes_per_row as usize).take(height as usize) {
        for px in row[..(width * 4) as usize].chunks_exact(4) {
            rgba.extend_from_slice(&[px[2], px[1], px[0], px[3]]);
        }
    }
    Image { width, height, rgba }
}

/// The transparent hole containing (`cx`, `cy`) in `page`, found by walking
/// outwards along the row and the column until alpha turns opaque.
/// Returns `[left, top, right, bottom]` with right/bottom exclusive, or
/// `None` if the start point is not transparent.
pub fn find_hole(page: &Image, cx: u32, cy: u32) -> Option<[u32; 4]> {
    let transparent = |x: u32, y: u32| page.pixel(x, y).is_some_and(|p| p[3] < 128);
    if !transparent(cx, cy) {
        return None;
    }
    let mut left = cx;
    while left > 0 && transparent(left - 1, cy) {
        left -= 1;
    }
    let mut right = cx;
    while transparent(right + 1, cy) {
        right += 1;
    }
    let mut top = cy;
    while top > 0 && transparent(cx, top - 1) {
        top -= 1;
    }
    let mut bottom = cy;
    while transparent(cx, bottom + 1) {
        bottom += 1;
    }
    Some([left, top, right + 1, bottom + 1])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bgra_rows_drop_padding_and_swap_channels() {
        // 2x2 image, rows padded to 12 bytes.
        let data = [
            1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 0, //
            9, 10, 11, 12, 13, 14, 15, 16, 0, 0, 0, 0,
        ];
        let img = from_bgra_rows(2, 2, 12, &data);
        assert_eq!(img.pixel(0, 0), Some([3, 2, 1, 4]));
        assert_eq!(img.pixel(1, 1), Some([15, 14, 13, 16]));
        assert_eq!(img.rgba.len(), 16);
    }

    #[test]
    fn blend_over_respects_alpha() {
        let mut base = Image::filled(2, 1, [0, 0, 200, 255]);
        let mut top = Image::filled(2, 1, [255, 255, 255, 255]);
        top.put(1, 0, [255, 0, 0, 0]); // fully transparent
        base.blend_over(&top, 0, 0);
        assert_eq!(base.pixel(0, 0), Some([255, 255, 255, 255]));
        assert_eq!(base.pixel(1, 0), Some([0, 0, 200, 255]));
    }

    #[test]
    fn paste_scaled_doubles_pixels() {
        let mut src = Image::filled(2, 1, [10, 10, 10, 255]);
        src.put(1, 0, [20, 20, 20, 255]);
        let mut dst = Image::filled(4, 2, [0, 0, 0, 255]);
        dst.paste_scaled(&src, 0, 0, 4, 2);
        assert_eq!(dst.pixel(1, 1), Some([10, 10, 10, 255]));
        assert_eq!(dst.pixel(2, 0), Some([20, 20, 20, 255]));
    }

    #[test]
    fn find_hole_returns_exclusive_bounds() {
        let mut page = Image::filled(10, 8, [1, 1, 1, 255]);
        for y in 2..6 {
            for x in 3..9 {
                page.put(x, y, [0, 0, 0, 0]);
            }
        }
        assert_eq!(find_hole(&page, 5, 3), Some([3, 2, 9, 6]));
        assert_eq!(find_hole(&page, 0, 0), None);
    }

    #[test]
    fn png_round_trip() {
        let mut img = Image::filled(3, 2, [9, 8, 7, 255]);
        img.put(2, 1, [1, 2, 3, 4]);
        let path = std::env::temp_dir().join(format!("p0-capture-test-{}.png", std::process::id()));
        img.save_png(&path).unwrap();
        let back = Image::from_png(&std::fs::read(&path).unwrap()).unwrap();
        let _ = std::fs::remove_file(&path);
        assert_eq!(back, img);
    }
}
