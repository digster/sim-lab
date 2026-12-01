//! Commands the interface calls (`invoke`). Each returns quickly: work that
//! waits on the compositor runs on a blocking worker, never the main thread.

use serde::Serialize;
use simlab_core::library::{AlgorithmDetail, ExperimentDetail, ExperimentSummary, ThumbnailRef};
use simlab_core::params::{ParamValues, defaults, resolve};
use simlab_core::{Runtime, ShaderOptions};
use simlab_render::SourceText;
use tauri::{AppHandle, Manager, State};
use ts_rs::TS;

use crate::compositor::{Command, LoadError, PointerInput};
use crate::events::{self, Level};
use crate::native_layer;
use crate::program::{ProgramHost, StartError};
use crate::state::{AppState, OpenAlgorithm, PaneRect};
use crate::thumbnail;

/// Errors cross to the interface as plain messages.
#[derive(Debug, thiserror::Error)]
pub enum CommandError {
    #[error("{0}")]
    Library(String),
    #[error("no experiment \"{0}\"")]
    NoExperiment(String),
    #[error("no algorithm \"{1}\" in \"{0}\"")]
    NoAlgorithm(String, String),
    #[error("{0}")]
    Failed(String),
}

impl Serialize for CommandError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

type Result<T> = std::result::Result<T, CommandError>;

/// The gallery's data: where the library is, and what is in it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct LibraryOverview {
    pub root: String,
    pub experiments: Vec<ExperimentSummary>,
    /// Why the library could not be read, if it could not.
    #[ts(optional)]
    pub error: Option<String>,
}

/// What happened when an algorithm was opened in the output pane.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct OpenResult {
    pub running: bool,
    /// Shown above the output when it is not running.
    #[ts(optional)]
    pub message: Option<String>,
    /// True when dragging orbits a camera (mesh shaders, or a `[shader]`
    /// camera).
    pub camera: bool,
}

fn with_library<T>(state: &AppState, f: impl FnOnce(&simlab_core::Library) -> Result<T>) -> Result<T> {
    match &*state.library.read().unwrap() {
        Ok(library) => f(library),
        Err(error) => Err(CommandError::Library(error.clone())),
    }
}

#[tauri::command]
pub fn list_experiments(state: State<'_, AppState>) -> LibraryOverview {
    let root = state.experiments_root.display().to_string();
    match &*state.library.read().unwrap() {
        Ok(library) => LibraryOverview {
            root,
            experiments: library.summaries(),
            error: None,
        },
        Err(error) => LibraryOverview {
            root,
            experiments: Vec::new(),
            error: Some(error.clone()),
        },
    }
}

#[tauri::command]
pub fn rescan(state: State<'_, AppState>) -> LibraryOverview {
    state.rescan();
    list_experiments(state)
}

#[tauri::command]
pub fn get_experiment(state: State<'_, AppState>, id: String) -> Result<ExperimentDetail> {
    with_library(&state, |lib| {
        lib.experiment(&id)
            .map(|e| e.detail())
            .ok_or(CommandError::NoExperiment(id.clone()))
    })
}

#[tauri::command]
pub fn get_algorithm(state: State<'_, AppState>, experiment: String, algorithm: String) -> Result<AlgorithmDetail> {
    with_library(&state, |lib| {
        lib.algorithm(&experiment, &algorithm)
            .map(|a| a.detail(&experiment))
            .ok_or(CommandError::NoAlgorithm(experiment.clone(), algorithm.clone()))
    })
}

/// Starts an algorithm in the output pane. Compile errors are a normal
/// outcome (`running: false` plus a console line), not a command error.
#[tauri::command]
pub async fn open_algorithm(app: AppHandle, experiment: String, algorithm: String) -> Result<OpenResult> {
    tauri::async_runtime::spawn_blocking(move || open_blocking(&app, experiment, algorithm))
        .await
        .map_err(|e| CommandError::Failed(e.to_string()))?
}

