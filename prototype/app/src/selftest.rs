//! Automated check of the four P0 pass criteria.
//!
//! Enabled with `P0_SELFTEST=1`. It drives the real window: clicks the source
//! toggle through the web UI, resizes the window, and synthesises mouse events
//! that travel AppKit → WKWebView → DOM → IPC → compositor and renderer.
//!
//! Visual evidence comes from two captures that need no Screen Recording
//! permission (see `capture.rs`): the compositor's own output frame, and
//! WebKit's snapshot of the page. Layering the page over the output at the
//! native view's AppKit frame reconstructs the window, and the transparent
//! hole WebKit drew is compared with that frame pixel by pixel.
//!
//! Output: `P0_SELFTEST_DIR` (default `selftest-output/`) gets `report.json`
//! and PNGs. With `P0_SELFTEST_EXIT=1` the app quits afterwards with exit
//! code 0 (all passed), 1 (something failed) or 2 (could not run).

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};

use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSApplication, NSEvent, NSEventModifierFlags, NSEventType, NSFloatingWindowLevel, NSNormalWindowLevel,
    NSWindowOcclusionState,
};
use objc2_foundation::{NSProcessInfo, NSSize};
use p0_shared::protocol::PointerKind;
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::capture::{self, Image};
use crate::native_layer::{LayerReport, with_layer};
use crate::state::{AppState, PaneRect, Source};

/// Edge colours the two sources draw around their output (see the WGSL).
const SHADER_EDGE: [u8; 3] = [0, 255, 255];
const RENDERER_EDGE: [u8; 3] = [255, 0, 255];
/// Window background from `tauri.conf.json`, used as the composite's base.
const WINDOW_BG: [u8; 4] = [0x0d, 0x0f, 0x13, 255];

pub fn enabled() -> bool {
    std::env::var_os("P0_SELFTEST").is_some()
}

#[derive(Debug, Serialize)]
struct Criterion {
    id: u8,
    name: &'static str,
    passed: bool,
    checks: Vec<Check>,
    images: Vec<String>,
}

#[derive(Debug, Serialize)]
struct Check {
    what: String,
    passed: bool,
    detail: String,
}

#[derive(Debug, Serialize)]
struct Report {
    all_passed: bool,
    /// Set when the checks could not run at all (window not on screen).
    blocked: Option<String>,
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
            images: Vec::new(),
        }
    }

    fn check(&mut self, what: impl Into<String>, passed: bool, detail: impl Into<String>) {
        let (what, detail) = (what.into(), detail.into());
        tracing::info!(criterion = self.id, passed, %what, %detail, "selftest check");
        self.passed &= passed;
        self.checks.push(Check { what, passed, detail });
    }

    /// Saves `image` as evidence and lists it under this criterion.
    fn keep(&mut self, dir: &Path, name: &str, image: &Image) {
        match image.save_png(&dir.join(name)) {
            Ok(()) => self.images.push(name.to_owned()),
            Err(error) => tracing::warn!(%error, name, "could not save image"),
        }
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
            // The real path when we are the active app; otherwise straight to
            // the web view (see `NativeLayer::deliver_to_webview`).
            let mtm = MainThreadMarker::new().expect("main thread");
            // `P0_SELFTEST_DIRECT_EVENTS=1` forces the fallback, to test it.
            let force_direct = std::env::var_os("P0_SELFTEST_DIRECT_EVENTS").is_some();
            if NSApplication::sharedApplication(mtm).isActive() && !force_direct {
                window.sendEvent(&event);
            } else {
                layer.deliver_to_webview(&event);
            }
            Some(())
        })
        .flatten()
    })
    .flatten()
    .is_some()
}

/// Keeps the window above other apps' windows without taking focus.
///
/// Since macOS 14, activation is cooperative: while the user is working in
/// another app, `activate()` is declined and our window can sit behind theirs.
/// A covered window gets its drawables throttled, which would starve the
/// compositor. Floating for the duration of the check avoids that.
fn set_floating(app: &AppHandle, floating: bool) {
    on_main(app, move || {
        with_layer(|layer| {
            if let Some(window) = layer.window() {
                window.setLevel(if floating { NSFloatingWindowLevel } else { NSNormalWindowLevel });
                window.orderFrontRegardless();
            }
        })
    });
}

