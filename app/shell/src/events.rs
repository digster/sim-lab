//! Events the core pushes to the interface: console lines, output status,
//! library changes and recording state.

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use simlab_core::watch::AlgorithmRef;
use ts_rs::TS;

use crate::state::AppState;

pub const CONSOLE_EVENT: &str = "console";
pub const STATUS_EVENT: &str = "status";
pub const LIBRARY_EVENT: &str = "library-changed";
pub const RECORDING_EVENT: &str = "recording";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Level {
    Info,
    Warn,
    Error,
}

/// One line in the console under the output.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ConsoleLine {
    pub level: Level,
    /// `app`, `shader`, `build` or `program`.
    pub source: String,
    pub text: String,
    /// Milliseconds since the Unix epoch.
    #[ts(type = "number")]
    pub time: u64,
    /// The output pane it belongs to (1: a comparison's second pane).
    pub slot: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum RunState {
    Idle,
    /// A native program's build command is running.
    Building,
    /// A native program with video output is making its first clip.
    Rendering,
    Running,
    Paused,
    /// A native program stopped on its own (see `message`).
    Exited,
    Error,
}

/// The output's state, sent a few times a second while it runs. Web
/// sketches send theirs from the interface (`web_status`).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct OutputStatus {
    pub state: RunState,
    pub fps: f32,
    /// Average GPU-submission time per frame on the compositor thread, ms.
    pub frame_ms: f32,
    pub width: u32,
    pub height: u32,
    /// Why the state is what it is, when that needs saying
    /// ("exited with code 1", "build failed").
    #[ts(optional)]
    pub message: Option<String>,
    /// The output pane it describes (1: a comparison's second pane).
    #[serde(default)]
    pub slot: usize,
}

impl OutputStatus {
    /// A status with no measurements, for state changes.
    pub fn state(slot: usize, state: RunState, message: Option<String>) -> Self {
        Self {
            state,
            fps: 0.0,
            frame_ms: 0.0,
            width: 0,
            height: 0,
            message,
            slot,
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Logs a line and sends it to the interface's console, for the main pane.
pub fn console(app: &AppHandle, level: Level, source: &str, text: impl Into<String>) {
    console_for(app, 0, level, source, text);
}

/// [`console`] for the output pane `slot`.
pub fn console_for(app: &AppHandle, slot: usize, level: Level, source: &str, text: impl Into<String>) {
    let text = text.into();
    match level {
        Level::Info => tracing::info!(source, slot, "{text}"),
        Level::Warn => tracing::warn!(source, slot, "{text}"),
        Level::Error => tracing::error!(source, slot, "{text}"),
    }
    let line = ConsoleLine {
        level,
        source: source.to_owned(),
        text,
        time: now_ms(),
        slot,
    };
    if let Err(error) = app.emit(CONSOLE_EVENT, line) {
        tracing::warn!(%error, "could not emit console line");
    }
}

pub fn status(app: &AppHandle, status: OutputStatus) {
    *app.state::<AppState>().slot(status.slot).last_status.lock().unwrap() = Some(status.clone());
    let _ = app.emit(STATUS_EVENT, status);
}

/// Files changed in the experiments folder; the library is already
/// rescanned when this arrives.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct LibraryChanged {
    /// Changed paths, relative to the experiments folder.
    pub paths: Vec<String>,
    /// Algorithms whose code (listed files or manifest) changed: the open
    /// one re-runs if it is among them.
    pub affected: Vec<AlgorithmRef>,
}

pub fn library_changed(app: &AppHandle, changed: LibraryChanged) {
    let _ = app.emit(LIBRARY_EVENT, changed);
}

/// The recording's state changed.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(tag = "state", rename_all = "camelCase")]
#[ts(export)]
pub enum RecordingEvent {
    Started { width: u32, height: u32 },
    Saved { path: String, seconds: f32 },
    Failed { message: String },
}

pub fn recording(app: &AppHandle, event: RecordingEvent) {
    let _ = app.emit(RECORDING_EVENT, event);
}
