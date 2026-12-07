//! Smoke check of the real desktop app, run with `SIMLAB_SMOKE=1`.
//!
//! It drives the actual interface (clicks through `eval`; experiments in a
//! gallery folder are opened through the folder's card, as a person
//! would), then checks the things only the real app can show:
//! 1. a shader algorithm runs at display rate in the output pane;
//! 2. the native layer sits under the pane: by geometry, and by pixels
//!    (WebKit's own snapshot of the page, with its transparent hole, is
//!    layered over the captured output at the layer's AppKit frame);
//! 3. a drag in the pane reaches the compositor (the camera orbits);
//! 4. leaving the screen hides the layer;
//! 5. live editing, on a temporary experiment made with the scaffold (and
//!    removed afterwards): a README edited on disk shows in the About tab
//!    with its image (served by the docs route) and re-runs nothing; an
//!    edit on disk re-runs the shader, a broken
//!    edit keeps the last good version, a save through `save_source`
//!    re-runs it; recording makes an MP4 and a snapshot a PNG (in
//!    `<SIMLAB_SMOKE_DIR>/captures`, never `~/Pictures`);
//! 6. the web seed runs in its worker inside the real WKWebView (its
//!    status arrives through the core) and a snapshot captures its canvas;
//! 7. a comparison: a shader and a native program side by side, each
//!    layer under its own pane (geometry and pixels), a drag with linked
//!    cameras steering both, the second layer hidden on exit;
//! 8. the native seeds build, run and follow forwarded drags.
//!
//! No Screen Recording permission is needed: every image comes from the app
//! itself. Results and images go to `SIMLAB_SMOKE_DIR` (default
//! `smoke-output/`); with `SIMLAB_SMOKE_EXIT=1` the app quits with exit code
//! 0 (passed), 1 (failed) or 2 (could not run: window not visible).

use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSApplication, NSEvent, NSEventModifierFlags, NSEventType, NSFloatingWindowLevel, NSNormalWindowLevel,
    NSWindowOcclusionState,
};
use objc2_foundation::NSProcessInfo;
use serde::Serialize;
use simlab_render::Image;
use tauri::{AppHandle, Manager};

use crate::compositor::Command;
use crate::events::RunState;
use crate::native_layer::{LayerReport, with_layer, with_slot_layer};
use crate::state::{AppState, sdk_root};

const EXPERIMENT: &str = "Water Rendering";
const ALGORITHM: &str = "Gerstner Waves";
/// Native programs checked after the shader, with how long their first
/// build may take.
const NATIVE: &[(&str, Duration)] = &[
    ("Game-Style Water", Duration::from_secs(300)),
    ("FFT Ocean", Duration::from_secs(300)),
];

pub fn enabled() -> bool {
    std::env::var_os("SIMLAB_SMOKE").is_some()
}

/// Where results and images go.
pub fn output_dir() -> PathBuf {
    std::env::var_os("SIMLAB_SMOKE_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("smoke-output"))
}

#[derive(Debug, Serialize)]
pub(crate) struct Check {
    pub(crate) what: String,
    pub(crate) passed: bool,
    pub(crate) detail: String,
}

#[derive(Debug, Serialize, Default)]
pub(crate) struct Report {
    pub(crate) passed: bool,
    pub(crate) blocked: Option<String>,
    pub(crate) checks: Vec<Check>,
    pub(crate) images: Vec<String>,
}

impl Report {
    pub(crate) fn check(&mut self, what: &str, passed: bool, detail: impl Into<String>) {
        let detail = detail.into();
        tracing::info!(passed, what, %detail, "smoke check");
        self.checks.push(Check {
            what: what.to_owned(),
            passed,
            detail,
        });
    }

    pub(crate) fn keep(&mut self, dir: &Path, name: &str, image: &Image) {
        if image.save_png(&dir.join(name)).is_ok() {
            self.images.push(name.to_owned());
        }
    }
}

pub fn spawn(app: AppHandle) {
    std::thread::Builder::new()
        .name("smoke".into())
        .spawn(move || {
            let dir = output_dir();
            let _ = std::fs::create_dir_all(&dir);
            // Captures from an earlier run would satisfy this run's checks.
            let _ = std::fs::remove_dir_all(crate::captures::dir());
            set_floating(&app, true);
            let mut report = run(&app, &dir);
            set_floating(&app, false);
            report.passed = report.blocked.is_none() && report.checks.iter().all(|c| c.passed);
            let _ = std::fs::write(
                dir.join("report.json"),
                serde_json::to_string_pretty(&report).unwrap_or_default(),
            );
            tracing::info!(passed = report.passed, dir = %dir.display(), "SMOKE DONE");
            if std::env::var_os("SIMLAB_SMOKE_EXIT").is_some() {
                std::thread::sleep(Duration::from_millis(200));
                app.exit(if report.blocked.is_some() {
                    2
                } else if report.passed {
                    0
                } else {
                    1
                });
            }
        })
        .expect("spawn smoke thread");
}

// ----------------------------------------------------------------- helpers --

pub(crate) fn on_main<R: Send + 'static>(app: &AppHandle, f: impl FnOnce() -> R + Send + 'static) -> Option<R> {
    let (tx, rx) = mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = tx.send(f());
    })
    .ok()?;
    rx.recv_timeout(Duration::from_secs(5)).ok()
}

pub(crate) fn wait_until(timeout: Duration, mut condition: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if condition() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    condition()
}

