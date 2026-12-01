//! Automated check of the four P0 pass criteria.
//!
//! Enabled with `P0_SELFTEST=1`. It drives the real window: clicks the source
//! toggle through the web UI, resizes the window, and synthesises mouse events
//! that travel AppKit → WKWebView → DOM → IPC → compositor and renderer.
//! Evidence (a JSON report and window screenshots) goes to `P0_SELFTEST_DIR`
//! (default `selftest-output/` in the working directory). With
//! `P0_SELFTEST_EXIT=1` the app quits afterwards, exit code 0 only if every
//! criterion passed.
//!
//! Screenshots use `screencapture -l <window id>`, which needs the Screen
//! Recording permission for whichever app launched this one; without it the
//! numeric checks still run.

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};

use objc2::MainThreadMarker;
use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSEventType, NSWindowOcclusionState};
use objc2_foundation::{NSProcessInfo, NSSize};
use p0_shared::protocol::PointerKind;
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::native_layer::{LayerReport, with_layer};
use crate::state::{AppState, PaneRect, Source};

pub fn enabled() -> bool {
    std::env::var_os("P0_SELFTEST").is_some()
}

#[derive(Debug, Serialize)]
struct Criterion {
    id: u8,
    name: &'static str,
    passed: bool,
    checks: Vec<Check>,
    screenshots: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Outcome {
    Pass,
    Fail,
    /// Could not be checked here (e.g. no Screen Recording permission).
    Skipped,
}

#[derive(Debug, Serialize)]
struct Check {
    what: String,
    outcome: Outcome,
    detail: String,
}

#[derive(Debug, Serialize)]
struct Report {
    all_passed: bool,
    /// Set when the checks could not run at all (window not on screen).
    blocked: Option<String>,
    screen_recording_allowed: bool,
    criteria: Vec<Criterion>,
    /// Informational measurements that are not pass/fail.
    observations: Vec<String>,
}

impl Criterion {
    fn new(id: u8, name: &'static str) -> Self {
        Self {
            id,
            name,
            passed: true,
            checks: Vec::new(),
            screenshots: Vec::new(),
        }
    }

    fn check(&mut self, what: impl Into<String>, passed: bool, detail: impl Into<String>) {
        let outcome = if passed { Outcome::Pass } else { Outcome::Fail };
        self.record(what.into(), outcome, detail.into());
    }

    fn skip(&mut self, what: impl Into<String>, detail: impl Into<String>) {
        self.record(what.into(), Outcome::Skipped, detail.into());
    }

    fn record(&mut self, what: String, outcome: Outcome, detail: String) {
        tracing::info!(criterion = self.id, ?outcome, %what, %detail, "selftest check");
        self.passed &= outcome != Outcome::Fail;
        self.checks.push(Check { what, outcome, detail });
    }
}

pub fn spawn(app: AppHandle, state: Arc<AppState>) {
    std::thread::Builder::new()
        .name("selftest".into())
        .spawn(move || {
            let out_dir = std::env::var_os("P0_SELFTEST_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|| PathBuf::from("selftest-output"));
            let _ = std::fs::create_dir_all(&out_dir);

            let report = run(&app, &state, &out_dir);
            let path = out_dir.join("report.json");
            match serde_json::to_string_pretty(&report) {
                Ok(json) => {
                    let _ = std::fs::write(&path, json);
                }
                Err(error) => tracing::error!(%error, "could not serialise report"),
            }
            for c in &report.criteria {
                tracing::info!(id = c.id, passed = c.passed, name = c.name, "SELFTEST RESULT");
            }
            tracing::info!(all_passed = report.all_passed, report = %path.display(), "SELFTEST DONE");

            if std::env::var_os("P0_SELFTEST_EXIT").is_some() {
                // Give the log a moment to flush, then quit through Tauri so
                // the renderer is shut down cleanly.
                std::thread::sleep(Duration::from_millis(200));
                let code = match (&report.blocked, report.all_passed) {
                    (Some(_), _) => 2,
                    (None, true) => 0,
                    (None, false) => 1,
                };
                app.exit(code);
            }
        })
        .expect("spawn selftest thread");
}

// ----------------------------------------------------------------- helpers --

/// Runs `f` on the main thread and waits for its result.
fn on_main<R: Send + 'static>(app: &AppHandle, f: impl FnOnce() -> R + Send + 'static) -> Option<R> {
    let (tx, rx) = mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = tx.send(f());
    })
    .ok()?;
    rx.recv_timeout(Duration::from_secs(5)).ok()
}

