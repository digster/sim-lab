//! "Use current frame as thumbnail": shrink a captured frame and save it
//! into the algorithm's folder.

use std::path::{Path, PathBuf};

use simlab_core::AlgorithmManifest;
use simlab_render::Image;

/// Thumbnails are stored at most this wide (cards show them at ~320 px).
pub const MAX_WIDTH: u32 = 640;

/// Area-average resample to `width` x `height` (shrinking only).
pub fn shrink(image: &Image, width: u32, height: u32) -> Image {
    let (sw, sh) = (image.width.max(1), image.height.max(1));
    let (width, height) = (width.clamp(1, sw), height.clamp(1, sh));
    let mut rgba = Vec::with_capacity((width * height * 4) as usize);
    for y in 0..height {
        let (y0, y1) = (y * sh / height, ((y + 1) * sh / height).max(y * sh / height + 1));
        for x in 0..width {
            let (x0, x1) = (x * sw / width, ((x + 1) * sw / width).max(x * sw / width + 1));
            let mut sum = [0u32; 4];
            for sy in y0..y1.min(sh) {
                for sx in x0..x1.min(sw) {
                    let px = image.pixel(sx, sy).unwrap_or_default();
                    for c in 0..4 {
                        sum[c] += u32::from(px[c]);
                    }
                }
            }
            let n = ((y1.min(sh) - y0) * (x1.min(sw) - x0)).max(1);
            rgba.extend(sum.iter().map(|s| (s / n) as u8));
        }
    }
    Image { width, height, rgba }
}

/// Where a captured thumbnail goes: the manifest's `thumbnail` if it names
/// a PNG, otherwise `thumbnail.png` (which the library finds by default).
pub fn target_path(dir: &Path, manifest: Option<&AlgorithmManifest>) -> PathBuf {
    match manifest.and_then(|m| m.thumbnail.as_deref()) {
        Some(name) if name.to_ascii_lowercase().ends_with(".png") => dir.join(name),
        _ => dir.join("thumbnail.png"),
    }
}

/// Shrinks `frame` to at most [`MAX_WIDTH`] wide and writes it as PNG.
pub fn save(frame: &Image, path: &Path) -> Result<(), simlab_render::image::ImageError> {
    let image = if frame.width > MAX_WIDTH {
        let height = (u64::from(frame.height) * u64::from(MAX_WIDTH) / u64::from(frame.width)) as u32;
        shrink(frame, MAX_WIDTH, height.max(1))
    } else {
        frame.clone()
    };
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    image.save_png(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shrink_averages_blocks() {
        // 4x2: left half black, right half white -> 2x1: black, white.
        let mut rgba = Vec::new();
        for _ in 0..2 {
            rgba.extend([0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
        }
        let img = Image {
            width: 4,
            height: 2,
            rgba,
        };
        let small = shrink(&img, 2, 1);
        assert_eq!(small.pixel(0, 0), Some([0, 0, 0, 255]));
        assert_eq!(small.pixel(1, 0), Some([255, 255, 255, 255]));
    }

    #[test]
    fn saves_at_most_max_width() {
        let img = Image {
            width: 1280,
            height: 800,
            rgba: vec![128; 1280 * 800 * 4],
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("thumbnail.png");
        save(&img, &path).unwrap();
        let back = Image::load_png(&path).unwrap();
        assert_eq!((back.width, back.height), (640, 400));
    }

    #[test]
    fn png_names_in_the_manifest_are_respected() {
        let dir = Path::new("/x");
        let mut m = AlgorithmManifest::parse(
            "title = \"t\"\nlanguage = \"wgsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"a.wgsl\"]\nthumbnail = \"shots/cover.png\"\n",
        )
        .unwrap();
        assert_eq!(target_path(dir, Some(&m)), Path::new("/x/shots/cover.png"));
        m.thumbnail = Some("cover.jpg".into());
        assert_eq!(target_path(dir, Some(&m)), Path::new("/x/thumbnail.png"));
        assert_eq!(target_path(dir, None), Path::new("/x/thumbnail.png"));
    }
}