/// Frames presented per second over `window`.
fn measure_fps(state: &AppState, window: Duration) -> f64 {
    let before = state.stats.frames.load(Ordering::Relaxed);
    let t0 = Instant::now();
    std::thread::sleep(window);
    (state.stats.frames.load(Ordering::Relaxed) - before) as f64 / t0.elapsed().as_secs_f64()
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

// ---------------------------------------------------------------- captures --

/// The compositor's next output frame, exactly as drawn into the pane.
fn capture_output(state: &AppState) -> Option<Image> {
    let (tx, rx) = mpsc::channel();
    state.capture_requests.lock().unwrap().push(tx);
    rx.recv_timeout(Duration::from_secs(2)).ok()
}

/// WebKit's snapshot of the page.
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

fn close_to(px: Option<[u8; 4]>, rgb: [u8; 3], tolerance: u8) -> bool {
    px.is_some_and(|p| (0..3).all(|i| p[i].abs_diff(rgb[i]) <= tolerance))
}

/// The window rebuilt from the two captures, and the pixel-level comparison
/// between WebKit's cut-out and the native view's AppKit frame.
struct Composite {
    image: Image,
    /// The cut-out WebKit drew, in composite pixels: left, top, right, bottom.
    hole: Option<[i64; 4]>,
    /// The native view's frame, in composite pixels.
    layer: [i64; 4],
    /// Largest edge difference between the two, in device pixels.
    edge_error: Option<i64>,
    /// How the snapshot was placed, for the report.
    note: String,
}

fn compose(app: &AppHandle, output: &Image, page: &Image) -> Option<Composite> {
    let report = layer_report(app)?;
    let [bounds_w, bounds_h] = report.webview_bounds;
    let scale = f64::from(page.width) / bounds_w;

    // The snapshot is in *page* coordinates: WebKit returns an image the
    // size of the whole web view but draws the page viewport from its top
    // edge, leaving the obscured strip as transparent rows at the bottom
    // (observed on macOS 27). So it belongs at the viewport origin.
    let page_y_pt = report.viewport_origin[1];
    let page_y = (page_y_pt * scale).round() as i64;

    let px = |v: f64| (v * scale).round() as i64;
    let [fx, fy, fw, fh] = report.frame_in_webview;
    let layer = [px(fx), px(fy), px(fx + fw), px(fy + fh)];

    let mut image = Image::filled(px(bounds_w) as u32, px(bounds_h) as u32, WINDOW_BG);
    image.paste_scaled(output, layer[0], layer[1], (layer[2] - layer[0]) as u32, (layer[3] - layer[1]) as u32);
    image.blend_over(page, 0, page_y);

    // Walk out from the layer's centre in the snapshot to find the hole.
    let centre = ((layer[0] + layer[2]) / 2, (layer[1] + layer[3]) / 2 - page_y);
    let hole = (centre.0 >= 0 && centre.1 >= 0)
        .then(|| capture::find_hole(page, centre.0 as u32, centre.1 as u32))
        .flatten()
        .map(|[l, t, r, b]| [i64::from(l), i64::from(t) + page_y, i64::from(r), i64::from(b) + page_y]);
    let edge_error = hole.map(|h| (0..4).map(|i| (h[i] - layer[i]).abs()).max().unwrap_or(0));

    Some(Composite {
        image,
        hole,
        layer,
        edge_error,
        note: format!(
            "snapshot {}x{} px at scale {scale}, placed {page_y_pt} pt down (web view {bounds_w}x{bounds_h} pt)",
            page.width, page.height
        ),
    })
}

/// Captures both sources, saves the composite, and checks the cut-out.
fn check_alignment_from_pixels(c: &mut Criterion, app: &AppHandle, state: &AppState, dir: &Path, name: &str) {
    let t0 = Instant::now();
    let output = capture_output(state);
    let t_output = t0.elapsed();
    let page = capture_page(app);
    let t_page = t0.elapsed() - t_output;
    let status = format!(
        "output {} after {t_output:?}, page {} after {t_page:?}",
        if output.is_some() { "ok" } else { "missing" },
        if page.is_some() { "ok" } else { "missing" },
    );
    let (Some(output), Some(page)) = (output, page) else {
        c.check("captured output and page", false, status);
        return;
    };
    let Some(comp) = compose(app, &output, &page) else {
        c.check("built the window composite", false, "no layer report");
        return;
    };
    c.keep(dir, name, &comp.image);
    c.check(
        "the cut-out WebKit drew lines up with the native layer (pixels)",
        comp.edge_error.is_some_and(|e| e <= 1),
        format!(
            "hole {:?} vs layer {:?} (composite px), max edge error {:?} px; {}",
            comp.hole, comp.layer, comp.edge_error, comp.note
        ),
    );
}

// -------------------------------------------------------------------- run --

fn run(app: &AppHandle, state: &AppState, dir: &Path) -> Report {
    set_floating(app, true);
    bring_to_front(app);
    let report = run_checks(app, state, dir);
    set_floating(app, false);
    report
}

fn blocked(reason: &str, observations: Vec<String>) -> Report {
    tracing::error!(reason, "selftest blocked");
    Report {
        all_passed: false,
        blocked: Some(reason.to_owned()),
        criteria: Vec::new(),
        observations,
    }
}

fn run_checks(app: &AppHandle, state: &AppState, dir: &Path) -> Report {
    let mut observations = Vec::new();

    if !wait_until(Duration::from_secs(10), || window_visible(app)) {
        return blocked(
            "the window is not visible on screen (screen locked, display asleep, or another Space)",
            observations,
        );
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
    // Visible is not enough: a mostly covered window is throttled. Require
    // the compositor to actually be running at a healthy rate.
    let mut fps = 0.0;
    let healthy = wait_until(Duration::from_secs(8), || {
        fps = measure_fps(state, Duration::from_millis(500));
        fps >= 30.0
    });
    observations.push(format!("render health before checks: {fps:.1} fps"));
    let active = on_main(app, || NSApplication::sharedApplication(MainThreadMarker::new().expect("main")).isActive());
    observations.push(format!(
        "app active: {active:?} (if not, synthetic clicks go straight to the web view instead of through NSWindow)"
    ));
    if !healthy {
        return blocked(
            "the compositor is throttled (window covered by another window?); the checks need it drawing at display rate",
            observations,
        );
    }
    observations.push(format!("layer report: {:?}", layer_report(app)));
    observations.push(format!("ui report: {:?}", state.ui_report.lock().unwrap()));
    // Let the first debounced surface resize settle.
    std::thread::sleep(Duration::from_millis(400));

    let c1 = check_cutout(app, state, dir);
    let (c2, shader_frame) = check_shader(app, state, dir);
    let c3 = check_process(app, state, dir, shader_frame.as_ref());
    let c4 = check_resize_and_input(app, state, dir, &mut observations);

    let criteria = vec![c1, c2, c3, c4];
    Report {
        all_passed: criteria.iter().all(|c| c.passed),
        blocked: None,
        criteria,
        observations,
    }
}

/// 1. A Tauri window shows a web-built interface whose output pane is a
///    transparent cut-out.
fn check_cutout(app: &AppHandle, state: &AppState, dir: &Path) -> Criterion {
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
            "pane and page body paint no background (computed style)",
            transparent(&ui.pane_background) && transparent(&ui.body_background),
            format!("pane {}, body {}", ui.pane_background, ui.body_background),
        );
    }
    let report = layer_report(app);
    let draws = report.as_ref().and_then(|r| r.webview_draws_background);
    c.check(
        "WKWebView drawsBackground is off",
        draws == Some(false),
        format!("drawsBackground = {draws:?}"),
    );

    // Rendered proof: WebKit's own snapshot has a transparent hole inside
    // otherwise opaque UI.
    match (capture_page(app), state.pane_rect()) {
        (Some(page), Some(pane)) => {
            let scale = pane.scale;
            let (pane_cx, pane_cy) = (pane.x + pane.width / 2.0, pane.y + pane.height / 2.0);
            // The snapshot is in page coordinates (see `compose`).
            let hole = capture::find_hole(&page, (pane_cx * scale) as u32, (pane_cy * scale) as u32);
            let ui_alpha = page.pixel((120.0 * scale) as u32, (pane_cy * scale) as u32).map(|p| p[3]);
            c.check(
                "WebKit's snapshot shows the pane as a transparent hole in opaque UI",
                hole.is_some() && ui_alpha == Some(255),
                format!(
                    "snapshot {}x{} px, hole {hole:?}, code-pane alpha {ui_alpha:?}",
                    page.width, page.height
                ),
            );
            c.keep(dir, "c1-page-snapshot.png", &page);
        }
        _ => c.check("WebKit snapshot of the page", false, "snapshot failed"),
    }
    c
}

