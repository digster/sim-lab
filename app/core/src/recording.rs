//! Recording the output pane to an MP4 with ffmpeg.
//!
//! The app reads frames back from the GPU as they are drawn and pushes them
//! here with the time they were drawn at. Frames do not arrive at a steady
//! rate (a program may send 20 a second, a display draws 60 or 120), so a
//! [`Pacer`] maps them onto a constant frame rate: a slow stretch repeats
//! the last frame, a fast one drops frames. The video lasts as long as the
//! recording did.
//!
//! Encoding runs in ffmpeg (found on the login shell's `PATH`), fed raw
//! frames over a pipe by a writer thread, so the compositor never waits for
//! the encoder: when the encoder falls behind, [`VideoEncoder::push`] drops
//! the frame and the pacer repeats the previous one.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver, SyncSender, TrySendError};
use std::thread::JoinHandle;

/// Recordings longer than this side are scaled down to it (keeping the
/// aspect ratio): large enough to read code-sized detail, small enough to
/// encode in real time.
pub const MAX_SIDE: u32 = 1920;
pub const DEFAULT_FPS: u32 = 60;
/// Frames waiting for the encoder before new ones are dropped.
const QUEUE: usize = 4;

#[derive(Debug, thiserror::Error)]
pub enum RecordError {
    #[error("ffmpeg is not installed (or not on your login shell's PATH); install it to record video")]
    NoFfmpeg,
    #[error("recording size must be even and non-zero, got {0}x{1}")]
    BadSize(u32, u32),
    #[error("no frames were recorded")]
    NoFrames,
    #[error("ffmpeg failed: {0}")]
    Ffmpeg(String),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

/// The size to record a pane of `width` x `height` pixels at: at most
/// [`MAX_SIDE`] on the longer side, even dimensions (H.264 needs them).
pub fn recording_size(width: u32, height: u32) -> (u32, u32) {
    let longest = width.max(height).max(1);
    let scale = (f64::from(MAX_SIDE) / f64::from(longest)).min(1.0);
    let even = |v: u32| ((f64::from(v) * scale) as u32 & !1).max(2);
    (even(width), even(height))
}

/// The video codec, chosen from what this ffmpeg build offers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Codec {
    /// Apple's hardware encoder: fast, low CPU.
    VideoToolbox,
    X264,
    /// Always built in; larger files.
    Mpeg4,
}

impl Codec {
    /// Picks from the output of `ffmpeg -encoders`.
    pub fn pick(encoders: &str) -> Self {
        let has = |name: &str| encoders.lines().any(|l| l.split_whitespace().nth(1) == Some(name));
        if has("h264_videotoolbox") {
            Codec::VideoToolbox
        } else if has("libx264") {
            Codec::X264
        } else {
            Codec::Mpeg4
        }
    }

    fn args(self, (width, height): (u32, u32), fps: u32) -> Vec<String> {
        match self {
            Codec::VideoToolbox => {
                // About 0.15 bits per pixel: crisp for synthetic imagery.
                let bitrate = (u64::from(width) * u64::from(height) * u64::from(fps) * 15 / 100).max(2_000_000);
                vec![
                    "-c:v".into(),
                    "h264_videotoolbox".into(),
                    "-b:v".into(),
                    bitrate.to_string(),
                ]
            }
            Codec::X264 => ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18"]
                .map(String::from)
                .to_vec(),
            Codec::Mpeg4 => ["-c:v", "mpeg4", "-q:v", "2"].map(String::from).to_vec(),
        }
    }
}

/// Maps frames at arbitrary times onto slots of a constant frame rate.
#[derive(Debug)]
pub struct Pacer {
    fps: f64,
    /// Slots filled so far (the next slot's index).
    written: u64,
}

/// What to write for one incoming frame.
#[derive(Debug, PartialEq, Eq)]
pub struct Placement {
    /// Repeat the previous frame this many times first (a gap).
    pub repeat_previous: u64,
    /// Write this frame (false when its slot is already filled: too fast).
    pub write: bool,
}

impl Pacer {
    pub fn new(fps: u32) -> Self {
        Self {
            fps: f64::from(fps.max(1)),
            written: 0,
        }
    }

    pub fn written(&self) -> u64 {
        self.written
    }

    /// A frame drawn `time` seconds after the recording started.
    pub fn place(&mut self, time: f64) -> Placement {
        let slot = (time.max(0.0) * self.fps).floor() as u64;
        if slot < self.written {
            return Placement {
                repeat_previous: 0,
                write: false,
            };
        }
        // The first frame has no previous one; it fills the gap itself.
        let repeat_previous = if self.written == 0 { 0 } else { slot - self.written };
        self.written = slot + 1;
        Placement {
            repeat_previous,
            write: true,
        }
    }