fn open_blocking(app: &AppHandle, experiment: String, algorithm: String) -> Result<OpenResult> {
    let state = app.state::<AppState>();
    let request = state.next_request();
    // Whatever ran before stops now (in the background).
    state.stop_program();
    // Read what is needed, then let go of the library lock.
    let (manifest, dir, runnable, title, missing_tools) = with_library(&state, |lib| {
        let alg = lib
            .algorithm(&experiment, &algorithm)
            .ok_or(CommandError::NoAlgorithm(experiment.clone(), algorithm.clone()))?;
        Ok((
            alg.manifest.clone(),
            alg.dir.clone(),
            alg.runnable(),
            alg.title().to_owned(),
            alg.missing_tools.clone(),
        ))
    })?;
    *state.open.lock().unwrap() = Some(OpenAlgorithm {
        experiment: experiment.clone(),
        algorithm: algorithm.clone(),
    });
    let compositor = state
        .compositor
        .get()
        .ok_or_else(|| CommandError::Failed("the output pane is not ready".into()))?;

    let Some(manifest) = manifest.filter(|_| runnable) else {
        compositor.send(Command::Clear { request });
        let message = "This algorithm's manifest has errors; fix them to run it.".to_owned();
        events::console(app, Level::Error, "app", format!("{title}: {message}"));
        return Ok(OpenResult {
            running: false,
            message: Some(message),
            camera: false,
        });
    };

    match manifest.runtime {
        Runtime::Shader => {
            let sources: Vec<SourceText> = manifest
                .files
                .iter()
                .filter(|f| simlab_core::manifest::shader_stage(f).is_some())
                .filter_map(|f| {
                    std::fs::read_to_string(dir.join(f))
                        .ok()
                        .map(|text| SourceText { name: f.clone(), text })
                })
                .collect();
            let options = manifest.shader.clone().unwrap_or_else(ShaderOptions::default);
            let values = defaults(&manifest.params);
            let started = std::time::Instant::now();
            match compositor.load_shader(request, sources, manifest.params.clone(), options, values) {
                Ok(mesh) => {
                    // Mesh shaders always orbit; full-screen shaders that set up
                    // a camera in [shader] (ray marchers) orbit too.
                    let camera = mesh || manifest.shader.is_some();
                    events::console(
                        app,
                        Level::Info,
                        "shader",
                        format!(
                            "{title}: compiled {} in {} ms",
                            manifest.files.join(", "),
                            started.elapsed().as_millis()
                        ),
                    );
                    Ok(OpenResult {
                        running: true,
                        message: None,
                        camera,
                    })
                }
                // A newer open or close took over; nothing to report.
                Err(LoadError::Superseded) => Ok(OpenResult {
                    running: false,
                    message: None,
                    camera: false,
                }),
                Err(LoadError::Compile(error)) => {
                    events::console(app, Level::Error, "shader", error.to_string());
                    Ok(OpenResult {
                        running: false,
                        message: Some(format!("Shader did not compile: {error}")),
                        camera: false,
                    })
                }
            }
        }
        Runtime::Native => {
            if let Some(tool) = missing_tools.first() {
                compositor.send(Command::Clear { request });
                let message = format!("`{tool}` is not installed (or not on your login shell's PATH).");
                events::console(app, Level::Error, "app", format!("{title}: {message}"));
                return Ok(OpenResult {
                    running: false,
                    message: Some(message),
                    camera: false,
                });
            }
            let values = defaults(&manifest.params);
            let pane = state.pane.lock().unwrap().map(|r| r.pixel_size());
            match ProgramHost::start(app, request, &title, &dir, &manifest, &values, pane) {
                Ok(host) => {
                    // Only keep it if no newer open or close arrived meanwhile.
                    if state.request.load(std::sync::atomic::Ordering::SeqCst) == request {
                        *state.program.lock().unwrap() = Some(host);
                    }
                    Ok(OpenResult {
                        running: true,
                        message: None,
                        camera: false,
                    })
                }
                Err(StartError::Superseded) => Ok(OpenResult {
                    running: false,
                    message: None,
                    camera: false,
                }),
                Err(StartError::Failed(message)) => Ok(OpenResult {
                    running: false,
                    message: Some(message),
                    camera: false,
                }),
            }
        }
        Runtime::Web => {
            compositor.send(Command::Clear { request });
            let message = format!("The {:?} runtime is not available yet.", manifest.runtime).to_lowercase();
            events::console(app, Level::Warn, "app", format!("{title}: {message}"));
            Ok(OpenResult {
                running: false,
                message: Some(message),
                camera: false,
            })
        }
    }
}

#[tauri::command]
pub fn close_algorithm(state: State<'_, AppState>) {
    *state.open.lock().unwrap() = None;
    let request = state.next_request();
    state.stop_program();
    if let Some(c) = state.compositor.get() {
        c.send(Command::Clear { request });
    }
}