/// Floats the window above other apps' windows without taking focus, so a
/// covered window is not throttled while the check runs (see LEARNINGS.md).
pub(crate) fn set_floating(app: &AppHandle, floating: bool) {
    on_main(app, move || {
        let mtm = MainThreadMarker::new().expect("main thread");
        if floating {
            NSApplication::sharedApplication(mtm).activate();
        }
        with_layer(|layer| {
            if let Some(window) = layer.window() {
                window.setLevel(if floating {
                    NSFloatingWindowLevel
                } else {
                    NSNormalWindowLevel
                });
                window.orderFrontRegardless();
            }
        });
    });
}

pub(crate) fn window_visible(app: &AppHandle) -> bool {
    on_main(app, || {
        with_layer(|layer| {
            layer
                .window()
                .is_some_and(|w| w.occlusionState().contains(NSWindowOcclusionState::Visible))
        })
    })
    .flatten()
    .unwrap_or(false)
}

pub(crate) fn click(app: &AppHandle, label: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(click_script(label));
    }
}

/// From the gallery, opens an experiment's page as a person would: through
/// its folder's card first when it is in a folder (`folders.toml`).
pub(crate) fn open_experiment(app: &AppHandle, title: &str) {
    let folder = app
        .state::<AppState>()
        .library
        .read()
        .unwrap()
        .as_ref()
        .ok()
        .and_then(|lib| lib.experiments.iter().find(|e| e.title() == title))
        .and_then(|e| e.folder.clone());
    if let Some(folder) = folder {
        click(app, &format!("Open folder {}", folder.title));
        std::thread::sleep(Duration::from_millis(500));
    }
    click(app, &format!("Open {title}"));
}

/// The script that clicks the element labelled `label`. The CSS selector and
/// the JavaScript string around it are both quoted with escapes (Rust's
/// `{:?}`), so labels with quotes or apostrophes ("Cat's Eye") work.
fn click_script(label: &str) -> String {
    let selector = format!("[aria-label={label:?}]");
    format!("document.querySelector({selector:?})?.click()")
}

/// Runs a command through the page, as the interface does.
fn invoke(app: &AppHandle, command: &str, args: &serde_json::Value) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("window.__TAURI_INTERNALS__.invoke({command:?}, {args})"));
    }
}

pub(crate) fn click_text(app: &AppHandle, text: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!(
            "[...document.querySelectorAll('button')].find(b => b.textContent.trim() === {text:?})?.click()"
        ));
    }
}

fn layer_report(app: &AppHandle) -> Option<LayerReport> {
    slot_layer_report(app, 0)
}

fn slot_layer_report(app: &AppHandle, slot: usize) -> Option<LayerReport> {
    on_main(app, move || with_slot_layer(slot, |l| l.report())).flatten()
}

pub(crate) fn capture_output(app: &AppHandle) -> Option<Image> {
    capture_slot(app, 0)
}

pub(crate) fn capture_slot(app: &AppHandle, slot: usize) -> Option<Image> {
    app.state::<AppState>().compositor.get()?.capture(slot)
}

/// Picks `value` in the `<select>` labelled `label`, as a person would.
fn select(app: &AppHandle, label: &str, value: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!(
            "(() => {{ const s = document.querySelector('[aria-label={label:?}]'); if (!s) return; \
             s.value = {value:?}; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()"
        ));
    }
}

fn capture_page(app: &AppHandle) -> Option<Image> {
    let (tx, rx) = mpsc::sync_channel(1);
    on_main(app, move || {
        with_layer(|layer| {
            layer.snapshot_page(move |png| {
                let _ = tx.send(png);
            })
        })
    })?;
    let png = rx.recv_timeout(Duration::from_secs(3)).ok()??;
    Image::from_png(&png).ok()
}

/// One mouse event at a point relative to the layer's top-left (points),
/// entering where a real click would (or straight to the web view when the
/// app is not active; see LEARNINGS.md).
fn mouse(app: &AppHandle, kind: NSEventType, x: f64, y: f64) {
    on_main(app, move || {
        with_layer(|layer| {
            let window = layer.window()?;
            let event = NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
                kind,
                layer.layer_point_to_window(x, y),
                NSEventModifierFlags::empty(),
                NSProcessInfo::processInfo().systemUptime(),
                window.windowNumber(),
                None,
                0,
                1,
                if kind == NSEventType::LeftMouseUp { 0.0 } else { 1.0 },
            )?;
            let mtm = MainThreadMarker::new().expect("main thread");
            if NSApplication::sharedApplication(mtm).isActive() {
                window.sendEvent(&event);
            } else {
                layer.deliver_to_webview(&event);
            }
            Some(())
        })
    });
}

/// Rebuilds the window from the page snapshot and the output, and measures
/// how far WebKit's transparent hole is from the layer's AppKit frame.
fn composite(layers: &[(&LayerReport, &Image)], page: &Image) -> (Image, Vec<Option<i64>>) {
    let Some((first, _)) = layers.first() else {
        return (page.clone(), Vec::new());
    };
    let [bounds_w, bounds_h] = first.webview_bounds;
    let scale = f64::from(page.width) / bounds_w;
    let px = |v: f64| (v * scale).round() as i64;
    // WebKit draws the page viewport from the snapshot's top edge (see
    // LEARNINGS.md), so the snapshot belongs at the viewport origin.
    let page_y = px(first.viewport_origin[1]);
    let mut image = Image::filled(px(bounds_w) as u32, px(bounds_h) as u32, [14, 16, 20, 255]);
    let mut errors = Vec::new();
    for (report, output) in layers {
        let [fx, fy, fw, fh] = report.frame_in_webview;
        let layer = [px(fx), px(fy), px(fx + fw), px(fy + fh)];
        image.paste_scaled(
            output,
            layer[0],
            layer[1],
            (layer[2] - layer[0]) as u32,
            (layer[3] - layer[1]) as u32,
        );
        let centre = ((layer[0] + layer[2]) / 2, (layer[1] + layer[3]) / 2 - page_y);
        errors.push(
            (centre.0 >= 0 && centre.1 >= 0)
                .then(|| page.find_hole(centre.0 as u32, centre.1 as u32))
                .flatten()
                .map(|[l, t, r, b]| {
                    let hole = [i64::from(l), i64::from(t) + page_y, i64::from(r), i64::from(b) + page_y];
                    (0..4).map(|i| (hole[i] - layer[i]).abs()).max().unwrap_or(0)
                }),
        );
    }
    image.blend_over(page, 0, page_y);
    (image, errors)
}

