//! The shared GPU surface: an IOSurface wrapped as a wgpu texture.
//!
//! An IOSurface is a block of GPU-accessible memory that macOS can map into
//! several processes at once. Both the app and the renderer wrap the *same*
//! IOSurface in a Metal texture, then hand that texture to wgpu through its
//! hal escape hatch. No pixels are copied between processes.

use objc2_core_foundation::{CFDictionary, CFNumber, CFRetained, CFString};
use objc2_io_surface::{
    IOSurfaceLockOptions, IOSurfaceRef, kIOSurfaceBytesPerElement, kIOSurfaceHeight, kIOSurfacePixelFormat,
    kIOSurfaceWidth,
};
use objc2_metal::{MTLDevice, MTLPixelFormat, MTLStorageMode, MTLTextureDescriptor, MTLTextureType, MTLTextureUsage};

/// The surface's pixel layout: 8-bit BGRA, the native Metal swapchain order.
/// Values are written "display-ready" (no sRGB conversion on either side),
/// the same convention as the app's own shaders.
pub const TEXTURE_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Bgra8Unorm;

/// FourCC `'BGRA'`, the IOSurface pixel format matching [`TEXTURE_FORMAT`].
const PIXEL_FORMAT_BGRA: i32 = i32::from_be_bytes(*b"BGRA");
const BYTES_PER_PIXEL: i32 = 4;

#[derive(Debug, thiserror::Error)]
pub enum SurfaceError {
    #[error("IOSurfaceCreate failed for a {width}x{height} surface")]
    Create { width: u32, height: u32 },
    #[error("surface size must be non-zero, got {width}x{height}")]
    EmptySize { width: u32, height: u32 },
    #[error("IOSurfaceLookupFromMachPort returned nothing for port {0}")]
    Lookup(u32),
    #[error("the wgpu device is not running on the Metal backend")]
    NotMetal,
    #[error("Metal could not wrap the IOSurface in a texture")]
    Texture,
}

/// An IOSurface both processes can render into or sample from.
///
/// Cloning is cheap: it retains the same underlying IOSurface.
#[derive(Clone)]
pub struct SharedSurface {
    raw: CFRetained<IOSurfaceRef>,
}

// SAFETY: IOSurfaceRef is a CoreFoundation object documented as thread-safe;
// retain/release are atomic and the accessors used here only read immutable
// properties (size, id). Pixel access goes through Metal, which does its own
// synchronisation.
unsafe impl Send for SharedSurface {}
unsafe impl Sync for SharedSurface {}

impl std::fmt::Debug for SharedSurface {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SharedSurface")
            .field("id", &self.id())
            .field("width", &self.width())
            .field("height", &self.height())
            .finish()
    }
}

impl SharedSurface {
    /// Allocates a new BGRA surface of `width` x `height` pixels.
    pub fn new(width: u32, height: u32) -> Result<Self, SurfaceError> {
        if width == 0 || height == 0 {
            return Err(SurfaceError::EmptySize { width, height });
        }
        let to_i32 = |v: u32| i32::try_from(v).map_err(|_| SurfaceError::Create { width, height });

        // SAFETY: the `kIOSurface*` statics are immutable CFString constants
        // exported by IOSurface.framework.
        let keys: [&CFString; 4] = unsafe {
            [
                kIOSurfaceWidth,
                kIOSurfaceHeight,
                kIOSurfaceBytesPerElement,
                kIOSurfacePixelFormat,
            ]
        };
        let values = [
            CFNumber::new_i32(to_i32(width)?),
            CFNumber::new_i32(to_i32(height)?),
            CFNumber::new_i32(BYTES_PER_PIXEL),
            CFNumber::new_i32(PIXEL_FORMAT_BGRA),
        ];
        let value_refs: Vec<&CFNumber> = values.iter().map(|v| &**v).collect();
        let properties = CFDictionary::from_slices(&keys, &value_refs);

        // SAFETY: every key maps to a CFNumber, which is what IOSurfaceCreate
        // expects for these properties.
        let raw = unsafe { IOSurfaceRef::new(properties.as_opaque()) }.ok_or(SurfaceError::Create { width, height })?;
        Ok(Self { raw })
    }

    /// Opens a surface from a Mach send right received from another process.
    /// The caller keeps ownership of `port` and should deallocate it afterwards.
    pub fn from_mach_port(port: u32) -> Result<Self, SurfaceError> {
        IOSurfaceRef::lookup_from_mach_port(port)
            .map(|raw| Self { raw })
            .ok_or(SurfaceError::Lookup(port))
    }

    /// Creates a new Mach send right for this surface. Sending it to another
    /// process (with `MACH_MSG_TYPE_MOVE_SEND`) lets that process open it.
    pub fn create_mach_port(&self) -> u32 {
        self.raw.create_mach_port()
    }

    /// The system-wide surface id. Two handles with the same id are the same
    /// memory, which is how the tests confirm a round trip.
    pub fn id(&self) -> u32 {
        self.raw.id()
    }

    pub fn width(&self) -> u32 {
        self.raw.width() as u32
    }

    pub fn height(&self) -> u32 {
        self.raw.height() as u32
    }

