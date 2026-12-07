//! Library tour, run with `SIMLAB_SMOKE_TOUR=1`: opens every algorithm in
//! `experiments/` in the real app, the way a person would, and checks that
//! each one runs.
//!
//! The smoke check ([`crate::smoke`]) proves the app's machinery on a few
//! seeds; the tour proves the library: each shader compiles on Metal, each
//! sketch runs in the real WKWebView, each native program builds and draws.
//! For every algorithm it
//! 1. opens it from the gallery (folder card when it is in a folder, then
//!    experiment card, then algorithm card);
//! 2. waits for it to run (a native build may take minutes the first time;
//!    a video clip renders first);
//! 3. lets it run for a moment, then captures the output (the compositor's
//!    off-screen redraw, or a snapshot of a sketch's canvas);
//! 4. checks it is running without an error, shows a picture (not a flat
//!    frame) and, for live outputs, keeps a frame rate.
//!
//! The captures go to `<SIMLAB_SMOKE_DIR>/tour/<experiment>--<algorithm>.png`
//! for looking at, and the results to `tour.json` beside them. Set the
//! variable to a comma-separated list of experiments or
//! `experiment/algorithm` pairs to visit only those
//! (`SIMLAB_SMOKE_TOUR=glass,fractals/mandelbrot`). Algorithms whose tools
//! are missing on this Mac are listed as skipped, not failed. Exit codes as
//! the smoke check's with `SIMLAB_SMOKE_EXIT=1`.

use std::path::Path;
use std::time::{Duration, Instant};

use simlab_core::{Algorithm, Experiment, Library, Output, Runtime};
use simlab_render::Image;
use tauri::{AppHandle, Manager};

use crate::events::{OutputStatus, RunState};
use crate::smoke::{
    Report, brightness_spread, capture_output, click, click_text, new_capture, open_experiment, output_dir,
    set_floating, wait_until, window_visible,
};
use crate::state::AppState;

const VARIABLE: &str = "SIMLAB_SMOKE_TOUR";
/// Least brightness spread (brightest minus darkest pixel, channels summed)
/// for a capture to count as a picture rather than a flat frame.
const MIN_SPREAD: u32 = 40;
/// Least frame rate for a live output to count as running, not stalled.
const MIN_FPS: f32 = 10.0;
/// How long an algorithm runs before it is captured.
const SETTLE: Duration = Duration::from_millis(2500);

pub fn enabled() -> bool {
    std::env::var_os(VARIABLE).is_some()
}

/// Which algorithms to visit: everything, or the listed experiments and
/// `experiment/algorithm` pairs.
#[derive(Debug, PartialEq)]
enum Selection {
    All,
    Only(Vec<String>),
}

impl Selection {
    fn from_env() -> Self {
        Self::parse(&std::env::var(VARIABLE).unwrap_or_default())
    }

    fn parse(value: &str) -> Self {
        let items: Vec<String> = value
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "1" && *s != "all")
            .map(str::to_owned)
            .collect();
        if items.is_empty() { Self::All } else { Self::Only(items) }
    }

    fn includes(&self, experiment: &str, algorithm: &str) -> bool {
        match self {
            Self::All => true,
            Self::Only(items) => items
                .iter()
                .any(|i| i == experiment || *i == format!("{experiment}/{algorithm}")),
        }
    }
}

/// How long to wait for an algorithm to run, and what running means for it.
struct Expectation {
    /// Until the first frame: compile, build, or render a clip.
    start: Duration,
    /// A live output (shader, sketch, surface or frames) keeps a frame rate;
    /// a still (image) or a clip may report none, and its program may exit
    /// once its output is written.
    live: bool,
}

fn expectation(runtime: Runtime, output: Output) -> Expectation {
    match (runtime, output) {
        (Runtime::Shader, _) => Expectation {
            start: Duration::from_secs(30),
            live: true,
        },
        (Runtime::Web, _) => Expectation {
            start: Duration::from_secs(20),
            live: true,
        },
        // First builds of a Rust program with wgpu take minutes.
        (Runtime::Native, Output::Surface | Output::Frames) => Expectation {
            start: Duration::from_secs(600),
            live: true,
        },
        (Runtime::Native, _) => Expectation {
            start: Duration::from_secs(900),
            live: false,
        },
    }
}