// -------------------------------------------------------------------- run --

fn run(app: &AppHandle, dir: &Path) -> Report {
    let mut report = Report::default();
    let state = app.state::<AppState>();

    if !wait_until(Duration::from_secs(15), || {
        window_visible(app) && state.compositor.get().is_some()
    }) {
        report.blocked = Some("the window is not visible (screen locked, display asleep, another Space)".into());
        return report;
    }
    // Let the interface load, then open the algorithm the way a person would.
    std::thread::sleep(Duration::from_millis(1500));
    open_experiment(app, EXPERIMENT);
    std::thread::sleep(Duration::from_millis(600));
    click(app, &format!("Open {ALGORITHM}"));

    // 1. Running at display rate.
    let running = wait_until(Duration::from_secs(15), || {
        state
            .slot(0)
            .last_status
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.state == RunState::Running && s.fps > 30.0)
    });
    let status = state.slot(0).last_status.lock().unwrap().clone();
    report.check(
        "Gerstner Waves runs at display rate",
        running,
        format!("{status:?}; open = {:?}", state.slot(0).open.lock().unwrap()),
    );
    if !running {
        return report;
    }
    std::thread::sleep(Duration::from_millis(500));

    // 2a. Geometry.
    let layer = layer_report(app);
    let pane = *state.slot(0).pane.lock().unwrap();
    let geometry = match (&layer, pane) {
        (Some(l), Some(p)) => {
            let [x, y, w, h] = l.frame_in_page;
            let off = [
                (x - p.x).abs(),
                (y - p.y).abs(),
                (w - p.width).abs(),
                (h - p.height).abs(),
            ]
            .into_iter()
            .fold(0.0, f64::max);
            (
                off <= 0.5 && l.layer_is_metal && l.below_webview && !l.hidden,
                format!("max edge difference {off:.2} pt; {l:?}"),
            )
        }
        _ => (false, "no layer report or pane rect".into()),
    };
    report.check("native layer matches the pane (geometry)", geometry.0, geometry.1);

    // 2b. Pixels.
    match (capture_output(app), capture_page(app), &layer) {
        (Some(output), Some(page), Some(layer)) => {
            let (window, errors) = composite(&[(layer, &output)], &page);
            let error = errors.first().copied().flatten();
            report.keep(dir, "smoke-output.png", &output);
            report.keep(dir, "smoke-window.png", &window);
            report.check(
                "WebKit's cut-out lines up with the native layer (pixels)",
                error.is_some_and(|e| e <= 1),
                format!("max edge error {error:?} device px"),
            );
        }
        _ => report.check("captures", false, "output or page capture failed"),
    }

    // 3. A drag orbits the camera: freeze time, capture, drag, capture.
    if let (Some(compositor), Some(layer)) = (state.compositor.get(), &layer) {
        compositor.send(0, Command::SetPaused(true));
        std::thread::sleep(Duration::from_millis(150));
        let before = capture_output(app);
        let (cx, cy) = (layer.frame_in_page[2] / 2.0, layer.frame_in_page[3] / 2.0);
        mouse(app, NSEventType::LeftMouseDown, cx, cy);
        for step in 1..=6 {
            mouse(app, NSEventType::LeftMouseDragged, cx + f64::from(step) * 20.0, cy);
            std::thread::sleep(Duration::from_millis(30));
        }
        mouse(app, NSEventType::LeftMouseUp, cx + 120.0, cy);
        std::thread::sleep(Duration::from_millis(250));
        let after = capture_output(app);
        compositor.send(0, Command::SetPaused(false));
        let moved = matches!((&before, &after), (Some(a), Some(b)) if a != b);
        if let Some(after) = &after {
            report.keep(dir, "smoke-after-drag.png", after);
        }
        report.check(
            "a drag in the pane orbits the camera",
            moved,
            "paused captures before and after a 120 pt drag",
        );
    }

    // 3b. Recording a mesh shader: the recording draws at its own (even)
    //     size between display frames, with its own depth buffer.
    if let Some(compositor) = state.compositor.get()
        && simlab_core::runner::find_program("ffmpeg").is_some()
    {
        let path = dir.join("smoke-gerstner.mp4");
        let started = compositor.start_recording(0, path.clone());
        std::thread::sleep(Duration::from_millis(1000));
        let finished = compositor.stop_recording(0);
        let frame = decode_frame(&path, 0.5);
        let lively = frame.as_ref().is_some_and(|f| brightness_spread(f) > 60);
        if let Some(frame) = &frame {
            report.keep(dir, "smoke-gerstner-recording.png", frame);
        }
        report.check(
            "recording a mesh shader",
            started.is_ok() && finished.as_ref().is_ok_and(|s| (50..=80).contains(&s.frames)) && lively,
            format!("{started:?}; {:?}", finished.map(|s| (s.frames, s.duration))),
        );
    }

    // 4. Leaving the screen hides the layer.
    click_text(app, "Experiments");
    let hidden = wait_until(Duration::from_secs(3), || {
        state.slot(0).pane.lock().unwrap().is_none() && layer_report(app).is_some_and(|l| l.hidden)
    });
    report.check(
        "leaving the algorithm screen hides the native layer",
        hidden,
        "pane rect cleared, view hidden",
    );

    // 5. Live editing, recording and snapshots.
    check_editing(app, &mut report);

    // 6. A web sketch, run by the interface.
    check_web(app, &mut report);

    // 7. Two outputs side by side.
    check_compare(app, dir, &mut report);

    // 7. Native programs: built, running in their own process, animating,
    //    and steered by pointer input forwarded over stdin.
    for (name, build_time) in NATIVE {
        check_native(app, dir, &mut report, name, *build_time);
    }
    report
}