fn wait_until(timeout: Duration, mut condition: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if condition() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    condition()
}

fn layer_report(app: &AppHandle) -> Option<LayerReport> {
    on_main(app, || with_layer(|layer| layer.report())).flatten()
}

/// Largest per-edge difference between the native view and the UI's pane.
fn misalignment(layer: &LayerReport, pane: &PaneRect) -> f64 {
    let [x, y, w, h] = layer.frame_in_page;
    [
        (x - pane.x).abs(),
        (y - pane.y).abs(),
        (x + w - pane.x - pane.width).abs(),
        (y + h - pane.y - pane.height).abs(),
    ]
    .into_iter()
    .fold(0.0, f64::max)
}

fn window_number(app: &AppHandle) -> Option<isize> {
    on_main(app, || with_layer(|layer| layer.window().map(|w| w.windowNumber())).flatten()).flatten()
}

/// Captures just this window (no shadow) into `dir/name`. Returns the file
/// name on success.
fn screenshot(app: &AppHandle, dir: &Path, name: &str) -> Option<String> {
    let id = window_number(app)?;
    let path = dir.join(name);
    let status = std::process::Command::new("screencapture")
        .args(["-x", "-o", &format!("-l{id}")])
        .arg(&path)
        .status()
        .ok()?;
    (status.success() && path.exists()).then(|| name.to_owned())
}

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    /// True if this process (or the app responsible for it) may capture the
    /// screen. Never prompts.
    fn CGPreflightScreenCaptureAccess() -> bool;
}

fn screen_recording_allowed() -> bool {
    // SAFETY: a side-effect-free CoreGraphics query.
    unsafe { CGPreflightScreenCaptureAccess() }
}

/// Whether any part of the window is visible on screen. A locked screen, a
/// sleeping display or another Space all make this false, and then Core
/// Animation hands out no drawables and WebKit drops input.
fn window_visible(app: &AppHandle) -> bool {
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

fn files_differ(dir: &Path, a: &str, b: &str) -> Option<bool> {
    Some(std::fs::read(dir.join(a)).ok()? != std::fs::read(dir.join(b)).ok()?)
}

fn click_source(app: &AppHandle, source: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("document.querySelector('[data-source=\"{source}\"]').click()"));
    }
}

fn set_content_size(app: &AppHandle, width: f64, height: f64) -> bool {
    on_main(app, move || {
        with_layer(|layer| {
            if let Some(window) = layer.window() {
                window.setContentSize(NSSize::new(width, height));
            }
        })
    })
    .flatten()
    .is_some()
}

/// Synthesises one mouse event at a point given relative to the native
/// layer's top-left corner (points) and sends it through the window, exactly
/// where a real click would enter. WebKit then maps it into the page itself.
fn send_mouse(app: &AppHandle, kind: NSEventType, x: f64, y: f64) -> bool {
    on_main(app, move || {
        with_layer(|layer| {
            let window = layer.window()?;
            let location = layer.layer_point_to_window(x, y);
            let pressure = if kind == NSEventType::LeftMouseUp || kind == NSEventType::MouseMoved {
                0.0
            } else {
                1.0
            };
            let event = NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
                kind,
                location,
                NSEventModifierFlags::empty(),
                NSProcessInfo::processInfo().systemUptime(),
                window.windowNumber(),
                None,
                0,
                if kind == NSEventType::MouseMoved { 0 } else { 1 },
                pressure,
            )?;
            window.sendEvent(&event);
            Some(())
        })
        .flatten()
    })
    .flatten()
    .is_some()
}