/// 2. A wgpu surface (a CAMetalLayer) sits under the web view and shows an
///    animated shader in that cut-out.
fn check_shader(app: &AppHandle, state: &AppState, dir: &Path) -> (Criterion, Option<Image>) {
    let mut c = Criterion::new(2, "CAMetalLayer under the web view shows an animated shader");
    click_source(app, "shader");
    wait_until(Duration::from_secs(2), || state.source() == Source::Shader);

    let report = layer_report(app);
    c.check(
        "native view's layer is a CAMetalLayer, ordered below the web view",
        report.as_ref().is_some_and(|r| r.layer_is_metal && r.below_webview),
        format!("{report:?}"),
    );
    if let (Some(report), Some(pane)) = (&report, state.pane_rect()) {
        let off = misalignment(report, &pane);
        c.check(
            "native view matches the pane rect (geometry)",
            off <= 0.5,
            format!("max edge difference {off:.2} pt"),
        );
    }

    let fps = measure_fps(state, Duration::from_secs(2));
    c.check(
        "compositor presents at display rate",
        fps >= 50.0,
        format!("{fps:.1} frames per second"),
    );

    let first = capture_output(state);
    std::thread::sleep(Duration::from_millis(300));
    let second = capture_output(state);
    if let (Some(a), Some(b)) = (&first, &second) {
        c.check(
            "two output frames 300 ms apart differ (the shader animates)",
            a != b,
            format!("{a:?} and {b:?}"),
        );
        let (w, h) = (a.width, a.height);
        let edges = [a.pixel(0, h / 2), a.pixel(w - 1, h / 2), a.pixel(w / 2, 0), a.pixel(w / 2, h - 1)];
        c.check(
            "the output frame is the shader's (cyan edge on all four sides)",
            edges.iter().all(|&p| close_to(p, SHADER_EDGE, 40)),
            format!("edge pixels {edges:?}"),
        );
        c.keep(dir, "c2-output.png", a);
    } else {
        c.check("output captures", false, "the compositor did not return a frame");
    }

    check_alignment_from_pixels(&mut c, app, state, dir, "c2-window.png");
    (c, first)
}