pub fn spawn(app: AppHandle) {
    std::thread::Builder::new()
        .name("tour".into())
        .spawn(move || {
            let dir = output_dir();
            let images = dir.join("tour");
            let _ = std::fs::remove_dir_all(&images);
            let _ = std::fs::create_dir_all(&images);
            let _ = std::fs::remove_dir_all(crate::captures::dir());
            set_floating(&app, true);
            let mut report = run(&app, &images);
            set_floating(&app, false);
            report.passed = report.blocked.is_none() && report.checks.iter().all(|c| c.passed);
            let _ = std::fs::write(
                dir.join("tour.json"),
                serde_json::to_string_pretty(&report).unwrap_or_default(),
            );
            let failed = report.checks.iter().filter(|c| !c.passed).count();
            tracing::info!(
                passed = report.passed,
                checks = report.checks.len(),
                failed,
                dir = %dir.display(),
                "TOUR DONE"
            );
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
        .expect("spawn tour thread");
}

fn run(app: &AppHandle, images: &Path) -> Report {
    let mut report = Report::default();
    let state = app.state::<AppState>();
    if !wait_until(Duration::from_secs(15), || {
        window_visible(app) && state.compositor.get().is_some()
    }) {
        report.blocked = Some("the window is not visible (screen locked, display asleep, another Space)".into());
        return report;
    }
    // The tour reads the folder itself rather than the app's copy, so it
    // sees exactly what is on disk now.
    let library = match Library::scan(&state.experiments_root) {
        Ok(library) => library,
        Err(error) => {
            report.blocked = Some(format!("could not read the library: {error}"));
            return report;
        }
    };
    let selection = Selection::from_env();
    std::thread::sleep(Duration::from_millis(1500));
    let started = Instant::now();
    let mut visited = 0;
    for experiment in &library.experiments {
        for algorithm in &experiment.algorithms {
            if selection.includes(&experiment.id, &algorithm.id) {
                visit(app, images, &mut report, experiment, algorithm);
                visited += 1;
            }
        }
    }
    click_text(app, "Experiments");
    report.check(
        "the tour visited something",
        visited > 0,
        format!("{visited} algorithms in {:.0} s", started.elapsed().as_secs_f32()),
    );
    report
}

/// Opens one algorithm and checks it (see the module docs).
fn visit(app: &AppHandle, images: &Path, report: &mut Report, experiment: &Experiment, algorithm: &Algorithm) {
    let id = format!("{}/{}", experiment.id, algorithm.id);
    let Some(manifest) = algorithm.manifest.as_ref().filter(|_| algorithm.runnable()) else {
        report.check(&id, false, format!("not runnable: {:?}", algorithm.issues));
        return;
    };
    if !algorithm.missing_tools.is_empty() {
        // The machine's business, not the library's (as in the library test).
        report.check(
            &id,
            true,
            format!("skipped: needs {}", algorithm.missing_tools.join(", ")),
        );
        return;
    }
    let expect = expectation(manifest.runtime, manifest.output);
    let state = app.state::<AppState>();

    // From the gallery, as a person would; the last status is cleared first
    // so a report from the previous algorithm cannot count for this one.
    click_text(app, "Experiments");
    std::thread::sleep(Duration::from_millis(400));
    *state.slot(0).last_status.lock().unwrap() = None;
    open_experiment(app, experiment.title());
    std::thread::sleep(Duration::from_millis(600));
    click(app, &format!("Open {}", manifest.title));

    let status = || state.slot(0).last_status.lock().unwrap().clone();
    let opened = || {
        state
            .slot(0)
            .open
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|o| o.experiment == experiment.id && o.algorithm == algorithm.id)
    };
    // Running (with a frame rate, for live outputs), or finished: a still or
    // a clip's program may exit once its output is written.
    let started = wait_until(expect.start, || {
        opened()
            && status().is_some_and(|s| match s.state {
                RunState::Running => !expect.live || s.fps > 0.0,
                RunState::Exited => !expect.live,
                RunState::Error => true,
                _ => false,
            })
    });
    let first = status();
    if !started || first.as_ref().is_some_and(|s| s.state == RunState::Error) {
        report.check(&id, false, format!("did not start: {}", describe(first.as_ref())));
        return;
    }

    std::thread::sleep(SETTLE);
    let capture = if manifest.runtime == Runtime::Web {
        // Sketches draw in the web view: capture their canvas the way the
        // Snapshot button does.
        new_capture("png", Duration::from_secs(5), || click(app, "Save snapshot"))
            .and_then(|path| Image::load_png(&path).ok())
    } else if expect.live {
        capture_output(app)
    } else {
        // A still or a clip may take a while to show something worth looking
        // at (a Buddhabrot's first samples are faint).
        let mut last = None;
        wait_until(Duration::from_secs(120), || {
            last = capture_output(app);
            last.as_ref().is_some_and(|i| brightness_spread(i) > MIN_SPREAD)
        });
        last
    };
    let after = status();

    let spread = capture.as_ref().map(brightness_spread);
    if let Some(image) = &capture {
        report.keep(images, &format!("{}--{}.png", experiment.id, algorithm.id), image);
    }
    let error = after
        .as_ref()
        .is_some_and(|s| s.state == RunState::Error || (expect.live && s.state == RunState::Exited));
    let fps = after.as_ref().map_or(0.0, |s| s.fps);
    let pictured = spread.is_some_and(|s| s > MIN_SPREAD);
    let fast = !expect.live || fps >= MIN_FPS;
    report.check(
        &id,
        !error && pictured && fast,
        format!(
            "{}; brightness spread {}; {}",
            describe(after.as_ref()),
            spread.map_or_else(|| "no capture".to_owned(), |s| s.to_string()),
            if fast { "ok" } else { "stalled" }
        ),
    );
}

fn describe(status: Option<&OutputStatus>) -> String {
    match status {
        None => "no status".to_owned(),
        Some(s) => format!(
            "{:?} at {:.0} fps, {}x{}{}",
            s.state,
            s.fps,
            s.width,
            s.height,
            s.message.as_deref().map(|m| format!(": {m}")).unwrap_or_default()
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selection_takes_experiments_and_pairs() {
        assert_eq!(Selection::parse("1"), Selection::All);
        assert_eq!(Selection::parse(" all "), Selection::All);
        let only = Selection::parse("glass, fractals/mandelbrot");
        assert!(only.includes("glass", "dispersion"));
        assert!(only.includes("fractals", "mandelbrot"));
        assert!(!only.includes("fractals", "julia-set"));
        assert!(!only.includes("jelly", "glass"));
    }

    #[test]
    fn live_outputs_need_a_frame_rate_and_stills_may_finish() {
        assert!(expectation(Runtime::Shader, Output::Surface).live);
        assert!(expectation(Runtime::Native, Output::Frames).live);
        let still = expectation(Runtime::Native, Output::Image);
        assert!(!still.live && still.start >= Duration::from_secs(600));
    }
}