fn bring_to_front(app: &AppHandle) {
    on_main(app, || {
        let mtm = MainThreadMarker::new().expect("main thread");
        NSApplication::sharedApplication(mtm).activate();
        with_layer(|layer| {
            if let Some(window) = layer.window() {
                window.makeKeyAndOrderFront(None);
            }
        });
    });
}

// -------------------------------------------------------------------- run --

fn run(app: &AppHandle, state: &AppState, dir: &Path) -> Report {
    let mut observations = Vec::new();
    let screen_recording = screen_recording_allowed();
    bring_to_front(app);

    if !wait_until(Duration::from_secs(10), || window_visible(app)) {
        let reason = "the window is not visible on screen (screen locked, display asleep, or another Space); \
                      the checks need a visible window"
            .to_owned();
        tracing::error!(%reason, "selftest blocked");
        return Report {
            all_passed: false,
            blocked: Some(reason),
            screen_recording_allowed: screen_recording,
            criteria: Vec::new(),
            observations,
        };
    }

    // Startup: the UI reported the pane, the compositor is drawing, and the
    // renderer has adopted a surface.
    let ready = wait_until(Duration::from_secs(20), || {
        state.pane.lock().unwrap().seq > 0
            && state.stats.frames.load(Ordering::Relaxed) > 30
            && state.display.lock().unwrap().is_some()
            && state.stats.child_frames.load(Ordering::Relaxed) > 0
            && state.ui_report.lock().unwrap().is_some()
    });
    observations.push(format!("startup ready: {ready}"));
    observations.push(format!("layer report: {:?}", layer_report(app)));
    observations.push(format!("ui report: {:?}", state.ui_report.lock().unwrap()));
    // Let the first debounced surface resize settle.
    std::thread::sleep(Duration::from_millis(400));

    let c1 = check_cutout(app, state, dir);
    let c2 = check_shader(app, state, dir);
    let c3 = check_process(app, state, dir);
    let c4 = check_resize_and_input(app, state, dir, &mut observations);

    let criteria = vec![c1, c2, c3, c4];
    Report {
        all_passed: criteria.iter().all(|c| c.passed),
        blocked: None,
        screen_recording_allowed: screen_recording,
        criteria,
        observations,
    }
}

/// 1. A Tauri window shows a web-built interface whose output pane is a
///    transparent cut-out.
fn check_cutout(app: &AppHandle, state: &AppState, dir: &Path) -> Criterion {
    // The picture for this criterion is taken with criterion 2's captures.
    let _ = dir;
    let mut c = Criterion::new(1, "web-built interface with a transparent cut-out");
    let ui = state.ui_report.lock().unwrap().clone();
    c.check(
        "UI reported its layout and styling",
        ui.is_some() && state.pane_rect().is_some(),
        format!("pane rect {:?}", state.pane_rect()),
    );
    if let Some(ui) = ui {
        let transparent = |css: &str| css == "rgba(0, 0, 0, 0)" || css == "transparent";
        c.check(
            "pane paints no background",
            transparent(&ui.pane_background),
            format!("pane background: {}", ui.pane_background),
        );
        c.check(
            "page body paints no background",
            transparent(&ui.body_background),
            format!("body background: {}", ui.body_background),
        );
    }
    let report = layer_report(app);
    let draws = report.as_ref().and_then(|r| r.webview_draws_background);
    c.check(
        "WKWebView drawsBackground is off",
        draws == Some(false),
        format!("drawsBackground = {draws:?}"),
    );
    c
}