/// The interface laid out the output pane at `rect`, or removed it (`None`).
#[tauri::command]
pub fn pane_rect(app: AppHandle, state: State<'_, AppState>, rect: Option<PaneRect>) {
    *state.pane.lock().unwrap() = rect;
    let _ = app.run_on_main_thread(move || {
        native_layer::with_layer(|layer| match rect {
            Some(rect) => {
                layer.set_frame(&rect);
                layer.set_visible(true);
            }
            None => layer.set_visible(false),
        });
    });
    if let Some(c) = state.compositor.get() {
        c.send(Command::Visible(rect.map(|r| r.scale as f32)));
    }
    if let (Some(rect), Some(host)) = (rect, state.program.lock().unwrap().as_ref()) {
        host.resize(rect.pixel_size());
    }
}

/// Where the native layer sits and how it is set up, for diagnostics.
#[tauri::command]
pub async fn layer_report(app: AppHandle) -> Option<native_layer::LayerReport> {
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = tx.send(native_layer::with_layer(|layer| layer.report()));
    })
    .ok()?;
    rx.recv_timeout(std::time::Duration::from_secs(2)).ok().flatten()
}

#[tauri::command]
pub fn pointer(state: State<'_, AppState>, event: PointerInput) {
    if let Some(host) = state.program.lock().unwrap().as_ref() {
        host.pointer(&event, *state.pane.lock().unwrap());
    } else if let Some(c) = state.compositor.get() {
        c.send(Command::Pointer(event));
    }
}

/// New parameter values for the open algorithm (coerced to its specs).
#[tauri::command]
pub fn set_params(state: State<'_, AppState>, values: ParamValues) -> Result<ParamValues> {
    let open = state.open.lock().unwrap().clone();
    let Some(open) = open else { return Ok(values) };
    let specs = with_library(&state, |lib| {
        Ok(lib
            .algorithm(&open.experiment, &open.algorithm)
            .and_then(|a| a.manifest.as_ref())
            .map(|m| m.params.clone())
            .unwrap_or_default())
    })?;
    let resolved = resolve(&specs, &values);
    if let Some(host) = state.program.lock().unwrap().as_ref() {
        host.params(&resolved);
    } else if let Some(c) = state.compositor.get() {
        c.send(Command::SetParams(resolved.clone()));
    }
    Ok(resolved)
}

#[tauri::command]
pub fn set_paused(state: State<'_, AppState>, paused: bool) {
    if let Some(host) = state.program.lock().unwrap().as_ref() {
        host.pause(paused);
    }
    if let Some(c) = state.compositor.get() {
        c.send(Command::SetPaused(paused));
    }
}

/// Restarts the output: a shader's clock, or a native program's process.
#[tauri::command]
pub async fn restart(app: AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let program = state.program.lock().unwrap();
        match program.as_ref() {
            Some(host) => host.restart().map_err(CommandError::Failed),
            None => {
                if let Some(c) = state.compositor.get() {
                    c.send(Command::Restart);
                }
                Ok(())
            }
        }
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

/// Saves the current output frame as the open algorithm's thumbnail.
#[tauri::command]
pub async fn capture_thumbnail(app: AppHandle) -> Result<ThumbnailRef> {
    tauri::async_runtime::spawn_blocking(move || capture_blocking(&app))
        .await
        .map_err(|e| CommandError::Failed(e.to_string()))?
}

fn capture_blocking(app: &AppHandle) -> Result<ThumbnailRef> {
    let state = app.state::<AppState>();
    let open = state
        .open
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| CommandError::Failed("nothing is open".into()))?;
    let (dir, manifest) = with_library(&state, |lib| {
        let alg = lib
            .algorithm(&open.experiment, &open.algorithm)
            .ok_or(CommandError::NoAlgorithm(
                open.experiment.clone(),
                open.algorithm.clone(),
            ))?;
        Ok((alg.dir.clone(), alg.manifest.clone()))
    })?;
    let frame = state
        .compositor
        .get()
        .and_then(|c| c.capture())
        .ok_or_else(|| CommandError::Failed("no frame to capture; is the output running?".into()))?;
    let path = thumbnail::target_path(&dir, manifest.as_ref());
    thumbnail::save(&frame, &path).map_err(|e| CommandError::Failed(e.to_string()))?;
    events::console(
        app,
        Level::Info,
        "app",
        format!("thumbnail saved to {}", path.display()),
    );
    state.rescan();
    with_library(&state, |lib| {
        lib.algorithm(&open.experiment, &open.algorithm)
            .and_then(|a| a.summary(&open.experiment).thumbnail)
            .ok_or_else(|| CommandError::Failed("thumbnail saved but not found by the library".into()))
    })
}
