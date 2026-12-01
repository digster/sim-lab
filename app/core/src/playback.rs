//! Playing a native program's video output (`output = "video"`).
//!
//! A program too slow to run live renders a clip into `$SIMLAB_OUT`; the
//! app shows it on a loop. Decoding runs in ffmpeg (found on the login
//! shell's `PATH`, like recording): [`probe`] reads the clip's size and frame
//! rate, and a [`VideoDecoder`] streams RGBA frames, starting over at the
//! end. Pacing (one frame every `1 / fps` seconds, stopping while paused)
//! is the caller's.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};

use crate::runner::find_program;

/// Clip file types the app plays.
pub const VIDEO_EXTENSIONS: [&str; 5] = ["mp4", "mov", "m4v", "webm", "mkv"];

#[derive(Debug, thiserror::Error)]
pub enum PlaybackError {
    #[error("ffmpeg is not installed (or not on your login shell's PATH); it is needed to play video output")]
    NoFfmpeg,
    #[error("could not read {path}: {message}")]
    Probe { path: PathBuf, message: String },
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

/// A clip's size and frame rate.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct VideoInfo {
    pub width: u32,
    pub height: u32,
    pub fps: f64,
}

impl VideoInfo {
    /// The size frames are decoded at: the clip's, at most
    /// [`MAX_SIDE`](crate::recording::MAX_SIDE) on
    /// the longer side, even (decoders like even sizes).
    pub fn display_size(&self) -> (u32, u32) {
        crate::recording::recording_size(self.width, self.height)
    }
}