/// 2. A wgpu surface (a CAMetalLayer) sits under the web view and shows an
///    animated shader in that cut-out.
fn check_shader(app: &AppHandle, state: &AppState, dir: &Path) -> Criterion {
    let mut c = Criterion::new(2, "CAMetalLayer under the web view shows an animated shader");
    click_source(app, "shader");
    wait_until(Duration::from_secs(2), || state.source() == Source::Shader);

    let report = layer_report(app);
    c.check(
        "native view's layer is a CAMetalLayer",
        report.as_ref().is_some_and(|r| r.layer_is_metal),
        format!("{report:?}"),
    );
    c.check(
        "native view is ordered below the web view",
        report.as_ref().is_some_and(|r| r.below_webview),
        "subview order in wry's parent view",
    );
    if let (Some(report), Some(pane)) = (&report, state.pane_rect()) {
        let off = misalignment(report, &pane);
        c.check(
            "native view matches the pane rect",
            off <= 0.5,
            format!("max edge difference {off:.2} pt"),
        );
    }

    let before = state.stats.frames.load(Ordering::Relaxed);
    let t0 = Instant::now();
    std::thread::sleep(Duration::from_secs(2));
    let fps = (state.stats.frames.load(Ordering::Relaxed) - before) as f64 / t0.elapsed().as_secs_f64();
    c.check(
        "compositor presents at display rate",
        fps >= 50.0,
        format!("{fps:.1} frames per second"),
    );

    let a = screenshot(app, dir, "c2-shader-a.png");
    std::thread::sleep(Duration::from_millis(300));
    let b = screenshot(app, dir, "c2-shader-b.png");
    match (a, b) {
        (Some(a), Some(b)) => {
            let differ = files_differ(dir, &a, &b);
            c.check(
                "two window captures 300 ms apart differ (animation visible)",
                differ == Some(true),
                format!("differ = {differ:?}"),
            );
            c.screenshots.extend([a, b]);
        }
        _ if !screen_recording_allowed() => c.skip(
            "two window captures 300 ms apart differ (animation visible)",
            "no Screen Recording permission for the launching app, so the composited window cannot be captured",
        ),
        _ => c.check("window captures", false, "screencapture failed"),
    }
    c
}

/// 3. A separate process renders into a shared IOSurface, and the app
///    displays it in the same pane.
fn check_process(app: &AppHandle, state: &AppState, dir: &Path) -> Criterion {
    let mut c = Criterion::new(3, "separate process renders into a shared IOSurface shown in the pane");
    click_source(app, "process");
    let switched = wait_until(Duration::from_secs(2), || {
        state.source() == Source::Process && state.stats.shown_generation.load(Ordering::Relaxed) > 0
    });
    c.check(
        "UI toggle switched the pane to the process source",
        switched,
        format!(
            "source {:?}, showing surface generation {}",
            state.source(),
            state.stats.shown_generation.load(Ordering::Relaxed)
        ),
    );

    let pid = state.host.get().map(|h| h.child_pid());
    c.check(
        "renderer is a separate, running process",
        pid.is_some_and(|p| p != std::process::id()) && state.stats.child_alive.load(Ordering::Relaxed),
        format!("app pid {}, renderer pid {pid:?}", std::process::id()),
    );

    // Read the shared surface's pixels on the CPU: the renderer's picture
    // must be there, and it must change over time.
    let grant = state.display.lock().unwrap().clone();
    if let Some(grant) = grant {
        let (w, h) = (grant.surface.width(), grant.surface.height());
        let probe = |s: &p0_shared::SharedSurface| {
            [(w / 2, h / 2), (w / 3, h / 2), (w / 2, h / 3), (2 * w / 3, 2 * h / 3)]
                .map(|(x, y)| s.read_pixel(x, y).unwrap_or_default())
        };
        let first = probe(&grant.surface);
        std::thread::sleep(Duration::from_millis(250));
        let second = probe(&grant.surface);
        c.check(
            "shared surface holds rendered pixels",
            first.iter().any(|p| p[..3] != [0, 0, 0]),
            format!("BGRA samples {first:?}"),
        );
        c.check(
            "shared surface content changes over time",
            first != second,
            format!("later samples {second:?}"),
        );
        c.check(
            "renderer reports frames",
            state.stats.child_frames.load(Ordering::Relaxed) > 0,
            format!("{} frames", state.stats.child_frames.load(Ordering::Relaxed)),
        );
        c.check(
            "shared surface matches the pane's pixel size",
            state.pane_rect().is_some_and(|p| p.pixel_size() == (w, h)),
            format!("surface {w}x{h}, pane {:?}", state.pane_rect().map(|p| p.pixel_size())),
        );
    } else {
        c.check("renderer adopted a surface", false, "no surface granted");
    }

    std::thread::sleep(Duration::from_millis(200));
    if let Some(shot) = screenshot(app, dir, "c3-process.png") {
        c.screenshots.push(shot);
    }
    c
}