/// 3. A separate process renders into a shared IOSurface, and the app
///    displays it in the same pane.
fn check_process(app: &AppHandle, state: &AppState, dir: &Path, shader_frame: Option<&Image>) -> Criterion {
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
        // An 8x8 grid: single points can all land in a flat-coloured region.
        let probe = |s: &p0_shared::SharedSurface| {
            (0..64u32)
                .map(|i| s.read_pixel((i % 8 * 2 + 1) * w / 16, (i / 8 * 2 + 1) * h / 16).unwrap_or_default())
                .collect::<Vec<_>>()
        };
        let first = probe(&grant.surface);
        std::thread::sleep(Duration::from_millis(250));
        let second = probe(&grant.surface);
        let lit = first.iter().filter(|p| p[..3] != [0, 0, 0]).count();
        let changed = first.iter().zip(&second).filter(|(a, b)| a != b).count();
        c.check(
            "shared surface holds rendered pixels that change over time",
            lit > 0 && changed > 0,
            format!("{lit}/64 grid samples lit, {changed}/64 changed after 250 ms"),
        );
        c.check(
            "shared surface matches the pane's pixel size",
            state.pane_rect().is_some_and(|p| p.pixel_size() == (w, h)),
            format!("surface {w}x{h}, pane {:?}", state.pane_rect().map(|p| p.pixel_size())),
        );
    } else {
        c.check("renderer adopted a surface", false, "no surface granted");
    }

    // What the pane shows now is the renderer's picture, edge to edge.
    std::thread::sleep(Duration::from_millis(100));
    if let Some(out) = capture_output(state) {
        let (w, h) = (out.width, out.height);
        let edges = [out.pixel(0, h / 2), out.pixel(w - 1, h / 2), out.pixel(w / 2, 0), out.pixel(w / 2, h - 1)];
        c.check(
            "the pane shows the renderer's frame (magenta edge on all four sides)",
            edges.iter().all(|&p| close_to(p, RENDERER_EDGE, 40)) && shader_frame != Some(&out),
            format!("edge pixels {edges:?}"),
        );
        c.keep(dir, "c3-output.png", &out);
    } else {
        c.check("output capture", false, "the compositor did not return a frame");
    }
    check_alignment_from_pixels(&mut c, app, state, dir, "c3-window.png");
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
        let off = match (layer_report(app), state.pane_rect()) {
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
        if i == 2 {
            // The smallest size: the most layout change from the start.
            check_alignment_from_pixels(&mut c, app, state, dir, "c4-window-small.png");
        }
    }
    c.check(
        "native view matches the pane after each resize (geometry)",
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
        let t = f64::from(step) / 44.0;
        let (w, h) = (1200.0 - 260.0 * (t * std::f64::consts::PI).sin(), 780.0 - 140.0 * t);
        set_content_size(app, w, h);
        std::thread::sleep(Duration::from_millis(16));
        if let (Some(layer), Some(pane)) = (layer_report(app), state.pane_rect()) {
            samples.push(misalignment(&layer, &pane));
        }
    }
    let over = samples.iter().filter(|&&d| d > 1.0).count();
    let max = samples.iter().copied().fold(0.0, f64::max);
    observations.push(format!(
        "drag-like resize: {} samples, {over} with >1 pt between native view and last UI report, max {max:.1} pt",
        samples.len()
    ));
    std::thread::sleep(Duration::from_millis(500));
    if let (Some(layer), Some(pane)) = (layer_report(app), state.pane_rect()) {
        let off = misalignment(&layer, &pane);
        c.check(
            "aligned again once the drag stops (geometry)",
            off <= 0.5,
            format!("edge difference {off:.2} pt"),
        );
    }
    check_alignment_from_pixels(&mut c, app, state, dir, "c4-window-after-drag.png");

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

        // After the drag, the renderer's crosshair must be drawn exactly
        // under the pointer in what the pane shows.
        if kind == PointerKind::Move {
            std::thread::sleep(Duration::from_millis(120));
            if let Some(out) = capture_output(state) {
                let at = out.pixel(px as u32, py as u32);
                c.check(
                    "the renderer's crosshair is drawn under the pointer (pixels)",
                    close_to(at, [255, 255, 255], 10),
                    format!("pixel at ({px:.0}, {py:.0}) is {at:?}"),
                );
                c.keep(dir, "c4-pointer-process.png", &out);
            }
        }
    }
    observations.push(format!(
        "pointer: worst offset between where the layer was clicked and where the page reported it: {worst_offset:.1} surface px"
    ));

    // The same over the app's own shader: its white dot must be under the
    // pointer.
    click_source(app, "shader");
    wait_until(Duration::from_secs(1), || state.source() == Source::Shader);
    let (sx, sy) = (cx - 60.0, cy - 30.0);
    send_mouse(app, NSEventType::LeftMouseDown, sx, sy);
    std::thread::sleep(Duration::from_millis(150));
    if let Some(out) = capture_output(state) {
        let (px, py) = ((sx * pane.scale) as u32, (sy * pane.scale) as u32);
        let at = out.pixel(px, py);
        c.check(
            "the shader's pointer dot is drawn under the pointer (pixels)",
            close_to(at, [255, 255, 255], 10),
            format!("pixel at ({px}, {py}) is {at:?}"),
        );
        c.keep(dir, "c4-pointer-shader.png", &out);
    }
    send_mouse(app, NSEventType::LeftMouseUp, sx, sy);
    c
}