/// Whether `path` names a clip the app plays (not a `.partial` still being
/// written, which the helpers rename when done).
pub fn is_video(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| VIDEO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// Parses ffprobe's `width,height,r_frame_rate` line (`1280,720,30000/1001`).
fn parse_probe(line: &str) -> Option<VideoInfo> {
    let mut parts = line.trim().split(',');
    let width = parts.next()?.parse().ok()?;
    let height = parts.next()?.parse().ok()?;
    let rate = parts.next()?;
    let fps = match rate.split_once('/') {
        Some((n, d)) => n.parse::<f64>().ok()? / d.parse::<f64>().ok().filter(|d| *d > 0.0)?,
        None => rate.parse().ok()?,
    };
    (width > 0 && height > 0 && fps > 0.0).then_some(VideoInfo { width, height, fps })
}

/// Reads a clip's size and frame rate with ffprobe.
pub fn probe(path: &Path) -> Result<VideoInfo, PlaybackError> {
    let ffprobe = find_program("ffprobe")
        .or_else(|| find_program("ffmpeg").map(|f| f.with_file_name("ffprobe")))
        .filter(|p| p.exists())
        .ok_or(PlaybackError::NoFfmpeg)?;
    let out = Command::new(ffprobe)
        .args(["-v", "error", "-select_streams", "v:0"])
        .args(["-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0"])
        .arg(path)
        .output()?;
    let text = String::from_utf8_lossy(&out.stdout);
    parse_probe(text.lines().next().unwrap_or_default()).ok_or_else(|| PlaybackError::Probe {
        path: path.to_owned(),
        message: String::from_utf8_lossy(&out.stderr)
            .trim()
            .lines()
            .last()
            .unwrap_or("not a video")
            .to_owned(),
    })
}

/// Decodes a clip to RGBA frames of a fixed size, looping forever.
pub struct VideoDecoder {
    child: Child,
    stdout: ChildStdout,
    size: (u32, u32),
}

impl VideoDecoder {
    /// Starts decoding `path` scaled to `size` (from [`VideoInfo::display_size`]).
    pub fn open(path: &Path, size: (u32, u32)) -> Result<Self, PlaybackError> {
        let ffmpeg = find_program("ffmpeg").ok_or(PlaybackError::NoFfmpeg)?;
        Self::open_with(&ffmpeg, path, size)
    }

    pub fn open_with(ffmpeg: &Path, path: &Path, (width, height): (u32, u32)) -> Result<Self, PlaybackError> {
        let mut child = Command::new(ffmpeg)
            .args(["-v", "error", "-nostdin", "-stream_loop", "-1", "-i"])
            .arg(path)
            .args([
                "-an",
                "-vf",
                &format!("scale={width}:{height}"),
                "-pix_fmt",
                "rgba",
                "-f",
                "rawvideo",
                "-",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let stdout = child.stdout.take().expect("stdout was piped");
        Ok(Self {
            child,
            stdout,
            size: (width, height),
        })
    }

    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    /// The next frame (`width * height * 4` bytes) into `frame`; `false`
    /// when decoding ended (a broken clip; good clips loop).
    pub fn next_frame(&mut self, frame: &mut Vec<u8>) -> Result<bool, PlaybackError> {
        let bytes = (self.size.0 * self.size.1 * 4) as usize;
        frame.resize(bytes, 0);
        match self.stdout.read_exact(frame) {
            Ok(()) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => Ok(false),
            Err(e) => Err(e.into()),
        }
    }
}

impl Drop for VideoDecoder {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The newest playable clip in `dir`, with its size and modification time
/// (so callers can wait until a file stops growing before playing it).
pub fn newest_clip(dir: &Path) -> Option<(PathBuf, u64, std::time::SystemTime)> {
    std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| is_video(p))
        .filter_map(|p| {
            let meta = std::fs::metadata(&p).ok()?;
            Some((p, meta.len(), meta.modified().ok()?))
        })
        .max_by_key(|(_, _, modified)| *modified)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::recording::VideoEncoder;

    #[test]
    fn probe_lines_parse() {
        assert_eq!(
            parse_probe("1280,720,30000/1001\n"),
            Some(VideoInfo {
                width: 1280,
                height: 720,
                fps: 30000.0 / 1001.0
            })
        );
        assert_eq!(parse_probe("640,360,25").map(|i| i.fps), Some(25.0));
        assert_eq!(parse_probe("640,360,0/0"), None);
        assert_eq!(parse_probe(""), None);
        let big = VideoInfo {
            width: 3840,
            height: 2160,
            fps: 30.0,
        };
        assert_eq!(big.display_size(), (1920, 1080));
    }

    #[test]
    fn only_finished_clips_count() {
        assert!(is_video(Path::new("out/clip.mp4")));
        assert!(is_video(Path::new("out/CLIP.MOV")));
        assert!(!is_video(Path::new("out/clip.mp4.partial")));
        assert!(!is_video(Path::new("out/frame.png")));
    }

    #[test]
    fn decodes_a_clip_and_loops() {
        let Some(ffmpeg) = find_program("ffmpeg") else {
            eprintln!("ffmpeg not installed; skipping");
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("clip.mp4");
        // Ten frames, each a different shade of red.
        let size = (32, 16);
        let mut encoder = VideoEncoder::start_with(&ffmpeg, &path, size, 10).unwrap();
        for i in 0..10u8 {
            let bgra = [0, 0, i * 25, 255].repeat((size.0 * size.1) as usize);
            while !encoder.push(f64::from(i) * 0.1, bgra.clone()) {
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
        }
        encoder.finish(1.0).unwrap();
        assert_eq!(newest_clip(dir.path()).map(|c| c.0), Some(path.clone()));

        let info = probe(&path).unwrap();
        assert_eq!((info.width, info.height), size);
        assert!((info.fps - 10.0).abs() < 0.01, "{info:?}");
        let mut decoder = VideoDecoder::open_with(&ffmpeg, &path, info.display_size()).unwrap();
        let mut frame = Vec::new();
        let mut reds = Vec::new();
        // Twenty-five frames from a ten-frame clip: it starts over.
        for _ in 0..25 {
            assert!(decoder.next_frame(&mut frame).unwrap());
            assert_eq!(frame.len(), 32 * 16 * 4);
            reds.push(frame[0]);
        }
        assert!(reds[1] > reds[0] + 10, "the clip moves: {reds:?}");
        assert!(
            reds[10].abs_diff(reds[0]) < 8 && reds[20].abs_diff(reds[0]) < 8,
            "it loops: {reds:?}"
        );
    }
}