    /// How often to repeat the last frame so the video lasts until `time`.
    pub fn finish(&mut self, time: f64) -> u64 {
        let end = (time.max(0.0) * self.fps).ceil() as u64;
        let pad = end.saturating_sub(self.written);
        self.written += pad;
        pad
    }
}

enum Message {
    Frame { time: f64, data: Vec<u8> },
    Finish { time: f64 },
}

/// What a finished recording produced.
#[derive(Debug, Clone)]
pub struct RecordingSummary {
    pub path: PathBuf,
    /// Frames in the video.
    pub frames: u64,
    /// Seconds.
    pub duration: f64,
    /// Frames pushed but dropped because the encoder was behind.
    pub dropped: u64,
}

/// An ffmpeg process encoding raw BGRA frames into an MP4.
pub struct VideoEncoder {
    tx: SyncSender<Message>,
    writer: JoinHandle<Result<RecordingSummary, RecordError>>,
    dropped: u64,
    size: (u32, u32),
}

impl VideoEncoder {
    /// Starts ffmpeg writing to `path` (`.mp4`), for BGRA frames of `size`.
    pub fn start(path: &Path, size: (u32, u32), fps: u32) -> Result<Self, RecordError> {
        let ffmpeg = crate::runner::find_program("ffmpeg").ok_or(RecordError::NoFfmpeg)?;
        Self::start_with(&ffmpeg, path, size, fps)
    }