/// 4. The surface stays aligned with the cut-out when the window resizes,
///    and pointer input reaches it.
fn check_resize_and_input(
    app: &AppHandle,
    state: &AppState,
    dir: &Path,
    observations: &mut Vec<String>,
) -> Criterion {
    let mut c = Criterion::new(4, "stays aligned on resize; pointer input reaches it");

    // (a) Settled alignment after discrete resizes.
    let sizes = [(1000.0, 680.0), (1320.0, 860.0), (860.0, 600.0), (1200.0, 780.0)];
    let mut worst: f64 = 0.0;
    let mut surfaces_followed = true;
    for (i, (w, h)) in sizes.into_iter().enumerate() {
        let seq = state.pane.lock().unwrap().seq;
        set_content_size(app, w, h);
        let reported = wait_until(Duration::from_secs(2), || state.pane.lock().unwrap().seq > seq);
        std::thread::sleep(Duration::from_millis(150));
        let pane = state.pane_rect();
        let off = match (layer_report(app), pane) {
            (Some(layer), Some(pane)) => misalignment(&layer, &pane),
            _ => f64::INFINITY,
        };
        worst = worst.max(off);
        // The shared surface is reallocated after the debounce and adopted.
        let followed = wait_until(Duration::from_secs(3), || {
            let shown = state.display.lock().unwrap().clone();
            match (shown, state.pane_rect()) {
                (Some(g), Some(p)) => (g.surface.width(), g.surface.height()) == p.pixel_size(),
                _ => false,
            }
        });
        surfaces_followed &= followed;
        observations.push(format!(
            "resize {i}: content {w}x{h} pt, ui reported {reported}, edge difference {off:.2} pt, surface followed {followed}"
        ));
        if i == 1 {
            std::thread::sleep(Duration::from_millis(150));
            if let Some(shot) = screenshot(app, dir, "c4-resized-large.png") {
                c.screenshots.push(shot);
            }
        }
    }
    c.check(
        "native view matches the pane after each resize",
        worst <= 0.5,
        format!("worst edge difference {worst:.2} pt over {} sizes", sizes.len()),
    );
    c.check(
        "shared surface is reallocated to the new pane size and adopted",
        surfaces_followed,
        "renderer re-fetched the surface after every resize",
    );

    // (b) A drag-like sequence: 45 steps, 16 ms apart, sampling the native
    // view against the UI's latest rect. Informational: the UI's report always
    // trails the window by an IPC round trip, so this bounds the lag.
    let mut samples = Vec::new();
    for step in 0..45 {
        let t = step as f64 / 44.0;
        let (w, h) = (1200.0 - 260.0 * (t * std::f64::consts::PI).sin(), 780.0 - 140.0 * t);
        set_content_size(app, w, h);
        std::thread::sleep(Duration::from_millis(16));
        if let (Some(layer), Some(pane)) = (layer_report(app), state.pane_rect()) {
            samples.push(misalignment(&layer, &pane));
        }
        if step == 22
            && let Some(shot) = screenshot(app, dir, "c4-mid-drag.png") {
                c.screenshots.push(shot);
            }
    }
    let over = samples.iter().filter(|&&d| d > 1.0).count();
    let max = samples.iter().copied().fold(0.0, f64::max);
    observations.push(format!(
        "drag-like resize: {} samples, {over} with >1 pt between native view and last UI report, max {max:.1} pt",
        samples.len()
    ));
    wait_until(Duration::from_millis(500), || false);
    if let (Some(layer), Some(pane)) = (layer_report(app), state.pane_rect()) {
        let off = misalignment(&layer, &pane);
        c.check(
            "aligned again once the drag stops",
            off <= 0.5,
            format!("edge difference {off:.2} pt"),
        );
    }

    // (c) Pointer input, which doubles as an independent alignment check.
    // Clicks are aimed at points on the *native layer* (from its AppKit
    // frame); WebKit maps them into the page and the UI reports them relative
    // to the *pane*. If layer and cut-out coincide, the numbers match.
    bring_to_front(app);
    std::thread::sleep(Duration::from_millis(200));
    let Some(pane) = state.pane_rect() else {
        c.check("pointer", false, "no pane rect");
        return c;
    };
    let Some((lw, lh)) = on_main(app, || with_layer(|l| l.layer_size())).flatten() else {
        c.check("pointer", false, "no native layer");
        return c;
    };
    let surface_size = state.host.get().map(|h| h.surface_size()).unwrap_or((0, 0));
    let to_surface = |x: f64, y: f64| {
        (
            (x / pane.width * f64::from(surface_size.0)) as f32,
            (y / pane.height * f64::from(surface_size.1)) as f32,
        )
    };

    let (cx, cy) = (lw / 2.0, lh / 2.0);
    let steps: [(NSEventType, f64, f64, PointerKind, &str); 7] = [
        // Near the layer's top-left and bottom-right corners: alignment probes.
        (NSEventType::LeftMouseDown, 8.0, 8.0, PointerKind::Down, "layer top-left + (8, 8)"),
        (NSEventType::LeftMouseUp, 8.0, 8.0, PointerKind::Up, "layer top-left + (8, 8)"),
        (NSEventType::LeftMouseDown, lw - 8.0, lh - 8.0, PointerKind::Down, "layer bottom-right - (8, 8)"),
        (NSEventType::LeftMouseUp, lw - 8.0, lh - 8.0, PointerKind::Up, "layer bottom-right - (8, 8)"),
        // A press-drag-release in the middle.
        (NSEventType::LeftMouseDown, cx, cy, PointerKind::Down, "layer centre"),
        (NSEventType::LeftMouseDragged, cx + 40.0, cy + 24.0, PointerKind::Move, "drag"),
        (NSEventType::LeftMouseUp, cx + 40.0, cy + 24.0, PointerKind::Up, "release"),
    ];
    let mut worst_offset: f32 = 0.0;
    for (event, x, y, kind, label) in steps {
        let acks_before = state.stats.pointer_acks.load(Ordering::Relaxed);
        let sent = send_mouse(app, event, x, y);
        let (ex, ey) = to_surface(x, y);
        let acked = wait_until(Duration::from_secs(1), || {
            state.stats.pointer_acks.load(Ordering::Relaxed) > acks_before
                && state.last_ack.lock().unwrap().is_some_and(|a| a.kind == kind)
        });
        let last = *state.last_ack.lock().unwrap();
        let offset = last.map_or(f32::INFINITY, |a| (a.x - ex).abs().max((a.y - ey).abs()));
        worst_offset = worst_offset.max(offset);
        c.check(
            format!("{kind:?} at {label} reaches the renderer at the same spot"),
            sent && acked && offset <= 2.0,
            format!("expected ({ex:.0}, {ey:.0}) surface px, renderer got {last:?}"),
        );
        let p = *state.pointer.lock().unwrap();
        let (px, py) = ((x * pane.scale) as f32, (y * pane.scale) as f32);
        c.check(
            format!("{kind:?} at {label} reaches the app's shader at the same spot"),
            (p.x - px).abs() <= 2.0 && (p.y - py).abs() <= 2.0,
            format!("expected ({px:.0}, {py:.0}) drawable px, got ({:.0}, {:.0})", p.x, p.y),
        );
        if kind == PointerKind::Move
            && let Some(shot) = screenshot(app, dir, "c4-pointer-process.png") {
                c.screenshots.push(shot);
            }
    }
    observations.push(format!(
        "pointer: worst offset between where the layer was clicked and where the page reported it: {worst_offset:.1} surface px"
    ));

    // Same pointer over the app's own shader, for the picture.
    click_source(app, "shader");
    wait_until(Duration::from_secs(1), || state.source() == Source::Shader);
    send_mouse(app, NSEventType::LeftMouseDown, cx - 60.0, cy - 30.0);
    std::thread::sleep(Duration::from_millis(250));
    if let Some(shot) = screenshot(app, dir, "c4-pointer-shader.png") {
        c.screenshots.push(shot);
    }
    send_mouse(app, NSEventType::LeftMouseUp, cx - 60.0, cy - 30.0);
    c
}
