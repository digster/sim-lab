//! Sim Lab desktop app.
//!
//! A Tauri window whose web-built interface (`app/ui`) leaves the output
//! pane transparent. Under the web view sits a `CAMetalLayer`
//! ([`native_layer`]) that the [`compositor`] thread draws into. The
//! interface talks to the core through the [`commands`]; the core answers
//! with [`events`] (console lines, output status, library changes,
//! recording state). Thumbnails are served to the interface over the
//! `lab://` scheme. A watcher on the experiments folder rescans the library
//! when files change ([`start_watcher`]).
//!
//! `SIMLAB_SMOKE=1` runs a self-check of the native output pane (see
//! [`smoke`]).
//!
//! Development: run the Vite dev server (`pnpm dev` in `app/ui`), then
//! `cargo run -p simlab-app`. See `scripts/dev.sh`.

mod captures;
mod commands;
mod compositor;
mod events;
mod native_layer;
mod program;
mod protocol;
mod smoke;
mod state;
mod thumbnail;
mod tour;

use objc2::MainThreadMarker;
use tauri::Manager;
use tracing_subscriber::EnvFilter;

use crate::native_layer::NativeLayer;
use crate::state::{AppState, experiments_root};

fn init_tracing() {
    // RUST_LOG overrides; wgpu's own `log` output is bridged in.
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info,wgpu_core=warn,wgpu_hal=warn,naga=warn")),
        )
        .init();
}

/// Registers the bootstrap names native programs fetch shared surfaces
/// from, one per output slot (a comparison runs two programs, each with its
/// own surfaces), and answers requests with that slot's current grant for
/// the app's lifetime.
fn start_rendezvous(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    let base = simlab::rendezvous::service_name_for_pid(std::process::id());
    for (index, slot) in state.slots.iter().enumerate() {
        let name = if index == 0 {
            base.clone()
        } else {
            format!("{base}.{index}")
        };
        match simlab::rendezvous::RendezvousServer::check_in(&name) {
            Ok(server) => {
                let _ = slot.rendezvous_service.set(name);
                let grant = slot.grant.clone();
                std::thread::Builder::new()
                    .name(format!("rendezvous-{index}"))
                    .spawn(move || server.serve(|| grant.lock().unwrap().clone(), |_| {}))
                    .expect("spawn rendezvous thread");
            }
            Err(error) => tracing::error!(%error, slot = index, "native programs cannot share surfaces"),
        }
    }
}

/// Rescans the library whenever the experiments folder changes and tells
/// the interface which algorithms' code changed.
fn start_watcher(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    let handle = app.clone();
    let started = simlab_core::watch::LibraryWatcher::start(
        &state.experiments_root,
        simlab_core::watch::DEFAULT_QUIET,
        move |paths| {
            let state = handle.state::<AppState>();
            state.rescan();
            let affected = match &*state.library.read().unwrap() {
                Ok(library) => library.affected(&paths),
                Err(_) => Vec::new(),
            };
            tracing::info!(
                changed = paths.len(),
                affected = affected.len(),
                "experiments folder changed"
            );
            events::library_changed(
                &handle,
                events::LibraryChanged {
                    paths: paths.iter().map(|p| p.display().to_string()).collect(),
                    affected,
                },
            );
        },
    );
    match started {
        Ok(watcher) => *state.watcher.lock().unwrap() = Some(watcher),
        // Reload still works; only live updates are lost.
        Err(error) => tracing::warn!(%error, "not watching the experiments folder"),
    }
}

fn main() {
    init_tracing();
    let root = experiments_root();
    tracing::info!(experiments = %root.display(), "starting Sim Lab");

    let app = tauri::Builder::default()
        .manage(AppState::new(root))
        .register_uri_scheme_protocol(protocol::SCHEME, protocol::handle)
        .invoke_handler(tauri::generate_handler![
            commands::list_experiments,
            commands::rescan,
            commands::get_experiment,
            commands::get_algorithm,
            commands::open_algorithm,
            commands::close_algorithm,
            commands::pane_rect,
            commands::pointer,
            commands::key,
            commands::set_params,
            commands::set_paused,
            commands::restart,
            commands::capture_thumbnail,
            commands::layer_report,
            commands::save_source,
            commands::list_templates,
            commands::create_experiment,
            commands::create_algorithm,
            commands::create_folder,
            commands::update_folder,
            commands::delete_folder,
            commands::save_snapshot,
            commands::start_recording,
            commands::stop_recording,
            commands::reveal_capture,
            commands::open_external,
            commands::web_status,
            commands::web_console,
        ])
        .setup(|app| {
            let window = app.get_webview_window("main").ok_or("main window missing")?;
            let handle = app.handle().clone();
            start_rendezvous(app.handle());
            start_watcher(app.handle());
            // Put the Metal layer under the web view, then start drawing.
            window.with_webview(move |webview| {
                let mtm = MainThreadMarker::new().expect("with_webview runs on the main thread");
                match NativeLayer::install(webview.inner(), mtm, state::SLOTS) {
                    Ok(layers) => {
                        let state = handle.state::<AppState>();
                        let slots = layers
                            .into_iter()
                            .zip(&state.slots)
                            .map(|(layer, slot)| (layer, slot.request.clone()))
                            .collect();
                        let compositor = compositor::spawn(handle.clone(), slots);
                        let _ = state.compositor.set(compositor);
                    }
                    Err(error) => tracing::error!(%error, "could not install the native output layer"),
                }
            })?;
            if tour::enabled() {
                tour::spawn(app.handle().clone());
            } else if smoke::enabled() {
                smoke::spawn(app.handle().clone());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build the Tauri app");

    app.run(|_, _| {});
}
