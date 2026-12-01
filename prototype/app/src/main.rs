//! `p0-app`: the desktop-shell half of the P0 prototype.
//!
//! A Tauri window whose web-built interface leaves the output pane
//! transparent. Under the web view sits a `CAMetalLayer` (see
//! [`native_layer`]) that the [`compositor`] thread fills with either the app's
//! own shader or the IOSurface a separate process renders into
//! ([`program`]). The web UI reports the pane's rectangle and forwards pointer
//! input through the commands below.
//!
//! Run `P0_SELFTEST=1` to have [`selftest`] check the four P0 criteria.

mod capture;
mod compositor;
mod native_layer;
mod program;
mod selftest;
mod state;

use std::sync::Arc;
use std::sync::atomic::Ordering;

use objc2::MainThreadMarker;
use p0_shared::protocol::{PointerKind, ToProgram};
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};
use tracing_subscriber::EnvFilter;

use crate::native_layer::NativeLayer;
use crate::program::ProgramHost;
use crate::state::{AppState, PaneRect, PointerAck, Source};

/// A pointer event from the output pane, in CSS pixels relative to the pane.
#[derive(Debug, Deserialize)]
struct PointerEvent {
    kind: PointerKind,
    x: f64,
    y: f64,
    buttons: u32,
}

/// What the UI reports about itself once, for the self-check.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiReport {
    pub pane_background: String,
    pub body_background: String,
    /// `innerWidth` / `innerHeight`: the page's viewport in CSS px.
    pub viewport: [f64; 2],
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    source: Source,
    frames: u64,
    shown_generation: u32,
    pane_pixels: Option<(u32, u32)>,
    surface_pixels: Option<(u32, u32)>,
    surface_generation: Option<u32>,
    child_pid: Option<u32>,
    child_alive: bool,
    child_frames: u64,
    pointer_acks: u64,
    last_ack: Option<PointerAck>,
}

/// The UI laid out the pane at `rect`: move the native layer under it and
/// resize the shared surface to match.
#[tauri::command]
fn pane_rect(app: tauri::AppHandle, state: State<'_, Arc<AppState>>, rect: PaneRect) {
    {
        let mut pane = state.pane.lock().unwrap();
        pane.rect = Some(rect);
        pane.seq += 1;
    }
    let _ = app.run_on_main_thread(move || {
        native_layer::with_layer(|layer| layer.set_frame(&rect));
    });
    if let Some(host) = state.host.get() {
        host.request_size(rect.pixel_size());
    }
}

/// Pointer input over the pane goes to both consumers: the app's shader
/// (drawable pixels) and the renderer process (its surface's pixels).
#[tauri::command]
fn pointer(state: State<'_, Arc<AppState>>, event: PointerEvent) {
    let Some(rect) = state.pane_rect() else { return };
    if rect.width <= 0.0 || rect.height <= 0.0 {
        return;
    }
    {
        let mut pointer = state.pointer.lock().unwrap();
        pointer.x = (event.x * rect.scale) as f32;
        pointer.y = (event.y * rect.scale) as f32;
        pointer.pressed = event.buttons & 1 != 0;
        pointer.inside = event.kind != PointerKind::Leave;
    }
    if let Some(host) = state.host.get() {
        let (width, height) = host.surface_size();
        host.send(&ToProgram::Pointer {
            kind: event.kind,
            x: (event.x / rect.width * f64::from(width)) as f32,
            y: (event.y / rect.height * f64::from(height)) as f32,
            buttons: event.buttons,
        });
    }
}

#[tauri::command]
fn set_source(state: State<'_, Arc<AppState>>, source: Source) {
    *state.source.lock().unwrap() = source;
    tracing::info!(?source, "output source changed");
}

#[tauri::command]
fn ui_report(state: State<'_, Arc<AppState>>, report: UiReport) {
    tracing::debug!(?report, "ui report");
    *state.ui_report.lock().unwrap() = Some(report);
}

#[tauri::command]
fn status(state: State<'_, Arc<AppState>>) -> Status {
    let host = state.host.get();
    Status {
        source: state.source(),
        frames: state.stats.frames.load(Ordering::Relaxed),
        shown_generation: state.stats.shown_generation.load(Ordering::Relaxed),
        pane_pixels: state.pane_rect().map(|rect| rect.pixel_size()),
        surface_pixels: host.map(ProgramHost::surface_size),
        surface_generation: host.map(ProgramHost::surface_generation),
        child_pid: host.map(ProgramHost::child_pid),
        child_alive: state.stats.child_alive.load(Ordering::Relaxed),
        child_frames: state.stats.child_frames.load(Ordering::Relaxed),
        pointer_acks: state.stats.pointer_acks.load(Ordering::Relaxed),
        last_ack: *state.last_ack.lock().unwrap(),
    }
}

fn init_tracing() {
    // `RUST_LOG` overrides; wgpu's `log` output is bridged in by default.
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,wgpu_core=warn,wgpu_hal=warn")),
        )
        .with_target(true)
        .init();
}

fn main() {
    init_tracing();
    let state = Arc::new(AppState::new());
    let setup_state = Arc::clone(&state);

    let app = tauri::Builder::default()
        .manage(Arc::clone(&state))
        .invoke_handler(tauri::generate_handler![pane_rect, pointer, set_source, ui_report, status])
        .setup(move |app| {
            let state = setup_state;
            let window = app.get_webview_window("main").ok_or("main window missing")?;

            // Put the Metal layer under the web view, then start drawing.
            let compositor_state = Arc::clone(&state);
            window.with_webview(move |webview| {
                let mtm = MainThreadMarker::new().expect("with_webview runs on the main thread");
                match NativeLayer::install(webview.inner(), mtm) {
                    Ok(layer) => compositor::spawn(compositor_state, layer),
                    Err(error) => tracing::error!(%error, "could not install the native layer"),
                }
            })?;

            // Start the separate renderer with a placeholder-sized surface; the
            // first pane report resizes it.
            match ProgramHost::start(Arc::clone(&state), program::renderer_path(), (960, 600)) {
                Ok(host) => {
                    let _ = state.host.set(host);
                }
                Err(error) => tracing::error!(%error, "renderer not started"),
            }

            if selftest::enabled() {
                selftest::spawn(app.handle().clone(), Arc::clone(&state));
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build the Tauri app");

    app.run(move |_handle, event| {
        if let tauri::RunEvent::Exit = event {
            state.quitting.store(true, Ordering::Relaxed);
            if let Some(host) = state.host.get() {
                host.shutdown();
            }
        }
    });
}
