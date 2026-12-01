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
//! - [`protocol`]: JSON lines the app writes to the child's stdin (new surface,
//!   pointer input, quit) and the child writes back on stdout (acknowledgements).

pub mod gpu;
pub mod protocol;
pub mod rendezvous;
pub mod surface;

pub use surface::SharedSurface;

/// Environment variable carrying the bootstrap service name the child uses to
/// fetch the shared surface. Part of the native-program contract in
/// `docs/PLAN.md` section 6.
pub const ENV_SURFACE_SERVICE: &str = "SIMLAB_SURFACE_SERVICE";
