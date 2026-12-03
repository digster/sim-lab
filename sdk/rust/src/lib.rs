//! `simlab`: the helper for native Sim Lab programs, also used by the app.
//!
//! A native program (Rust here; C/C++ and Python helpers follow the same
//! contract) draws into a GPU surface the app shares with it. This crate
//! holds the pieces both sides must agree on (proven in the P0 prototype):
//!
//! - [`surface`]: the shared GPU surface (an IOSurface) and how to wrap it as a
//!   `wgpu::Texture` on either side.
//! - [`rendezvous`]: how the surface crosses the process boundary. IOSurfaces
//!   are shared by sending a Mach port; a per-app bootstrap name lets the child
//!   find the app and ask for that port.
//! - [`protocol`]: JSON lines the app writes to the child's stdin (surfaces,
//!   params, pointer input, pause, quit) and the child writes back on stdout
//!   (finished frames).
//! - [`frames`]: the frame file CPU programs write their frames into.
//! - [`program`]: the program side: environment, events, the double-buffered
//!   shared target. Contract: `docs/native-programs.md`.

//!
//! The shared surface, its rendezvous and the program side exist on macOS
//! only. Elsewhere the crate still offers what the app's off-screen code and
//! its GPU tests need ([`gpu`], [`frames`], [`protocol`], [`TEXTURE_FORMAT`]),
//! so those tests run in Linux containers too (on a software Vulkan device).

pub mod frames;
pub mod gpu;
#[cfg(target_os = "macos")]
pub mod program;
pub mod protocol;
#[cfg(target_os = "macos")]
pub mod rendezvous;
#[cfg(target_os = "macos")]
pub mod surface;

#[cfg(target_os = "macos")]
pub use program::{Program, SharedTarget};
#[cfg(target_os = "macos")]
pub use surface::SharedSurface;

/// The pixel layout of shared surfaces and of the app's own render targets:
/// 8-bit BGRA, the native Metal swapchain order. Values are written
/// "display-ready" (no sRGB conversion on either side), the same convention
/// as the app's own shaders.
pub const TEXTURE_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Bgra8Unorm;
