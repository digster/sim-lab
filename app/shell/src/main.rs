//! Sim Lab desktop app.
//!
//! A Tauri window whose web-built interface (`app/ui`) leaves the output
//! pane transparent. Under the web view sits a `CAMetalLayer`
//! ([`native_layer`]) that the [`compositor`] thread draws into. The
//! interface talks to the core through the [`commands`]; the core answers
//! with [`events`] (console lines, output status). Thumbnails are served to
//! the interface over the `lab://` scheme.
//!
//! `SIMLAB_SMOKE=1` runs a self-check of the native output pane (see
//! [`smoke`]).
//!
//! Development: run the Vite dev server (`pnpm dev` in `app/ui`), then
//! `cargo run -p simlab-app`. See `scripts/dev.sh`.

mod commands;
mod compositor;
mod events;
mod native_layer;
mod program;
mod protocol;
mod smoke;
mod state;
mod thumbnail;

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

/// Registers the bootstrap name native programs fetch shared surfaces from,
/// and answers requests with the current grant for the app's lifetime.
fn start_rendezvous(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    let name = simlab::rendezvous::service_name_for_pid(std::process::id());
    match simlab::rendezvous::RendezvousServer::check_in(&name) {
        Ok(server) => {
            let _ = state.rendezvous_service.set(name);
            let grant = state.grant.clone();
            std::thread::Builder::new()
                .name("rendezvous".into())
                .spawn(move || server.serve(|| grant.lock().unwrap().clone(), |_| {}))
                .expect("spawn rendezvous thread");
        }
        Err(error) => tracing::error!(%error, "native programs cannot share surfaces"),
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
            commands::set_params,
            commands::set_paused,
            commands::restart,
            commands::capture_thumbnail,
            commands::layer_report,
        ])
        .setup(|app| {
            let window = app.get_webview_window("main").ok_or("main window missing")?;
            let handle = app.handle().clone();
            start_rendezvous(app.handle());
            // Put the Metal layer under the web view, then start drawing.
            window.with_webview(move |webview| {
                let mtm = MainThreadMarker::new().expect("with_webview runs on the main thread");
                match NativeLayer::install(webview.inner(), mtm) {
                    Ok(layer) => {
                        let state = handle.state::<AppState>();
                        let compositor = compositor::spawn(handle.clone(), layer, state.request.clone());
                        let _ = state.compositor.set(compositor);
                    }
                    Err(error) => tracing::error!(%error, "could not install the native output layer"),
                }
            })?;
            if smoke::enabled() {
                smoke::spawn(app.handle().clone());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build the Tauri app");

    app.run(|_, _| {});
}
