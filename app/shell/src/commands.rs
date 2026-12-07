//! Commands the interface calls (`invoke`). Each returns quickly: work that
//! waits on the compositor runs on a blocking worker, never the main thread.

use serde::Serialize;
use simlab_core::Issue;
use simlab_core::folders::{self, FolderEdit, FolderSummary, Folders};
use simlab_core::library::{AlgorithmDetail, AlgorithmSummary, ExperimentDetail, ExperimentSummary, ThumbnailRef};
use simlab_core::params::{ParamValues, resolve};
use simlab_core::scaffold::{self, Template, TemplateInfo};
use simlab_core::{Runtime, ShaderOptions};
use simlab_render::{Image, SourceText};
use tauri::{AppHandle, Manager, State};
use ts_rs::TS;

use crate::compositor::{Command, KeyInput, LoadError, PointerInput};
use crate::events::{self, Level};
use crate::native_layer;
use crate::program::{ProgramHost, StartError};
use crate::state::{AppState, OpenAlgorithm, PaneRect, SLOTS, sdk_root};
use crate::{captures, thumbnail};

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
    /// The gallery's folders (`folders.toml`), in the file's order. An
    /// experiment names its folder in `ExperimentSummary.folder`.
    pub folders: Vec<FolderSummary>,
    /// Problems with `folders.toml` as a whole (it does not parse, say).
    pub folder_issues: Vec<Issue>,
    /// Every algorithm, for searching across experiments.
    pub algorithms: Vec<AlgorithmSummary>,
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
    /// True when dragging moves the view: orbits a camera (mesh shaders, or
    /// a `[shader]` camera) or pans a plane (`[shader] plane`).
    pub camera: bool,
    /// True when dragging pans and the wheel zooms a flat plane view
    /// (`[shader] plane`) rather than orbiting.
    pub pan: bool,
    /// For a `web` algorithm: the module its sketch starts from.
    #[ts(optional)]
    pub entry: Option<String>,
}