/// Opens a native algorithm and checks its output arrives and responds.
fn check_native(app: &AppHandle, dir: &Path, report: &mut Report, name: &str, build_time: Duration) {
    let state = app.state::<AppState>();
    let slug: String = name.to_lowercase().replace(' ', "-");
    click_text(app, "Experiments");
    std::thread::sleep(Duration::from_millis(400));
    open_experiment(app, EXPERIMENT);
    std::thread::sleep(Duration::from_millis(600));
    click(app, &format!("Open {name}"));

    let running = wait_until(build_time, || {
        state
            .slot(0)
            .last_status
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.state == RunState::Running && s.fps > 10.0)
    });
    let status = state.slot(0).last_status.lock().unwrap().clone();
    report.check(&format!("{name} builds and runs"), running, format!("{status:?}"));
    if !running {
        return;
    }

    // Animating: two captures a moment apart differ, and show a picture.
    let first = capture_output(app);
    std::thread::sleep(Duration::from_millis(300));
    let second = capture_output(app);
    let lively = match (&first, &second) {
        (Some(a), Some(b)) => {
            report.keep(dir, &format!("smoke-{slug}.png"), b);
            let lum: Vec<u32> = b
                .rgba
                .chunks(4)
                .map(|p| u32::from(p[0]) + u32::from(p[1]) + u32::from(p[2]))
                .collect();
            let spread = lum.iter().max().unwrap_or(&0) - lum.iter().min().unwrap_or(&0);
            (
                a != b && spread > 60,
                format!("frames differ: {}, brightness spread {spread}", a != b),
            )
        }
        _ => (false, "no capture".into()),
    };
    report.check(&format!("{name} shows an animated picture"), lively.0, lively.1);

    // Steering: pause (forwarded to the program), drag, and the frame changes.
    if let (Some(compositor), Some(layer)) = (state.compositor.get(), layer_report(app)) {
        if let Some(host) = state.slot(0).program.lock().unwrap().as_ref() {
            host.pause(true);
        }
        compositor.send(0, Command::SetPaused(true));
        std::thread::sleep(Duration::from_millis(300));
        let before = capture_output(app);
        let (cx, cy) = (layer.frame_in_page[2] / 2.0, layer.frame_in_page[3] / 2.0);
        mouse(app, NSEventType::LeftMouseDown, cx, cy);
        for step in 1..=6 {
            mouse(app, NSEventType::LeftMouseDragged, cx + f64::from(step) * 25.0, cy);
            std::thread::sleep(Duration::from_millis(40));
        }
        mouse(app, NSEventType::LeftMouseUp, cx + 150.0, cy);
        std::thread::sleep(Duration::from_millis(400));
        let after = capture_output(app);
        report.check(
            &format!("{name} follows a drag forwarded to its process"),
            matches!((&before, &after), (Some(a), Some(b)) if a != b),
            "paused captures before and after a 150 pt drag",
        );
        // Keys: Game-Style Water orbits while an arrow key is held.
        if name == "Game-Style Water" {
            send_key(app, "down", "ArrowLeft");
            std::thread::sleep(Duration::from_millis(400));
            send_key(app, "up", "ArrowLeft");
            std::thread::sleep(Duration::from_millis(300));
            let turned = capture_output(app);
            report.check(
                &format!("{name} follows keys forwarded to its process"),
                matches!((&after, &turned), (Some(a), Some(b)) if a != b),
                "paused captures before and after holding ArrowLeft for 0.4 s",
            );
        }
        if let Some(host) = state.slot(0).program.lock().unwrap().as_ref() {
            host.pause(false);
        }
        compositor.send(0, Command::SetPaused(false));
    }
}

/// A key going `kind` ("down"/"up") on the main pane, through the `key`
/// command the interface uses.
fn send_key(app: &AppHandle, kind: &str, code: &str) {
    invoke(
        app,
        "key",
        &serde_json::json!({ "event": { "kind": kind, "key": code, "code": code }, "slot": 0 }),
    );
}

/// `width,height,frames` of a finished video, or `None` (not readable yet).
fn probe_video(path: &Path) -> Option<String> {
    let ffprobe = simlab_core::runner::find_program("ffprobe")?;
    let out = std::process::Command::new(ffprobe)
        .args(["-v", "error", "-select_streams", "v:0", "-count_frames"])
        .args(["-show_entries", "stream=nb_read_frames,width,height", "-of", "csv=p=0"])
        .arg(path)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    let frames = text.rsplit(',').next()?.parse::<u32>().ok()?;
    (out.status.success() && frames > 0).then_some(text)
}

/// The frame `seconds` into a video, decoded with ffmpeg.
fn decode_frame(video: &Path, seconds: f32) -> Option<Image> {
    let ffmpeg = simlab_core::runner::find_program("ffmpeg")?;
    let png = video.with_extension("frame.png");
    std::process::Command::new(ffmpeg)
        .args(["-v", "error", "-y", "-ss", &seconds.to_string(), "-i"])
        .arg(video)
        .args(["-frames:v", "1"])
        .arg(&png)
        .status()
        .ok()?;
    let image = Image::load_png(&png).ok();
    let _ = std::fs::remove_file(&png);
    image
}

