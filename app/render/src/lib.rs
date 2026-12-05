//! Sim Lab's GPU work that does not need a window.
//!
//! - [`shader`]: the `shader` runtime (compile GLSL/WGSL with a prelude,
//!   draw full screen or as a grid mesh).
//! - [`blit`]: draw a texture (shared surface, frames, image) into the pane.
//! - [`image`], [`offscreen`]: read results back for thumbnails, snapshots
//!   and tests; [`snapshot`] renders a library algorithm off-screen.
//! - [`grabber`]: read frames back without stalling, for recording.
//!
//! Everything draws into targets of [`COLOR_FORMAT`], the format of the
//! app's `CAMetalLayer` and of shared surfaces. Shaders write
//! display-ready (sRGB-encoded) values, as ShaderToy does.

pub mod blit;
pub mod frame;
pub mod grabber;
pub mod image;
pub mod mesh;
pub mod offscreen;
pub mod params;
pub mod prelude;
pub mod shader;
pub mod snapshot;
pub mod textures;

pub use blit::{BlitPass, BlitSource, Fit};
pub use frame::{FrameInputs, Keys, OrbitCamera, PlaneView, Pointer, key_code};
pub use grabber::{FrameGrabber, GrabbedFrame};
pub use image::Image;
pub use offscreen::OffscreenTarget;
pub use shader::{CompileError, ShaderAlgorithm, SourceText};

/// The pixel format of every target the app draws into.
pub const COLOR_FORMAT: wgpu::TextureFormat = simlab::TEXTURE_FORMAT;