/// The output slot a command names: the main pane by default, `1` for a
/// comparison's second pane.
fn slot_index(slot: Option<usize>) -> Result<usize> {
    let slot = slot.unwrap_or(0);
    if slot < SLOTS {
        Ok(slot)
    } else {
        Err(CommandError::Failed(format!("no output slot {slot}")))
    }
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
            folders: library.folder_summaries(),
            folder_issues: library.folders.issues.clone(),
            algorithms: library.algorithm_summaries(),
            error: None,
        },
        Err(error) => LibraryOverview {
            root,
            experiments: Vec::new(),
            folders: Vec::new(),
            folder_issues: Vec::new(),
            algorithms: Vec::new(),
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
///
/// `values` are parameter values to start with (coerced to the specs;
/// defaults for the rest). `rerun` says the algorithm's code changed while
/// it was open: a shader keeps its clock and camera, and keeps running if
/// the new code does not compile. `slot` picks the output pane (1: the
/// second pane of a comparison).
#[tauri::command]
pub async fn open_algorithm(
    app: AppHandle,
    experiment: String,
    algorithm: String,
    values: Option<ParamValues>,
    rerun: Option<bool>,
    slot: Option<usize>,
) -> Result<OpenResult> {
    let slot = slot_index(slot)?;
    tauri::async_runtime::spawn_blocking(move || {
        open_blocking(
            &app,
            slot,
            experiment,
            algorithm,
            values.unwrap_or_default(),
            rerun.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

fn open_blocking(
    app: &AppHandle,
    slot: usize,
    experiment: String,
    algorithm: String,
    values: ParamValues,
    rerun: bool,
) -> Result<OpenResult> {
    let state = app.state::<AppState>();
    let out = state.slot(slot);
    let request = out.next_request();
    // Whatever ran before stops now (in the background).
    out.stop_program();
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
    *out.open.lock().unwrap() = Some(OpenAlgorithm {
        experiment: experiment.clone(),
        algorithm: algorithm.clone(),
    });
    let compositor = state
        .compositor
        .get()
        .ok_or_else(|| CommandError::Failed("the output pane is not ready".into()))?;

    let Some(manifest) = manifest.filter(|_| runnable) else {
        compositor.send(slot, Command::Clear { request });
        let message = "This algorithm's manifest has errors; fix them to run it.".to_owned();
        events::console_for(app, slot, Level::Error, "app", format!("{title}: {message}"));
        return Ok(OpenResult {
            running: false,
            message: Some(message),
            camera: false,
            pan: false,
            entry: None,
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
            let values = resolve(&manifest.params, &values);
            // A plane view only exists for full-screen shaders.
            let plane = manifest.shader.as_ref().is_some_and(|s| s.plane.is_some());
            // Pictures are read here, off the compositor thread. One that
            // cannot be read stops the open like a compile error; a re-run
            // leaves the running version alone.
            let images = match simlab_render::textures::load_images(&dir, &options.textures) {
                Ok(images) => images,
                Err(error) => {
                    events::console_for(app, slot, Level::Error, "shader", error.to_string());
                    if !rerun {
                        compositor.send(slot, Command::Clear { request });
                    }
                    return Ok(OpenResult {
                        running: rerun,
                        message: Some(error.to_string()),
                        camera: rerun && manifest.shader.is_some(),
                        pan: rerun && plane,
                        entry: None,
                    });
                }
            };
            let started = std::time::Instant::now();
            match compositor.load_shader(
                slot,
                request,
                sources,
                images,
                manifest.params.clone(),
                options,
                values,
                rerun,
            ) {
                Ok(mesh) => {
                    // Mesh shaders always orbit; full-screen shaders that set up
                    // a camera in [shader] (ray marchers) orbit too.
                    let camera = mesh || manifest.shader.is_some();
                    let pan = plane && !mesh;
                    events::console_for(
                        app,
                        slot,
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
                        pan,
                        entry: None,
                    })
                }
                // A newer open or close took over; nothing to report.
                Err(LoadError::Superseded) => Ok(OpenResult {
                    running: false,
                    message: None,
                    camera: false,
                    pan: false,
                    entry: None,
                }),
                Err(LoadError::Compile(error)) => {
                    events::console_for(app, slot, Level::Error, "shader", error.to_string());
                    Ok(OpenResult {
                        running: false,
                        message: Some(format!("Shader did not compile: {error}")),
                        camera: false,
                        pan: false,
                        entry: None,
                    })
                }
                Err(LoadError::Kept(error)) => {
                    let pan = plane;
                    events::console_for(
                        app,
                        slot,
                        Level::Error,
                        "shader",
                        format!("{error} (still showing the last version that compiled)"),
                    );
                    Ok(OpenResult {
                        running: true,
                        message: Some(format!("Shader did not compile: {error}")),
                        camera: manifest.shader.is_some(),
                        pan,
                        entry: None,
                    })
                }
            }
        }
        Runtime::Native => {
            if let Some(tool) = missing_tools.first() {
                compositor.send(slot, Command::Clear { request });
                let message = format!("`{tool}` is not installed (or not on your login shell's PATH).");
                events::console_for(app, slot, Level::Error, "app", format!("{title}: {message}"));
                return Ok(OpenResult {
                    running: false,
                    message: Some(message),
                    camera: false,
                    pan: false,
                    entry: None,
                });
            }
            let values = resolve(&manifest.params, &values);
            let pane = out.pane.lock().unwrap().map(|r| r.pixel_size());
            match ProgramHost::start(app, slot, request, &title, &dir, &manifest, &values, pane) {
                Ok(host) => {
                    // Only keep it if no newer open or close arrived meanwhile.
                    if out.is_current(request) {
                        *out.program.lock().unwrap() = Some(host);
                    }
                    Ok(OpenResult {
                        running: true,
                        message: None,
                        camera: false,
                        pan: false,
                        entry: None,
                    })
                }
                Err(StartError::Superseded) => Ok(OpenResult {
                    running: false,
                    message: None,
                    camera: false,
                    pan: false,
                    entry: None,
                }),
                Err(StartError::Failed(message)) => Ok(OpenResult {
                    running: false,
                    message: Some(message),
                    camera: false,
                    pan: false,
                    entry: None,
                }),
            }
        }
        // The interface runs the sketch (in a worker, on a canvas over the
        // pane); the compositor steps aside.
        Runtime::Web => {
            let entry = simlab_core::manifest::web_entry(&manifest.files).map(str::to_owned);
            compositor.send(slot, Command::ShowExternal { request });
            events::console_for(
                app,
                slot,
                Level::Info,
                "app",
                format!("{title}: starting {}", entry.as_deref().unwrap_or("?")),
            );
            Ok(OpenResult {
                running: true,
                message: None,
                camera: false,
                pan: false,
                entry,
            })
        }
    }
}

#[tauri::command]
pub fn close_algorithm(state: State<'_, AppState>, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    let out = state.slot(slot);
    *out.open.lock().unwrap() = None;
    let request = out.next_request();
    out.stop_program();
    if let Some(c) = state.compositor.get() {
        c.send(slot, Command::Clear { request });
    }
}

/// The interface laid out an output pane at `rect`, or removed it (`None`).
#[tauri::command]
pub fn pane_rect(app: AppHandle, state: State<'_, AppState>, rect: Option<PaneRect>, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    let out = state.slot(slot);
    *out.pane.lock().unwrap() = rect;
    let _ = app.run_on_main_thread(move || {
        native_layer::with_slot_layer(slot, |layer| match rect {
            Some(rect) => {
                layer.set_frame(&rect);
                layer.set_visible(true);
            }
            None => layer.set_visible(false),
        });
    });
    if let Some(c) = state.compositor.get() {
        c.send(slot, Command::Visible(rect.map(|r| r.scale as f32)));
    }
    if let (Some(rect), Some(host)) = (rect, out.program.lock().unwrap().as_ref()) {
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
pub fn pointer(state: State<'_, AppState>, event: PointerInput, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    let out = state.slot(slot);
    if let Some(host) = out.program.lock().unwrap().as_ref() {
        host.pointer(&event, *out.pane.lock().unwrap());
    } else if let Some(c) = state.compositor.get() {
        c.send(slot, Command::Pointer(event));
    }
}

/// A key going down or up while an output pane has focus: to its native
/// program, or to the compositor (shaders read held keys).
#[tauri::command]
pub fn key(state: State<'_, AppState>, event: KeyInput, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    if let Some(host) = state.slot(slot).program.lock().unwrap().as_ref() {
        host.key(&event);
    } else if let Some(c) = state.compositor.get() {
        c.send(slot, Command::Key(event));
    }
}

/// New parameter values for the open algorithm (coerced to its specs).
#[tauri::command]
pub fn set_params(state: State<'_, AppState>, values: ParamValues, slot: Option<usize>) -> Result<ParamValues> {
    let slot = slot_index(slot)?;
    let out = state.slot(slot);
    let open = out.open.lock().unwrap().clone();
    let Some(open) = open else { return Ok(values) };
    let specs = with_library(&state, |lib| {
        Ok(lib
            .algorithm(&open.experiment, &open.algorithm)
            .and_then(|a| a.manifest.as_ref())
            .map(|m| m.params.clone())
            .unwrap_or_default())
    })?;
    let resolved = resolve(&specs, &values);
    if let Some(host) = out.program.lock().unwrap().as_ref() {
        host.params(&resolved);
    } else if let Some(c) = state.compositor.get() {
        c.send(slot, Command::SetParams(resolved.clone()));
    }
    Ok(resolved)
}

#[tauri::command]
pub fn set_paused(state: State<'_, AppState>, paused: bool, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    if let Some(host) = state.slot(slot).program.lock().unwrap().as_ref() {
        host.pause(paused);
    }
    if let Some(c) = state.compositor.get() {
        c.send(slot, Command::SetPaused(paused));
    }
}

/// Restarts the output: a shader's clock, or a native program's process.
#[tauri::command]
pub async fn restart(app: AppHandle, slot: Option<usize>) -> Result<()> {
    let slot = slot_index(slot)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let program = state.slot(slot).program.lock().unwrap();
        match program.as_ref() {
            Some(host) => host.restart().map_err(CommandError::Failed),
            None => {
                if let Some(c) = state.compositor.get() {
                    c.send(slot, Command::Restart);
                }
                Ok(())
            }
        }
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

/// A PNG sent as the raw request body (a web sketch's frame, which the
/// compositor cannot capture); `None` for an ordinary JSON call.
fn png_body(request: &tauri::ipc::Request<'_>) -> Option<Vec<u8>> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) if !bytes.is_empty() => Some(bytes.clone()),
        _ => None,
    }
}

/// The frame to save: the PNG the interface sent, else the main pane's.
/// (Thumbnails, snapshots and recordings are of the main pane.)
fn frame_from(state: &AppState, png: Option<Vec<u8>>) -> Result<Image> {
    match png {
        Some(bytes) => Image::from_png(&bytes).map_err(|e| CommandError::Failed(format!("not a PNG: {e}"))),
        None => state
            .compositor
            .get()
            .and_then(|c| c.capture(0))
            .ok_or_else(|| CommandError::Failed("no frame to capture; is the output running?".into())),
    }
}

/// Saves the current output frame as the open algorithm's thumbnail (or the
/// PNG in the request body, for web sketches).
#[tauri::command]
pub async fn capture_thumbnail(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<ThumbnailRef> {
    let png = png_body(&request);
    tauri::async_runtime::spawn_blocking(move || capture_blocking(&app, png))
        .await
        .map_err(|e| CommandError::Failed(e.to_string()))?
}

fn capture_blocking(app: &AppHandle, png: Option<Vec<u8>>) -> Result<ThumbnailRef> {
    let state = app.state::<AppState>();
    let open = state
        .slot(0)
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
    let frame = frame_from(&state, png)?;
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

/// Saves an edited source file. Only files the algorithm's manifest lists
/// can be written. The folder watcher notices the change and the interface
/// re-runs the algorithm, exactly as for an edit made in another editor.
#[tauri::command]
pub fn save_source(
    state: State<'_, AppState>,
    experiment: String,
    algorithm: String,
    file: String,
    content: String,
) -> Result<()> {
    let (dir, listed) = with_library(&state, |lib| {
        let alg = lib
            .algorithm(&experiment, &algorithm)
            .ok_or(CommandError::NoAlgorithm(experiment.clone(), algorithm.clone()))?;
        let listed = alg.manifest.as_ref().map(|m| m.files.clone()).unwrap_or_default();
        Ok((alg.dir.clone(), listed))
    })?;
    simlab_core::source::write_source(&dir, &listed, &file, &content).map_err(|e| CommandError::Failed(e.to_string()))
}

/// The templates the "New algorithm" dialog offers.
#[tauri::command]
pub fn list_templates() -> Vec<TemplateInfo> {
    Template::ALL.iter().map(|t| t.info()).collect()
}

/// Creates an experiment folder, in the gallery folder `folder` if one is
/// named; returns its id.
#[tauri::command]
pub fn create_experiment(
    state: State<'_, AppState>,
    title: String,
    description: String,
    tags: Vec<String>,
    folder: Option<String>,
) -> Result<String> {
    let tags: Vec<String> = tags
        .into_iter()
        .map(|t| t.trim().to_owned())
        .filter(|t| !t.is_empty())
        .collect();
    let root = &state.experiments_root;
    // Check the folder first, so a stale one creates nothing.
    if let Some(folder) = &folder
        && Folders::load(root, &[]).folder(folder).is_none()
    {
        return Err(CommandError::Failed(format!("no folder \"{folder}\"")));
    }
    let id = scaffold::create_experiment(root, &title, &description, &tags)
        .map_err(|e| CommandError::Failed(e.to_string()))?;
    let placed = match &folder {
        Some(folder) => folders::place_experiment(root, &id, Some(folder)),
        None => Ok(()),
    };
    // Rescan now rather than wait for the watcher, so the caller can
    // navigate straight to it (and see it in its folder).
    state.rescan();
    placed.map_err(|e| CommandError::Failed(format!("created \"{id}\", but not in its folder: {e}")))?;
    Ok(id)
}

/// The library's experiment ids, which a folder may list.
fn experiment_ids(state: &AppState) -> Result<Vec<String>> {
    with_library(state, |lib| Ok(lib.experiments.iter().map(|e| e.id.clone()).collect()))
}

/// Adds a gallery folder holding `experiments` (in that order, each taken
/// out of any other folder); returns its id.
#[tauri::command]
pub fn create_folder(
    state: State<'_, AppState>,
    title: String,
    description: String,
    experiments: Vec<String>,
) -> Result<String> {
    let known = experiment_ids(&state)?;
    let known: Vec<&str> = known.iter().map(String::as_str).collect();
    let edit = FolderEdit {
        title: &title,
        description: &description,
        experiments: &experiments,
    };
    let id = folders::create_folder(&state.experiments_root, edit, &known)
        .map_err(|e| CommandError::Failed(e.to_string()))?;
    state.rescan();
    Ok(id)
}

/// Replaces a gallery folder's title, description and experiments.
#[tauri::command]
pub fn update_folder(
    state: State<'_, AppState>,
    id: String,
    title: String,
    description: String,
    experiments: Vec<String>,
) -> Result<()> {
    let known = experiment_ids(&state)?;
    let known: Vec<&str> = known.iter().map(String::as_str).collect();
    let edit = FolderEdit {
        title: &title,
        description: &description,
        experiments: &experiments,
    };
    folders::update_folder(&state.experiments_root, &id, edit, &known)
        .map_err(|e| CommandError::Failed(e.to_string()))?;
    state.rescan();
    Ok(())
}

/// Removes a gallery folder; its experiments show on their own again.
#[tauri::command]
pub fn delete_folder(state: State<'_, AppState>, id: String) -> Result<()> {
    folders::delete_folder(&state.experiments_root, &id).map_err(|e| CommandError::Failed(e.to_string()))?;
    state.rescan();
    Ok(())
}

/// Creates an algorithm from a template in an experiment; returns its id.
#[tauri::command]
pub fn create_algorithm(
    state: State<'_, AppState>,
    experiment: String,
    title: String,
    template: Template,
) -> Result<String> {
    let dir = with_library(&state, |lib| {
        lib.experiment(&experiment)
            .map(|e| e.dir.clone())
            .ok_or(CommandError::NoExperiment(experiment.clone()))
    })?;
    let id = scaffold::create_algorithm(&dir, &title, template, &sdk_root())
        .map_err(|e| CommandError::Failed(e.to_string()))?;
    state.rescan();
    Ok(id)
}

/// The open algorithm's title, for naming captures.
fn open_title(state: &AppState) -> String {
    let open = state.slot(0).open.lock().unwrap().clone();
    open.and_then(|open| {
        with_library(state, |lib| {
            Ok(lib
                .algorithm(&open.experiment, &open.algorithm)
                .map(|a| a.title().to_owned()))
        })
        .ok()
        .flatten()
    })
    .unwrap_or_else(|| "Sim Lab".into())
}

/// Saves the output (or the PNG in the request body, for web sketches) as
/// a PNG in the captures folder; returns its path.
#[tauri::command]
pub async fn save_snapshot(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String> {
    let png = png_body(&request);
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let frame = frame_from(&state, png)?;
        let path = captures::new_path(&open_title(&state), "png").map_err(|e| CommandError::Failed(e.to_string()))?;
        frame.save_png(&path).map_err(|e| CommandError::Failed(e.to_string()))?;
        events::console(
            &app,
            Level::Info,
            "app",
            format!("snapshot saved to {}", path.display()),
        );
        Ok(path.display().to_string())
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

/// Starts recording the output to an MP4 in the captures folder.
#[tauri::command]
pub async fn start_recording(app: AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let compositor = state
            .compositor
            .get()
            .ok_or_else(|| CommandError::Failed("the output pane is not ready".into()))?;
        let path = captures::new_path(&open_title(&state), "mp4").map_err(|e| CommandError::Failed(e.to_string()))?;
        let (width, height) = compositor.start_recording(0, path).map_err(CommandError::Failed)?;
        events::console(
            &app,
            Level::Info,
            "app",
            format!("recording at {width}x{height}, 60 fps"),
        );
        Ok(())
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

/// Stops recording; returns the video's path once it is written.
#[tauri::command]
pub async fn stop_recording(app: AppHandle) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let compositor = state
            .compositor
            .get()
            .ok_or_else(|| CommandError::Failed("the output pane is not ready".into()))?;
        let summary = compositor.stop_recording(0).map_err(CommandError::Failed)?;
        Ok(summary.path.display().to_string())
    })
    .await
    .map_err(|e| CommandError::Failed(e.to_string()))?
}

/// A web sketch's status, measured in its worker; sent on like the
/// compositor's own.
#[tauri::command]
pub fn web_status(app: AppHandle, status: events::OutputStatus) {
    events::status(&app, status);
}

/// A line a web sketch logged (or its error).
#[tauri::command]
pub fn web_console(app: AppHandle, level: Level, text: String, slot: Option<usize>) {
    let Ok(slot) = slot_index(slot) else { return };
    events::console_for(&app, slot, level, "sketch", text);
}

/// Opens a web link (from a README) in the default browser. Only http(s):
/// the page must not be able to open files or apps this way.
#[tauri::command]
pub fn open_external(url: String) -> Result<()> {
    let lower = url.trim().to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err(CommandError::Failed(format!("not a web link: {url}")));
    }
    std::process::Command::new("/usr/bin/open")
        .arg(url.trim())
        .status()
        .map_err(|e| CommandError::Failed(e.to_string()))
        .and_then(|s| {
            s.success()
                .then_some(())
                .ok_or_else(|| CommandError::Failed(format!("open exited with {s}")))
        })
}

/// Shows a snapshot or recording in Finder.
#[tauri::command]
pub fn reveal_capture(path: String) -> Result<()> {
    captures::reveal(std::path::Path::new(&path)).map_err(CommandError::Failed)
}