/// Brightest minus darkest pixel (sum of channels): a flat image is ~0.
pub(crate) fn brightness_spread(image: &Image) -> u32 {
    let lum: Vec<u32> = image
        .rgba
        .chunks(4)
        .map(|p| u32::from(p[0]) + u32::from(p[1]) + u32::from(p[2]))
        .collect();
    lum.iter().max().unwrap_or(&0) - lum.iter().min().unwrap_or(&0)
}

/// Compares Gerstner Waves (a shader, slot 0) with Game-Style Water (a
/// native program, slot 1).
fn check_compare(app: &AppHandle, dir: &Path, report: &mut Report) {
    let state = app.state::<AppState>();
    click_text(app, "Experiments");
    std::thread::sleep(Duration::from_millis(400));
    open_experiment(app, EXPERIMENT);
    std::thread::sleep(Duration::from_millis(600));
    click(app, &format!("Open {ALGORITHM}"));
    std::thread::sleep(Duration::from_millis(800));
    select(app, "Compare with", "game-style-water");
    let live = |slot: usize, fps: f32| {
        state
            .slot(slot)
            .last_status
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.state == RunState::Running && s.fps > fps)
    };
    let both = wait_until(Duration::from_secs(300), || live(0, 30.0) && live(1, 10.0));
    report.check(
        "comparison: a shader and a native program run side by side",
        both,
        format!(
            "{:?} | {:?}",
            state.slot(0).last_status.lock().unwrap(),
            state.slot(1).last_status.lock().unwrap()
        ),
    );
    if !both {
        return;
    }
    std::thread::sleep(Duration::from_millis(500));

    // Each layer sits under its own pane.
    let layers = [slot_layer_report(app, 0), slot_layer_report(app, 1)];
    let panes = [*state.slot(0).pane.lock().unwrap(), *state.slot(1).pane.lock().unwrap()];
    let geometry: Vec<Option<f64>> = layers
        .iter()
        .zip(panes)
        .map(|(layer, pane)| {
            let (l, p) = (layer.as_ref()?, pane?);
            let [x, y, w, h] = l.frame_in_page;
            (!l.hidden).then(|| {
                [
                    (x - p.x).abs(),
                    (y - p.y).abs(),
                    (w - p.width).abs(),
                    (h - p.height).abs(),
                ]
                .into_iter()
                .fold(0.0, f64::max)
            })
        })
        .collect();
    report.check(
        "comparison: each native layer matches its pane (geometry)",
        geometry.iter().all(|g| g.is_some_and(|off| off <= 0.5)),
        format!("max edge differences {geometry:?} pt"),
    );
    match (capture_slot(app, 0), capture_slot(app, 1), capture_page(app), &layers) {
        (Some(a), Some(b), Some(page), [Some(la), Some(lb)]) => {
            let (window, errors) = composite(&[(la, &a), (lb, &b)], &page);
            report.keep(dir, "smoke-compare-window.png", &window);
            report.check(
                "comparison: WebKit's cut-outs line up with both layers (pixels)",
                errors.iter().all(|e| e.is_some_and(|e| e <= 1)),
                format!("max edge errors {errors:?} device px"),
            );
        }
        _ => report.check("comparison captures", false, "output or page capture failed"),
    }

    // Linked cameras: pause both, drag in the first pane, both change.
    click(app, "Pause both");
    std::thread::sleep(Duration::from_millis(400));
    let before = [capture_slot(app, 0), capture_slot(app, 1)];
    if let Some(layer) = &layers[0] {
        let (cx, cy) = (layer.frame_in_page[2] / 2.0, layer.frame_in_page[3] / 2.0);
        mouse(app, NSEventType::LeftMouseDown, cx, cy);
        for step in 1..=6 {
            mouse(app, NSEventType::LeftMouseDragged, cx + f64::from(step) * 25.0, cy);
            std::thread::sleep(Duration::from_millis(40));
        }
        mouse(app, NSEventType::LeftMouseUp, cx + 150.0, cy);
    }
    std::thread::sleep(Duration::from_millis(500));
    let after = [capture_slot(app, 0), capture_slot(app, 1)];
    let changed: Vec<bool> = before
        .iter()
        .zip(&after)
        .map(|(b, a)| matches!((b, a), (Some(b), Some(a)) if a != b))
        .collect();
    report.check(
        "comparison: a drag with linked cameras steers both outputs",
        changed.iter().all(|c| *c),
        format!("changed (shader, program): {changed:?}"),
    );
    click(app, "Resume both");

    // Leaving the comparison hides the second layer.
    click(app, "Exit comparison");
    let hidden = wait_until(Duration::from_secs(3), || {
        state.slot(1).pane.lock().unwrap().is_none() && slot_layer_report(app, 1).is_some_and(|l| l.hidden)
    });
    report.check(
        "comparison: leaving it hides the second layer",
        hidden,
        "slot 1 pane rect cleared, view hidden",
    );
}