    /// Reads one pixel on the CPU as `[b, g, r, a]`. Slow; used by tests and
    /// the P0 self-check to confirm another process really wrote the pixels.
    pub fn read_pixel(&self, x: u32, y: u32) -> Option<[u8; 4]> {
        if x >= self.width() || y >= self.height() {
            return None;
        }
        // SAFETY: a read-only lock maps the surface for CPU access until the
        // matching unlock; the offset is inside the allocation because x and
        // y were bounds-checked and the row stride comes from the surface.
        unsafe {
            if self.raw.lock(IOSurfaceLockOptions::ReadOnly, std::ptr::null_mut()) != 0 {
                return None;
            }
            let base = self.raw.base_address().as_ptr().cast::<u8>();
            let offset = y as usize * self.raw.bytes_per_row() + x as usize * BYTES_PER_PIXEL as usize;
            let mut pixel = [0u8; 4];
            std::ptr::copy_nonoverlapping(base.add(offset), pixel.as_mut_ptr(), 4);
            self.raw.unlock(IOSurfaceLockOptions::ReadOnly, std::ptr::null_mut());
            Some(pixel)
        }
    }

    /// Wraps the surface as a wgpu texture on `device`, which must use Metal.
    ///
    /// `usage` decides the Metal usage flags: the renderer asks for
    /// `RENDER_ATTACHMENT`, the app for `TEXTURE_BINDING`.
    pub fn create_texture(
        &self,
        device: &wgpu::Device,
        usage: wgpu::TextureUsages,
        label: &str,
    ) -> Result<wgpu::Texture, SurfaceError> {
        let (width, height) = (self.width(), self.height());

        let mut mtl_usage = MTLTextureUsage::empty();
        if usage.contains(wgpu::TextureUsages::TEXTURE_BINDING) {
            mtl_usage |= MTLTextureUsage::ShaderRead;
        }
        if usage.contains(wgpu::TextureUsages::RENDER_ATTACHMENT) {
            mtl_usage |= MTLTextureUsage::RenderTarget;
        }

        // Step 1: a Metal texture backed by the IOSurface's memory.
        let hal_texture = {
            // SAFETY: we only read the raw MTLDevice to create a texture on it;
            // the guard is dropped before wgpu sees the device again.
            let hal_device = unsafe { device.as_hal::<wgpu::hal::api::Metal>() }.ok_or(SurfaceError::NotMetal)?;

            // SAFETY: plain descriptor construction with valid arguments.
            let descriptor = unsafe {
                MTLTextureDescriptor::texture2DDescriptorWithPixelFormat_width_height_mipmapped(
                    MTLPixelFormat::BGRA8Unorm,
                    width as usize,
                    height as usize,
                    false,
                )
            };
            descriptor.setUsage(mtl_usage);
            // Apple-silicon GPUs share memory with the CPU, so IOSurface-backed
            // textures use shared storage.
            descriptor.setStorageMode(MTLStorageMode::Shared);

            let raw = hal_device
                .raw_device()
                .newTextureWithDescriptor_iosurface_plane(&descriptor, &self.raw, 0)
                .ok_or(SurfaceError::Texture)?;

            // SAFETY: `raw` was created on this device with exactly the
            // format, type and size passed here.
            unsafe {
                wgpu::hal::metal::Device::texture_from_raw(
                    raw,
                    TEXTURE_FORMAT,
                    MTLTextureType::Type2D,
                    1,
                    1,
                    wgpu::hal::CopyExtent {
                        width,
                        height,
                        depth: 1,
                    },
                    None,
                )
            }
        };

        // Step 2: hand it to wgpu. Textures created this way are treated as
        // initialised, so wgpu never clears the other process's pixels.
        let descriptor = wgpu::TextureDescriptor {
            label: Some(label),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: TEXTURE_FORMAT,
            usage,
            view_formats: &[],
        };
        // SAFETY: the hal texture belongs to this device, matches the
        // descriptor, and holds valid (if arbitrary) pixels.
        let texture = unsafe {
            device.create_texture_from_hal::<wgpu::hal::api::Metal>(
                hal_texture,
                &descriptor,
                wgpu::TextureUses::UNINITIALIZED,
            )
        };
        Ok(texture)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_surface_with_requested_size() {
        let surface = SharedSurface::new(320, 200).expect("surface");
        assert_eq!((surface.width(), surface.height()), (320, 200));
        assert_ne!(surface.id(), 0);
    }

    #[test]
    fn rejects_empty_size() {
        assert!(matches!(SharedSurface::new(0, 10), Err(SurfaceError::EmptySize { .. })));
    }

    /// wgpu renders into the IOSurface; the CPU then sees those exact bytes.
    /// This is the path the separate renderer uses.
    #[test]
    fn gpu_writes_land_in_iosurface_memory() {
        let gpu = crate::gpu::Gpu::new_headless("test").expect("metal device");
        let surface = SharedSurface::new(8, 8).expect("surface");
        let texture = surface
            .create_texture(&gpu.device, wgpu::TextureUsages::RENDER_ATTACHMENT, "test target")
            .expect("texture");
        let view = texture.create_view(&wgpu::TextureViewDescriptor::default());

        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("clear"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    // r=1.0, g=0.5, b=0.0: easy to spot in BGRA order.
                    load: wgpu::LoadOp::Clear(wgpu::Color {
                        r: 1.0,
                        g: 0.5,
                        b: 0.0,
                        a: 1.0,
                    }),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        gpu.queue.submit([encoder.finish()]);
        gpu.device
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("gpu finished");

        let [b, g, r, a] = surface.read_pixel(3, 5).expect("pixel");
        assert_eq!((b, r, a), (0, 255, 255));
        assert!((127..=128).contains(&g), "green was {g}");
        assert_eq!(surface.read_pixel(8, 0), None);
    }

    #[test]
    fn mach_port_round_trip_opens_same_surface() {
        let surface = SharedSurface::new(16, 16).expect("surface");
        let port = surface.create_mach_port();
        assert_ne!(port, 0);
        let reopened = SharedSurface::from_mach_port(port).expect("lookup");
        assert_eq!(reopened.id(), surface.id());
        crate::rendezvous::deallocate_port(port);
    }
}
