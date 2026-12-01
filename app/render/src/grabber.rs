//! Reading frames back from the GPU without waiting for them: for
//! recording video while the display keeps its frame rate.
//!
//! [`read_texture`](crate::image::read_texture) blocks for a GPU round trip,
//! fine for one snapshot but a stall on every frame of a recording. A
//! [`FrameGrabber`] owns a few staging buffers instead: [`grab`] queues a
//! copy and an asynchronous map, and [`collect`] returns the frames whose
//! maps have finished, in the order they were grabbed. When every buffer is
//! still in flight, [`grab`] declines and the caller skips that frame.
//!
//! [`grab`]: FrameGrabber::grab
//! [`collect`]: FrameGrabber::collect

use std::collections::VecDeque;
use std::sync::Arc;
use std::sync::atomic::{AtomicU8, Ordering};

/// A slot's map state, shared with the map callback.
const PENDING: u8 = 0;
const READY: u8 = 1;
const FAILED: u8 = 2;

/// One frame read back: tightly packed rows (no padding), in the texture's
/// own byte order (BGRA for the app's targets), and the time it was grabbed
/// at (whatever clock the caller uses).
#[derive(Debug, Clone)]
pub struct GrabbedFrame {
    pub time: f64,
    pub data: Vec<u8>,
}

struct InFlight {
    slot: usize,
    time: f64,
    state: Arc<AtomicU8>,
}

pub struct FrameGrabber {
    size: (u32, u32),
    padded_row: u32,
    buffers: Vec<wgpu::Buffer>,
    free: Vec<usize>,
    in_flight: VecDeque<InFlight>,
}

impl FrameGrabber {
    /// Readback for textures of `size` (4 bytes per pixel), with `slots`
    /// frames in flight at most.
    pub fn new(device: &wgpu::Device, size: (u32, u32), slots: usize) -> Self {
        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let padded_row = (size.0 * 4).div_ceil(align) * align;
        let buffers: Vec<wgpu::Buffer> = (0..slots.max(1))
            .map(|i| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(&format!("frame grabber {i}")),
                    size: u64::from(padded_row) * u64::from(size.1),
                    usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                    mapped_at_creation: false,
                })
            })
            .collect();
        Self {
            size,
            padded_row,
            free: (0..buffers.len()).rev().collect(),
            buffers,
            in_flight: VecDeque::new(),
        }
    }

    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    /// Frames grabbed but not collected yet.
    pub fn in_flight(&self) -> usize {
        self.in_flight.len()
    }

    /// Queues a copy of `texture` (which must be [`size`](Self::size) and
    /// have `COPY_SRC`) after the work already submitted to `queue`.
    /// Returns false, doing nothing, when every slot is busy.
    pub fn grab(&mut self, queue: &wgpu::Queue, device: &wgpu::Device, texture: &wgpu::Texture, time: f64) -> bool {
        debug_assert_eq!((texture.width(), texture.height()), self.size);
        let Some(slot) = self.free.pop() else {
            return false;
        };
        let buffer = &self.buffers[slot];
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("frame grab"),
        });
        encoder.copy_texture_to_buffer(
            texture.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(self.padded_row),
                    rows_per_image: Some(self.size.1),
                },
            },
            texture.size(),
        );
        queue.submit([encoder.finish()]);

        // The map completes once the copy has run; the callback only flips
        // a flag, `collect` does the reading.
        let state = Arc::new(AtomicU8::new(PENDING));
        let flag = state.clone();
        buffer.slice(..).map_async(wgpu::MapMode::Read, move |result| {
            flag.store(if result.is_ok() { READY } else { FAILED }, Ordering::Release);
        });
        self.in_flight.push_back(InFlight { slot, time, state });
        true
    }

    /// The frames whose copies have finished, oldest first. With `wait`,
    /// blocks until every grabbed frame is back (when stopping).
    pub fn collect(&mut self, device: &wgpu::Device, wait: bool) -> Vec<GrabbedFrame> {
        let poll = if wait && !self.in_flight.is_empty() {
            wgpu::PollType::wait_indefinitely()
        } else {
            wgpu::PollType::Poll
        };
        if let Err(error) = device.poll(poll) {
            tracing::warn!(%error, "polling the GPU for grabbed frames failed");
        }
        let mut frames = Vec::new();
        // In order: stop at the first frame still on its way.
        while let Some(front) = self.in_flight.front() {
            match front.state.load(Ordering::Acquire) {
                PENDING => break,
                state => {
                    let InFlight { slot, time, .. } = self.in_flight.pop_front().expect("front exists");
                    let buffer = &self.buffers[slot];
                    let data = (state == READY)
                        .then(|| buffer.slice(..).get_mapped_range().ok().map(|view| self.unpad(&view)))
                        .flatten();
                    match data {
                        Some(data) => frames.push(GrabbedFrame { time, data }),
                        None => tracing::warn!("a grabbed frame could not be mapped; skipped"),
                    }
                    if state == READY {
                        buffer.unmap();
                    }
                    self.free.push(slot);
                }
            }
        }
        frames
    }

    fn unpad(&self, padded: &[u8]) -> Vec<u8> {
        let row = (self.size.0 * 4) as usize;
        let mut data = Vec::with_capacity(row * self.size.1 as usize);
        for chunk in padded.chunks(self.padded_row as usize).take(self.size.1 as usize) {
            data.extend_from_slice(&chunk[..row]);
        }
        data
    }
}
