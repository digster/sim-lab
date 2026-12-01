//! The frame file: how CPU programs (Python, C without Metal, ...) hand
//! frames to the app.
//!
//! The program creates the file at `$SIMLAB_FRAMES`, writes a frame into
//! one of two buffers, then prints `{"type":"frame","buffer":N}`. The app
//! reads that buffer when the message arrives. Layout (little-endian):
//!
//! | offset | size | field |
//! |--------|------|-------|
//! | 0  | 4 | magic `SLFR` |
//! | 4  | 4 | version (1) |
//! | 8  | 4 | width in pixels |
//! | 12 | 4 | height in pixels |
//! | 16 | 4 | buffer count (2) |
//! | 20 | 4 | pixel format (1 = RGBA8, display-ready sRGB) |
//! | 24 | 8 | reserved (0) |
//! | 32 | w*h*4 | buffer 0, rows top to bottom |
//! | 32 + w*h*4 | w*h*4 | buffer 1 |
//!
//! A program may change size by rewriting the header (and file length);
//! the app re-reads the header with every frame.

use std::fs::File;
use std::os::unix::fs::FileExt;
use std::path::Path;

pub const MAGIC: [u8; 4] = *b"SLFR";
pub const VERSION: u32 = 1;
pub const HEADER_BYTES: u64 = 32;
pub const BUFFERS: u32 = 2;
pub const FORMAT_RGBA8: u32 = 1;

#[derive(Debug, thiserror::Error)]
pub enum FrameError {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("not a Sim Lab frame file (bad magic or version)")]
    BadHeader,
    #[error("frame size {width}x{height} is not supported")]
    BadSize { width: u32, height: u32 },
    #[error("buffer {0} does not exist")]
    BadBuffer(u32),
}

/// The header fields that matter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FrameHeader {
    pub width: u32,
    pub height: u32,
}

impl FrameHeader {
    pub fn buffer_bytes(&self) -> u64 {
        u64::from(self.width) * u64::from(self.height) * 4
    }

    fn encode(&self) -> [u8; HEADER_BYTES as usize] {
        let mut bytes = [0u8; HEADER_BYTES as usize];
        bytes[0..4].copy_from_slice(&MAGIC);
        bytes[4..8].copy_from_slice(&VERSION.to_le_bytes());
        bytes[8..12].copy_from_slice(&self.width.to_le_bytes());
        bytes[12..16].copy_from_slice(&self.height.to_le_bytes());
        bytes[16..20].copy_from_slice(&BUFFERS.to_le_bytes());
        bytes[20..24].copy_from_slice(&FORMAT_RGBA8.to_le_bytes());
        bytes
    }

    fn decode(bytes: &[u8; HEADER_BYTES as usize]) -> Result<Self, FrameError> {
        let word = |i: usize| u32::from_le_bytes(bytes[i..i + 4].try_into().expect("4 bytes"));
        if bytes[0..4] != MAGIC || word(4) != VERSION || word(16) != BUFFERS || word(20) != FORMAT_RGBA8 {
            return Err(FrameError::BadHeader);
        }
        let (width, height) = (word(8), word(12));
        if width == 0 || height == 0 || width > 16384 || height > 16384 {
            return Err(FrameError::BadSize { width, height });
        }
        Ok(Self { width, height })
    }
}

/// Reads frames (the app side).
pub struct FrameReader {
    file: File,
}

impl FrameReader {
    pub fn open(path: &Path) -> Result<Self, FrameError> {
        Ok(Self {
            file: File::open(path)?,
        })
    }

    pub fn header(&self) -> Result<FrameHeader, FrameError> {
        let mut bytes = [0u8; HEADER_BYTES as usize];
        self.file.read_exact_at(&mut bytes, 0)?;
        FrameHeader::decode(&bytes)
    }

    /// Reads `buffer` into `out` (resized to fit); returns the frame size.
    pub fn read(&self, buffer: u32, out: &mut Vec<u8>) -> Result<FrameHeader, FrameError> {
        if buffer >= BUFFERS {
            return Err(FrameError::BadBuffer(buffer));
        }
        let header = self.header()?;
        let len = header.buffer_bytes();
        out.resize(len as usize, 0);
        self.file.read_exact_at(out, HEADER_BYTES + u64::from(buffer) * len)?;
        Ok(header)
    }
}

/// Writes frames (the program side, for Rust CPU programs).
pub struct FrameWriter {
    file: File,
    header: FrameHeader,
    next: u32,
}

impl FrameWriter {
    /// Creates (or resets) the frame file for `width` x `height` frames.
    pub fn create(path: &Path, width: u32, height: u32) -> Result<Self, FrameError> {
        let header = FrameHeader { width, height };
        FrameHeader::decode(&header.encode())?;
        let file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)?;
        file.set_len(HEADER_BYTES + header.buffer_bytes() * u64::from(BUFFERS))?;
        file.write_all_at(&header.encode(), 0)?;
        Ok(Self { file, header, next: 0 })
    }

    pub fn size(&self) -> (u32, u32) {
        (self.header.width, self.header.height)
    }

    /// Writes one RGBA8 frame into the back buffer and returns the message
    /// to print. `rgba` must be `width * height * 4` bytes.
    pub fn write(&mut self, rgba: &[u8]) -> Result<crate::protocol::FromProgram, FrameError> {
        let len = self.header.buffer_bytes();
        assert_eq!(rgba.len() as u64, len, "frame must be width * height * 4 bytes");
        let buffer = self.next;
        self.file.write_all_at(rgba, HEADER_BYTES + u64::from(buffer) * len)?;
        self.next = (self.next + 1) % BUFFERS;
        Ok(crate::protocol::FromProgram::Frame { generation: 0, buffer })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn written_frames_read_back_from_the_buffer_named() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("frames");
        let mut writer = FrameWriter::create(&path, 2, 1).unwrap();
        let first = writer.write(&[1, 2, 3, 4, 5, 6, 7, 8]).unwrap();
        let second = writer.write(&[9, 9, 9, 9, 8, 8, 8, 8]).unwrap();
        assert_eq!(
            first,
            crate::protocol::FromProgram::Frame {
                generation: 0,
                buffer: 0
            }
        );
        assert_eq!(
            second,
            crate::protocol::FromProgram::Frame {
                generation: 0,
                buffer: 1
            }
        );

        let reader = FrameReader::open(&path).unwrap();
        let mut out = Vec::new();
        assert_eq!(reader.read(0, &mut out).unwrap(), FrameHeader { width: 2, height: 1 });
        assert_eq!(out, [1, 2, 3, 4, 5, 6, 7, 8]);
        reader.read(1, &mut out).unwrap();
        assert_eq!(out, [9, 9, 9, 9, 8, 8, 8, 8]);
        assert!(matches!(reader.read(2, &mut out), Err(FrameError::BadBuffer(2))));
    }

    #[test]
    fn a_resized_writer_rewrites_the_header() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("frames");
        FrameWriter::create(&path, 4, 4).unwrap();
        FrameWriter::create(&path, 3, 2).unwrap();
        assert_eq!(
            FrameReader::open(&path).unwrap().header().unwrap(),
            FrameHeader { width: 3, height: 2 }
        );
    }

    #[test]
    fn garbage_is_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("frames");
        std::fs::write(&path, [0u8; 64]).unwrap();
        assert!(matches!(
            FrameReader::open(&path).unwrap().header(),
            Err(FrameError::BadHeader)
        ));
    }
}