    /// [`start`](Self::start) with a given ffmpeg binary.
    pub fn start_with(ffmpeg: &Path, path: &Path, size: (u32, u32), fps: u32) -> Result<Self, RecordError> {
        let (width, height) = size;
        if width == 0 || height == 0 || width % 2 == 1 || height % 2 == 1 {
            return Err(RecordError::BadSize(width, height));
        }
        let encoders = Command::new(ffmpeg).args(["-hide_banner", "-encoders"]).output()?;
        let codec = Codec::pick(&String::from_utf8_lossy(&encoders.stdout));

        let mut args: Vec<String> = [
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgra",
            "-video_size",
            &format!("{width}x{height}"),
            "-framerate",
            &fps.to_string(),
            "-i",
            "pipe:0",
            // The frames are sRGB-encoded; convert with the HD matrix and
            // say so, so players show the colours the pane did.
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
        ]
        .map(String::from)
        .to_vec();
        args.extend(codec.args(size, fps));
        args.extend(["-movflags", "+faststart"].map(String::from));
        args.push(path.display().to_string());

        tracing::info!(?codec, width, height, fps, path = %path.display(), "recording started");
        let mut child = Command::new(ffmpeg)
            .args(&args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()?;
        let stdin = child.stdin.take().expect("stdin was piped");
        let (tx, rx) = mpsc::sync_channel(QUEUE);
        let path = path.to_owned();
        let writer = std::thread::Builder::new()
            .name("video-encoder".into())
            .spawn(move || write_frames(child, stdin, &rx, fps, path))?;
        Ok(Self {
            tx,
            writer,
            dropped: 0,
            size,
        })
    }

    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    /// Queues a frame drawn `time` seconds into the recording. Never
    /// blocks: returns false (and drops it) when the encoder is behind.
    pub fn push(&mut self, time: f64, data: Vec<u8>) -> bool {
        match self.tx.try_send(Message::Frame { time, data }) {
            Ok(()) => true,
            Err(TrySendError::Full(_)) => {
                self.dropped += 1;
                false
            }
            // The writer stopped (ffmpeg failed); `finish` reports why.
            Err(TrySendError::Disconnected(_)) => false,
        }
    }

    /// Ends the video at `time` seconds and waits for ffmpeg to finish.
    pub fn finish(self, time: f64) -> Result<RecordingSummary, RecordError> {
        // A send error means the writer already stopped; its result says why.
        let _ = self.tx.send(Message::Finish { time });
        drop(self.tx);
        let mut summary = self
            .writer
            .join()
            .map_err(|_| RecordError::Ffmpeg("the encoder thread panicked".into()))??;
        summary.dropped = self.dropped;
        tracing::info!(
            frames = summary.frames,
            dropped = summary.dropped,
            path = %summary.path.display(),
            "recording finished"
        );
        Ok(summary)
    }
}

/// The writer thread: paces frames into ffmpeg's stdin, then waits for it.
fn write_frames(
    mut child: Child,
    mut stdin: ChildStdin,
    rx: &Receiver<Message>,
    fps: u32,
    path: PathBuf,
) -> Result<RecordingSummary, RecordError> {
    // Read stderr concurrently so a chatty ffmpeg cannot fill the pipe and
    // block while we are blocked writing its stdin.
    let mut stderr = child.stderr.take().expect("stderr was piped");
    let errors = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    });

    let mut pacer = Pacer::new(fps);
    let mut last: Option<Vec<u8>> = None;
    let mut end = 0.0;
    let written = (|| -> std::io::Result<()> {
        while let Ok(message) = rx.recv() {
            match message {
                Message::Frame { time, data } => {
                    let placement = pacer.place(time);
                    if let Some(previous) = &last {
                        for _ in 0..placement.repeat_previous {
                            stdin.write_all(previous)?;
                        }
                    }
                    if placement.write {
                        stdin.write_all(&data)?;
                    }
                    // The newest content pads later gaps, even if its own
                    // slot was taken.
                    last = Some(data);
                }
                Message::Finish { time } => {
                    end = time;
                    if let Some(previous) = &last {
                        for _ in 0..pacer.finish(time) {
                            stdin.write_all(previous)?;
                        }
                    }
                    break;
                }
            }
        }
        Ok(())
    })();
    // Closing stdin tells ffmpeg the input is over.
    drop(stdin);
    let status = child.wait()?;
    let errors = errors.join().unwrap_or_default();

    if last.is_none() {
        let _ = std::fs::remove_file(&path);
        return Err(RecordError::NoFrames);
    }
    if !status.success() {
        return Err(RecordError::Ffmpeg(
            errors
                .trim()
                .lines()
                .last()
                .unwrap_or("exited with an error")
                .to_owned(),
        ));
    }
    written?;
    Ok(RecordingSummary {
        path,
        frames: pacer.written(),
        duration: end,
        dropped: 0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_are_even_and_capped() {
        assert_eq!(recording_size(1281, 801), (1280, 800));
        assert_eq!(recording_size(3840, 2160), (1920, 1080));
        assert_eq!(recording_size(1000, 4000), (480, 1920));
        assert_eq!(recording_size(1, 1), (2, 2));
    }

    #[test]
    fn codecs_follow_what_ffmpeg_offers() {
        let listing =
            " V....D libx264              libx264 H.264\n V....D h264_videotoolbox    VideoToolbox H.264 Encoder\n";
        assert_eq!(Codec::pick(listing), Codec::VideoToolbox);
        assert_eq!(Codec::pick(" V....D libx264   libx264 H.264\n"), Codec::X264);
        assert_eq!(Codec::pick(""), Codec::Mpeg4);
    }

    #[test]
    fn pacing_repeats_in_gaps_and_drops_when_too_fast() {
        let mut pacer = Pacer::new(10);
        // The first frame takes its slot.
        assert_eq!(pacer.place(0.05).repeat_previous, 0);
        // 0.35 s is slot 3: slots 1 and 2 repeat the previous frame.
        assert_eq!(
            pacer.place(0.35),
            Placement {
                repeat_previous: 2,
                write: true
            }
        );
        // Another frame in slot 3: dropped.
        assert!(!pacer.place(0.38).write);
        assert_eq!(pacer.written(), 4);
        // Ending at 1.0 s fills slots 4 to 9.
        assert_eq!(pacer.finish(1.0), 6);
        assert_eq!(pacer.written(), 10);
    }

    #[test]
    fn records_a_video_with_ffmpeg() {
        let Some(ffmpeg) = crate::runner::find_program("ffmpeg") else {
            eprintln!("ffmpeg not installed; skipping");
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("out.mp4");
        let size = (64, 48);
        let mut encoder = VideoEncoder::start_with(&ffmpeg, &path, size, 30).unwrap();
        // Ten frames over half a second, then stop at one second.
        for i in 0..10u8 {
            let frame = [i * 20, 0, 255 - i * 20, 255].repeat((size.0 * size.1) as usize);
            while !encoder.push(f64::from(i) * 0.05, frame.clone()) {
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
        }
        let summary = encoder.finish(1.0).unwrap();
        assert_eq!(summary.frames, 30);
        assert!(std::fs::metadata(&path).unwrap().len() > 0);

        // ffprobe comes with ffmpeg; check what was written if it is there.
        let ffprobe = ffmpeg.with_file_name("ffprobe");
        if ffprobe.exists() {
            let out = Command::new(ffprobe)
                .args(["-v", "error", "-select_streams", "v:0", "-count_frames"])
                .args(["-show_entries", "stream=nb_read_frames,width,height", "-of", "csv=p=0"])
                .arg(&path)
                .output()
                .unwrap();
            assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), "64,48,30");
        }
    }

    #[test]
    fn a_recording_without_frames_is_an_error() {
        let Some(ffmpeg) = crate::runner::find_program("ffmpeg") else {
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("empty.mp4");
        let encoder = VideoEncoder::start_with(&ffmpeg, &path, (16, 16), 30).unwrap();
        assert!(matches!(encoder.finish(0.5), Err(RecordError::NoFrames)));
        assert!(!path.exists());
    }
}