/// Opens the web seed and checks it runs at speed and can be captured.
fn check_web(app: &AppHandle, report: &mut Report) {
    let state = app.state::<AppState>();
    click_text(app, "Experiments");
    std::thread::sleep(Duration::from_millis(400));
    open_experiment(app, EXPERIMENT);
    std::thread::sleep(Duration::from_millis(600));
    click(app, "Open Height-Field Ripples");
    // The sketch's worker measures its frame rate; the interface sends it
    // to the core, which keeps it as the last status.
    let running = wait_until(Duration::from_secs(10), || {
        state
            .slot(0)
            .last_status
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.state == RunState::Running && s.fps > 30.0)
    });
    report.check(
        "Height-Field Ripples (web) runs in its worker",
        running,
        format!("{:?}", state.slot(0).last_status.lock().unwrap()),
    );
    if !running {
        return;
    }
    // Let some rain fall first, so the picture has ripples in it.
    std::thread::sleep(Duration::from_millis(1500));
    let png = new_capture("png", Duration::from_secs(5), || click(app, "Save snapshot"));
    let image = png.as_deref().and_then(|p| Image::load_png(p).ok());
    if let Some(image) = &image {
        report.keep(&output_dir(), "smoke-height-field-ripples.png", image);
    }
    report.check(
        "a web sketch's snapshot captures its canvas",
        image.as_ref().is_some_and(|i| brightness_spread(i) > 60),
        format!(
            "{png:?}, {:?}",
            image.as_ref().map(|i| (i.width, i.height, brightness_spread(i)))
        ),
    );
}

/// Removes the temporary experiment however the check ends.
struct TempExperiment(PathBuf);

impl Drop for TempExperiment {
    fn drop(&mut self) {
        if let Err(error) = std::fs::remove_dir_all(&self.0) {
            tracing::warn!(%error, dir = %self.0.display(), "could not remove the smoke check's experiment");
        }
    }
}

/// The colour at the centre of the output.
fn centre(app: &AppHandle) -> Option<[u8; 4]> {
    let image = capture_output(app)?;
    image.pixel(image.width / 2, image.height / 2)
}

/// How many pixels of `image` are close to `rgb`.
fn count_colour(image: &Image, rgb: [u8; 3]) -> usize {
    image
        .rgba
        .chunks_exact(4)
        .filter(|px| is_colour(Some([px[0], px[1], px[2], px[3]]), rgb))
        .count()
}

fn is_colour(px: Option<[u8; 4]>, rgb: [u8; 3]) -> bool {
    px.is_some_and(|p| (0..3).all(|i| p[i].abs_diff(rgb[i]) <= 8))
}

/// Files with `extension` in the captures folder.
pub(crate) fn captures(extension: &str) -> Vec<PathBuf> {
    std::fs::read_dir(crate::captures::dir())
        .map(|dir| {
            dir.filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|e| e == extension))
                .collect()
        })
        .unwrap_or_default()
}

/// Runs `action`, then waits for a capture with `extension` that was not
/// there before it.
pub(crate) fn new_capture(extension: &str, timeout: Duration, action: impl FnOnce()) -> Option<PathBuf> {
    let before = captures(extension);
    action();
    let mut found = None;
    wait_until(timeout, || {
        found = captures(extension).into_iter().find(|p| !before.contains(p));
        found.is_some()
    });
    found
}

