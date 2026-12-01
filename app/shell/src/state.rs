//! State shared by the commands, the compositor and the protocol handler.
//!
//! Output state lives in [`Slot`]s: slot 0 is the algorithm screen's output
//! pane, slot 1 the second pane of a side-by-side comparison. Each slot has
//! its own native layer, compositor content, request numbering, program and
//! shared surfaces.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};

use serde::{Deserialize, Serialize};
use simlab_core::Library;
use simlab_core::watch::LibraryWatcher;
use ts_rs::TS;

use simlab::rendezvous::SurfaceGrant;

use crate::compositor::CompositorHandle;
use crate::events::OutputStatus;
use crate::program::ProgramHost;

/// The output pane's rectangle as the interface laid it out.
///
/// CSS pixels from the top-left of the page viewport (one CSS pixel is one
/// AppKit point at zoom 1); `scale` is `window.devicePixelRatio`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PaneRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub scale: f64,
}

impl PaneRect {
    /// The pane's size in device pixels.
    pub fn pixel_size(&self) -> (u32, u32) {
        (
            (self.width * self.scale).round().max(0.0) as u32,
            (self.height * self.scale).round().max(0.0) as u32,
        )
    }
}

/// Which algorithm an output pane is running.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenAlgorithm {
    pub experiment: String,
    pub algorithm: String,
}

/// Output panes: the algorithm screen's, and a comparison's second one.
pub const SLOTS: usize = 2;

/// One output pane's state.
pub struct Slot {
    pub pane: Mutex<Option<PaneRect>>,
    pub open: Mutex<Option<OpenAlgorithm>>,
    /// Numbers every open/close request. Opens run on worker threads, so a
    /// slow compile could finish after a newer request; the compositor only
    /// acts on the request whose number is current.
    pub request: Arc<AtomicU64>,
    /// The output status last sent to the interface.
    pub last_status: Mutex<Option<OutputStatus>>,
    /// The running native program, if one is open.
    pub program: Mutex<Option<ProgramHost>>,
    /// The shared surfaces the rendezvous hands to the program.
    pub grant: Arc<Mutex<Option<SurfaceGrant>>>,
    /// This slot's rendezvous bootstrap name, once it is registered.
    pub rendezvous_service: OnceLock<String>,
}

impl Slot {
    fn new() -> Self {
        Self {
            pane: Mutex::new(None),
            open: Mutex::new(None),
            request: Arc::new(AtomicU64::new(0)),
            last_status: Mutex::new(None),
            program: Mutex::new(None),
            grant: Arc::new(Mutex::new(None)),
            rendezvous_service: OnceLock::new(),
        }
    }

    /// Takes the next request number, making all earlier ones stale.
    pub fn next_request(&self) -> u64 {
        self.request.fetch_add(1, Ordering::SeqCst) + 1
    }

    /// Whether `request` is still this slot's newest.
    pub fn is_current(&self, request: u64) -> bool {
        self.request.load(Ordering::SeqCst) == request
    }

    /// Stops the running program, if any, without blocking the caller.
    pub fn stop_program(&self) {
        if let Some(host) = self.program.lock().unwrap().take() {
            std::thread::spawn(move || drop(host));
        }
    }
}

pub struct AppState {
    pub experiments_root: PathBuf,
    /// The scanned library; `Err` holds why it could not be read.
    pub library: RwLock<Result<Library, String>>,
    pub compositor: OnceLock<CompositorHandle>,
    pub slots: [Slot; SLOTS],
    /// Watches the experiments folder while the app runs.
    pub watcher: Mutex<Option<LibraryWatcher>>,
    generation: AtomicU32,
}

impl AppState {
    pub fn new(experiments_root: PathBuf) -> Self {
        let library = Library::scan(&experiments_root).map_err(|e| e.to_string());
        Self {
            experiments_root,
            library: RwLock::new(library),
            compositor: OnceLock::new(),
            slots: std::array::from_fn(|_| Slot::new()),
            watcher: Mutex::new(None),
            generation: AtomicU32::new(0),
        }
    }

    /// The slot with this index; out-of-range indices are the main pane.
    pub fn slot(&self, slot: usize) -> &Slot {
        self.slots.get(slot).unwrap_or(&self.slots[0])
    }

    /// Numbers shared-surface generations, app-wide (both slots).
    pub fn next_generation(&self) -> u32 {
        crate::program::next_generation(&self.generation)
    }

    /// Re-reads the experiments folder.
    pub fn rescan(&self) {
        *self.library.write().unwrap() = Library::scan(&self.experiments_root).map_err(|e| e.to_string());
    }
}

/// The repository the app was built from (the app runs from a checkout).
fn repo() -> PathBuf {
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    repo.canonicalize().unwrap_or(repo)
}

/// Where the library lives: `SIMLAB_EXPERIMENTS`, else the repository's
/// `experiments/` folder (the binary is run from the repository during
/// development).
pub fn experiments_root() -> PathBuf {
    if let Some(path) = std::env::var_os("SIMLAB_EXPERIMENTS") {
        return PathBuf::from(path);
    }
    repo().join("experiments")
}

/// The SDKs new native algorithms depend on (`sdk/rust`, `sdk/python`).
pub fn sdk_root() -> PathBuf {
    repo().join("sdk")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_are_numbered_in_order_per_slot() {
        let state = AppState::new(PathBuf::from("/nope"));
        assert_eq!(state.slot(0).next_request(), 1);
        assert_eq!(state.slot(0).next_request(), 2);
        assert!(state.slot(0).is_current(2) && !state.slot(0).is_current(1));
        // The comparison pane counts on its own.
        assert_eq!(state.slot(1).next_request(), 1);
        assert_eq!(state.slot(0).request.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn missing_library_is_reported_not_fatal() {
        let state = AppState::new(PathBuf::from("/nope/not/here"));
        assert!(state.library.read().unwrap().as_ref().is_err());
    }
}
