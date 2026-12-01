//! State shared between the IPC commands, the compositor thread, the program
//! host and the self-check. Everything here is cheap to lock and never held
//! across a frame.

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use p0_shared::protocol::PointerKind;
use p0_shared::rendezvous::SurfaceGrant;
use serde::{Deserialize, Serialize};

use crate::program::ProgramHost;

/// What the output pane shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    /// The app's own WGSL shader, drawn by the compositor.
    Shader,
    /// The shared IOSurface the separate renderer process draws into.
    Process,
}

/// The output pane's rectangle as the web UI laid it out.
///
/// Units are CSS pixels, which equal AppKit points at page zoom 1; the origin
/// is the top-left of the web view.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PaneRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// `window.devicePixelRatio`: pixels per point.
    pub scale: f64,
}

impl PaneRect {
    /// The pane's size in physical pixels.
    pub fn pixel_size(&self) -> (u32, u32) {
        (
            (self.width * self.scale).round().max(0.0) as u32,
            (self.height * self.scale).round().max(0.0) as u32,
        )
    }
}

/// Latest pane rect plus a counter, so waiters can tell a fresh report apart.
#[derive(Debug, Default, Clone, Copy)]
pub struct PaneReport {
    pub rect: Option<PaneRect>,
    pub seq: u64,
}

/// Pointer state for the app's own shader, in drawable pixels.
#[derive(Debug, Clone, Copy)]
pub struct PointerState {
    pub x: f32,
    pub y: f32,
    pub pressed: bool,
    pub inside: bool,
}

impl Default for PointerState {
    fn default() -> Self {
        Self {
            x: -1.0,
            y: -1.0,
            pressed: false,
            inside: false,
        }
    }
}

/// The last pointer event the renderer process acknowledged.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct PointerAck {
    pub kind: PointerKind,
    pub x: f32,
    pub y: f32,
}

#[derive(Default)]
pub struct Stats {
    /// Frames the compositor has presented.
    pub frames: AtomicU64,
    /// Generation of the shared surface the compositor last drew (0 = none).
    pub shown_generation: AtomicU32,
    /// Frame counter the renderer last reported.
    pub child_frames: AtomicU64,
    pub child_alive: AtomicBool,
    pub pointer_acks: AtomicU64,
}

pub struct AppState {
    pub pane: Mutex<PaneReport>,
    pub source: Mutex<Source>,
    pub pointer: Mutex<PointerState>,
    /// The shared surface the renderer has adopted, and so the one to show.
    pub display: Mutex<Option<SurfaceGrant>>,
    pub last_ack: Mutex<Option<PointerAck>>,
    pub stats: Stats,
    pub host: OnceLock<ProgramHost>,
    /// Pending requests for a copy of the next output frame (self-check).
    pub capture_requests: Mutex<Vec<std::sync::mpsc::Sender<crate::capture::Image>>>,
    /// What the UI said about its own styling (for the self-check).
    pub ui_report: Mutex<Option<crate::UiReport>>,
    pub quitting: AtomicBool,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            pane: Mutex::new(PaneReport::default()),
            source: Mutex::new(Source::Shader),
            pointer: Mutex::new(PointerState::default()),
            display: Mutex::new(None),
            last_ack: Mutex::new(None),
            stats: Stats::default(),
            host: OnceLock::new(),
            capture_requests: Mutex::new(Vec::new()),
            ui_report: Mutex::new(None),
            quitting: AtomicBool::new(false),
        }
    }

    pub fn pane_rect(&self) -> Option<PaneRect> {
        self.pane.lock().unwrap().rect
    }

    pub fn source(&self) -> Source {
        *self.source.lock().unwrap()
    }

    pub fn is_quitting(&self) -> bool {
        self.quitting.load(Ordering::Relaxed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pixel_size_rounds_points_times_scale() {
        let rect = PaneRect {
            x: 0.0,
            y: 0.0,
            width: 640.5,
            height: 400.0,
            scale: 2.0,
        };
        assert_eq!(rect.pixel_size(), (1281, 800));
    }

    #[test]
    fn negative_sizes_clamp_to_zero() {
        let rect = PaneRect {
            x: 0.0,
            y: 0.0,
            width: -3.0,
            height: 10.0,
            scale: 1.0,
        };
        assert_eq!(rect.pixel_size(), (0, 10));
    }

    #[test]
    fn source_uses_snake_case_on_the_wire() {
        assert_eq!(serde_json::to_string(&Source::Process).unwrap(), r#""process""#);
        assert_eq!(serde_json::from_str::<Source>(r#""shader""#).unwrap(), Source::Shader);
    }
}