/// Scaffolds a GLSL algorithm, edits it on disk and through `save_source`,
/// then records and snapshots it.
fn check_editing(app: &AppHandle, report: &mut Report) {
    use simlab_core::scaffold::{Template, create_algorithm, create_experiment};

    let state = app.state::<AppState>();
    let root = state.experiments_root.clone();
    // A run that was killed may have left its experiment behind.
    let _ = std::fs::remove_dir_all(root.join("smoke-check"));
    let created = create_experiment(&root, "Smoke Check", "Temporary; the smoke check removes it.", &[])
        .and_then(|exp| create_algorithm(&root.join(&exp), "Live Edit", Template::GlslFullscreen, &sdk_root()));
    let alg = match created {
        Ok(alg) => alg,
        Err(error) => {
            report.check(
                "the scaffold creates an experiment and algorithm",
                false,
                error.to_string(),
            );
            return;
        }
    };
    let dir = root.join("smoke-check");
    let _cleanup = TempExperiment(dir.clone());
    let shader = dir.join(&alg).join("main.frag");
    report.check(
        "the scaffold creates an experiment and algorithm",
        shader.is_file(),
        shader.display().to_string(),
    );

    // The watcher shows it in the gallery without a Reload.
    std::thread::sleep(Duration::from_millis(800));
    click(app, "Open Smoke Check");
    std::thread::sleep(Duration::from_millis(600));
    click(app, "Open Live Edit");
    let running = || {
        state
            .slot(0)
            .last_status
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|s| s.state == RunState::Running && s.fps > 30.0)
    };
    let started = wait_until(Duration::from_secs(10), running);
    report.check(
        "a scaffolded shader opens from the gallery and runs",
        started,
        format!("{:?}", state.slot(0).last_status.lock().unwrap()),
    );
    if !started {
        return;
    }

    let request = || state.slot(0).request.load(std::sync::atomic::Ordering::SeqCst);

    // The README, in the About tab the algorithm opens on: rewritten on disk
    // with an image beside it, it shows up (the image served by the docs
    // route) without re-running anything. Magenta appears nowhere else.
    const MAGENTA: [u8; 3] = [255, 0, 255];
    let before = request();
    let image = Image::filled(96, 48, [255, 0, 255, 255]).save_png(&dir.join(&alg).join("readme-marker.png"));
    let _ = std::fs::write(
        dir.join(&alg).join(simlab_core::readme::README),
        "# Live Edit\n\n![marker](readme-marker.png)\n",
    );
    let page = std::cell::RefCell::new(None);
    let shown = image.is_ok()
        && wait_until(Duration::from_secs(5), || {
            *page.borrow_mut() = capture_page(app);
            page.borrow().as_ref().is_some_and(|p| count_colour(p, MAGENTA) > 1000)
        });
    if let Some(page) = &*page.borrow() {
        report.keep(&output_dir(), "smoke-readme.png", page);
    }
    report.check(
        "a README edited on disk shows in About, with its image, without a re-run",
        shown && request() == before,
        format!(
            "{image:?}; magenta pixels {:?}; re-runs {}",
            page.borrow().as_ref().map(|p| count_colour(p, MAGENTA)),
            request() - before
        ),
    );

    let solid = |rgb: [f32; 3]| {
        format!(
            "void main() {{ fragColor = vec4({:.1}, {:.1}, {:.1}, 1.0); }}\n",
            rgb[0], rgb[1], rgb[2]
        )
    };

    // An edit on disk, as another editor would make it, re-runs the shader.
    let before = request();
    let _ = std::fs::write(&shader, solid([1.0, 0.0, 0.0]));
    let red = wait_until(Duration::from_secs(5), || {
        request() > before && is_colour(centre(app), [255, 0, 0])
    });
    report.check(
        "an edit on disk re-runs the shader",
        red,
        format!("centre {:?}", centre(app)),
    );

    // A broken edit: re-run, but the red version keeps running.
    let before = request();
    let _ = std::fs::write(&shader, "void main() { fragColor = vec4(0.0) }\n");
    let rerun = wait_until(Duration::from_secs(5), || request() > before);
    // A load announces its state at once (without a frame rate); the next
    // periodic status, within half a second, measures it.
    let kept = rerun
        && wait_until(Duration::from_secs(2), || {
            running() && is_colour(centre(app), [255, 0, 0])
        });
    report.check(
        "a broken edit keeps the last version that compiled running",
        kept,
        format!(
            "re-run {rerun}, centre {:?}, {:?}",
            centre(app),
            state.slot(0).last_status.lock().unwrap()
        ),
    );

    // A save through the interface's command fixes it. Orange, so a
    // swapped red and blue anywhere below would show.
    const ORANGE: [u8; 3] = [255, 128, 0];
    let before = request();
    invoke(
        app,
        "save_source",
        &serde_json::json!({
            "experiment": "smoke-check",
            "algorithm": alg,
            "file": "main.frag",
            "content": solid([1.0, 0.5, 0.0]),
        }),
    );
    let fixed = wait_until(Duration::from_secs(5), || {
        request() > before && is_colour(centre(app), ORANGE)
    });
    report.check(
        "saving through save_source re-runs the shader",
        fixed,
        format!("centre {:?}", centre(app)),
    );

    // Recording: two seconds through the interface's buttons.
    if simlab_core::runner::find_program("ffmpeg").is_none() {
        report.check("recording", true, "ffmpeg is not installed; skipped");
    } else {
        // ffmpeg creates the file when recording starts and finishes it
        // after the stop, so watch for it across both, then probe until it
        // reads as a complete video.
        let mut fps_while_recording = 0.0;
        let video = new_capture("mp4", Duration::from_secs(5), || {
            click(app, "Record video");
            std::thread::sleep(Duration::from_millis(2000));
            fps_while_recording = state
                .slot(0)
                .last_status
                .lock()
                .unwrap()
                .as_ref()
                .map_or(0.0, |s| s.fps);
            click(app, "Stop recording");
        });
        let mut probe = None;
        if let Some(path) = &video {
            wait_until(Duration::from_secs(15), || {
                probe = probe_video(path);
                probe.is_some()
            });
        }
        // About two seconds at 60 fps (the click round trips add a little).
        let frames = probe
            .as_deref()
            .and_then(|p| p.rsplit(',').next())
            .and_then(|n| n.parse::<u32>().ok())
            .unwrap_or(0);
        // A decoded frame shows the shader's colour (YUV round trip: a few
        // levels of error).
        let decoded = video
            .as_deref()
            .and_then(|path| decode_frame(path, 1.0))
            .and_then(|image| image.pixel(image.width / 2, image.height / 2));
        let colour_ok = decoded.is_some_and(|p| (0..3).all(|i| p[i].abs_diff(ORANGE[i]) <= 12));
        report.check(
            "recording writes an MP4 at 60 fps without slowing the display",
            (100..=200).contains(&frames) && fps_while_recording > 30.0 && colour_ok,
            format!(
                "{video:?}: {probe:?} (width,height,frames); {fps_while_recording:.0} fps while recording; \
                 decoded centre {decoded:?}"
            ),
        );
    }

    // A snapshot through the interface's button.
    let png = new_capture("png", Duration::from_secs(5), || click(app, "Save snapshot"));
    let image = png.as_deref().and_then(|p| Image::load_png(p).ok());
    let snapshot_ok = image
        .as_ref()
        .is_some_and(|i| is_colour(i.pixel(i.width / 2, i.height / 2), ORANGE));
    report.check(
        "a snapshot saves the output as a PNG",
        snapshot_ok,
        format!("{png:?}, {:?}", image.as_ref().map(|i| (i.width, i.height))),
    );

    // Keys reach a shader: red while Space is held, blue otherwise.
    let before = request();
    invoke(
        app,
        "save_source",
        &serde_json::json!({
            "experiment": "smoke-check",
            "algorithm": alg,
            "file": "main.frag",
            "content": "void main() { fragColor = keyDown(KEY_SPACE) ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 0.0, 1.0, 1.0); }\n",
        }),
    );
    let blue = wait_until(Duration::from_secs(5), || {
        request() > before && is_colour(centre(app), [0, 0, 255])
    });
    send_key(app, "down", "Space");
    let red = wait_until(Duration::from_secs(2), || is_colour(centre(app), [255, 0, 0]));
    send_key(app, "up", "Space");
    let released = wait_until(Duration::from_secs(2), || is_colour(centre(app), [0, 0, 255]));
    report.check(
        "keys reach a shader (keyDown)",
        blue && red && released,
        format!("before {blue}, held {red}, released {released}"),
    );

    // Video output: a Python program renders a clip offline, the app plays
    // it on a loop.
    match create_algorithm(&dir, "Clip", Template::PythonVideo, &sdk_root()) {
        Ok(_) => {
            std::thread::sleep(Duration::from_millis(800));
            click_text(app, "Smoke Check");
            std::thread::sleep(Duration::from_millis(600));
            click(app, "Open Clip");
            let status = |state: RunState| state_is(&state_of(app), state);
            let rendering = wait_until(Duration::from_secs(120), || status(RunState::Rendering));
            let playing = wait_until(Duration::from_secs(120), || {
                state
                    .slot(0)
                    .last_status
                    .lock()
                    .unwrap()
                    .as_ref()
                    .is_some_and(|s| s.state == RunState::Running && s.fps > 20.0)
            });
            let first = capture_output(app);
            std::thread::sleep(Duration::from_millis(300));
            let second = capture_output(app);
            let moving = matches!((&first, &second), (Some(a), Some(b)) if a != b);
            report.check(
                "video output: a clip renders, then plays on a loop",
                rendering && playing && moving,
                format!(
                    "rendering seen {rendering}, playing {playing}, moving {moving}; {:?}",
                    state.slot(0).last_status.lock().unwrap()
                ),
            );
        }
        Err(error) => report.check("video output", false, error.to_string()),
    }

    // TypeScript sketches: types stripped as served; errors at .ts lines.
    match create_algorithm(&dir, "Typed", Template::TsCanvas, &sdk_root()) {
        Ok(typed) => {
            std::thread::sleep(Duration::from_millis(800));
            click_text(app, "Smoke Check");
            std::thread::sleep(Duration::from_millis(600));
            click(app, "Open Typed");
            let runs = wait_until(Duration::from_secs(10), || {
                state
                    .slot(0)
                    .last_status
                    .lock()
                    .unwrap()
                    .as_ref()
                    .is_some_and(|s| s.state == RunState::Running && s.fps > 30.0)
            });
            let save = |content: &str| {
                invoke(
                    app,
                    "save_source",
                    &serde_json::json!({ "experiment": "smoke-check", "algorithm": typed, "file": "main.ts", "content": content }),
                )
            };
            // A second file, imported: its error is reported at its own line.
            let folder = dir.join(&typed);
            let _ = std::fs::write(
                folder.join("helper.ts"),
                "export function boom(x: number): number {\n  return (globalThis as any).nothing.here + x;\n}\n",
            );
            let manifest = std::fs::read_to_string(folder.join("algorithm.toml")).unwrap_or_default();
            let _ = std::fs::write(
                folder.join("algorithm.toml"),
                manifest.replace(r#"files = ["main.ts"]"#, r#"files = ["main.ts", "helper.ts"]"#),
            );
            std::thread::sleep(Duration::from_millis(600));
            save(
                "import { boom } from \"./helper.ts\";\n\nexport function draw(lab: Lab): void {\n  boom(lab.width);\n}\n",
            );
            let imported = wait_until(Duration::from_secs(5), || failed_with(app, "helper.ts:2:"));
            let imported_status = format!("{:?}", state.slot(0).last_status.lock().unwrap());
            // Line 5 throws; the generated JavaScript has it elsewhere.
            save(
                "type Point = { x: number };\nconst origin: Point = { x: 0 };\n\nexport function draw(lab: Lab): void {\n  (lab as any).boom(origin.x);\n}\n",
            );
            let runtime = wait_until(Duration::from_secs(5), || failed_with(app, "main.ts:5:"));
            let runtime_status = format!("{:?}", state.slot(0).last_status.lock().unwrap());
            save("export function draw(lab: Lab): void {\n  let x: number = ;\n}\n");
            let syntax = wait_until(Duration::from_secs(5), || failed_with(app, "main.ts:2:"));
            report.check(
                "TypeScript sketches run and import each other; errors point at their .ts lines",
                runs && imported && runtime && syntax,
                format!(
                    "ran {runs}; imported file's error {imported} ({imported_status}); runtime error {runtime} \
                     ({runtime_status}); syntax error {syntax} ({:?})",
                    state.slot(0).last_status.lock().unwrap()
                ),
            );
        }
        Err(error) => report.check("TypeScript sketches", false, error.to_string()),
    }

    click_text(app, "Experiments");
    std::thread::sleep(Duration::from_millis(300));
}

/// Whether the main pane reports an error whose message contains `needle`.
fn failed_with(app: &AppHandle, needle: &str) -> bool {
    app.state::<AppState>()
        .slot(0)
        .last_status
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|s| s.state == RunState::Error && s.message.as_deref().is_some_and(|m| m.contains(needle)))
}

/// The main pane's last reported state.
fn state_of(app: &AppHandle) -> Option<RunState> {
    app.state::<AppState>()
        .slot(0)
        .last_status
        .lock()
        .unwrap()
        .as_ref()
        .map(|s| s.state)
}

fn state_is(state: &Option<RunState>, expected: RunState) -> bool {
    *state == Some(expected)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn click_scripts_quote_labels_with_apostrophes_and_quotes() {
        assert_eq!(
            click_script("Open Cat's Eye and Star"),
            r#"document.querySelector("[aria-label=\"Open Cat's Eye and Star\"]")?.click()"#
        );
        assert_eq!(
            click_script(r#"Open "Quoted""#),
            r#"document.querySelector("[aria-label=\"Open \\\"Quoted\\\"\"]")?.click()"#
        );
    }
}
