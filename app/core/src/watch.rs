//! Watching the experiments folder.
//!
//! Edits from any editor (or from the app's own code pane) should show up
//! without pressing Reload, and the open algorithm should re-run when one
//! of its files changes. [`LibraryWatcher`] turns the raw file-system
//! events into one callback per burst of changes, with paths relative to
//! the experiments folder; [`Library::affected`] says which algorithms a
//! burst touches.
//!
//! Build output and tool caches (`target/`, `.venv/`, …) are ignored, so a
//! build never makes the program it is building re-run.

use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;

use notify::{EventKind, RecursiveMode, Watcher};
use serde::Serialize;
use ts_rs::TS;

use crate::library::{ALGORITHM_MANIFEST, EXPERIMENT_MANIFEST, Library};

/// Folders whose changes never matter to the library.
pub const IGNORED_DIRS: [&str; 7] = [
    "target",
    ".venv",
    "__pycache__",
    ".git",
    "node_modules",
    "build",
    "dist",
];

/// How long the folder has to be quiet before a burst is reported. Editors
/// save in several steps (temporary file, rename, attributes) and `git
/// checkout` touches many files; one callback per burst is what we want.
pub const DEFAULT_QUIET: Duration = Duration::from_millis(200);

/// Watches a folder until dropped.
pub struct LibraryWatcher {
    // Dropping the notify watcher closes the channel, which ends the thread.
    _watcher: notify::RecommendedWatcher,
}

impl LibraryWatcher {
    /// Starts watching `root` recursively. `on_change` runs on a background
    /// thread with the changed paths (relative to `root`, sorted, no
    /// duplicates) once the folder has been quiet for `quiet`.
    pub fn start(
        root: &Path,
        quiet: Duration,
        mut on_change: impl FnMut(Vec<PathBuf>) + Send + 'static,
    ) -> notify::Result<Self> {
        // FSEvents reports resolved paths (/private/var/… for /var/…), so
        // compare against the resolved root.
        let resolved = root.canonicalize()?;
        let original = root.to_owned();
        let (tx, rx) = mpsc::channel::<PathBuf>();

        let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| match event {
            Ok(event) => {
                if matches!(event.kind, EventKind::Access(_)) {
                    return;
                }
                for path in event.paths {
                    let relative = path
                        .strip_prefix(&resolved)
                        .or_else(|_| path.strip_prefix(&original))
                        .map(Path::to_owned);
                    if let Ok(relative) = relative
                        && is_relevant(&relative)
                    {
                        // The receiver only goes away when the watcher does.
                        let _ = tx.send(relative);
                    }
                }
            }
            Err(e) => tracing::warn!(error = %e, "file watcher error"),
        })?;
        watcher.watch(root, RecursiveMode::Recursive)?;

        std::thread::Builder::new()
            .name("library-watcher".into())
            .spawn(move || {
                // Wait for the first change of a burst, then collect until
                // the folder is quiet.
                while let Ok(first) = rx.recv() {
                    let mut paths = vec![first];
                    loop {
                        match rx.recv_timeout(quiet) {
                            Ok(path) => paths.push(path),
                            Err(mpsc::RecvTimeoutError::Timeout) => break,
                            Err(mpsc::RecvTimeoutError::Disconnected) => return,
                        }
                    }
                    paths.sort();
                    paths.dedup();
                    tracing::debug!(count = paths.len(), "library changed");
                    on_change(paths);
                }
            })?;
        tracing::info!(root = %root.display(), "watching the experiments folder");
        Ok(Self { _watcher: watcher })
    }
}

/// Whether a change at `relative` (to the experiments folder) can matter:
/// not build output or caches (the folders themselves included, since a
/// deleted path no longer says whether it was a folder), not editor or
/// Finder litter.
pub fn is_relevant(relative: &Path) -> bool {
    if relative.as_os_str().is_empty() {
        return false;
    }
    let mut components = relative.components().peekable();
    while let Some(component) = components.next() {
        let name = component.as_os_str().to_string_lossy();
        if IGNORED_DIRS.contains(&name.as_ref()) {
            return false;
        }
        if components.peek().is_none()
            && (name == ".DS_Store"
                || name.ends_with('~')
                || name.ends_with(".swp")
                || name.starts_with(".#")
                || name.starts_with(".tmp"))
        {
            return false;
        }
    }
    true
}

/// An algorithm, by experiment and algorithm id.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
pub struct AlgorithmRef {
    pub experiment: String,
    pub algorithm: String,
}

impl Library {
    /// The algorithms whose code changed among `paths` (relative to the
    /// library root): a file their manifest lists, or the manifest itself.
    /// Thumbnails, lock files and other unlisted files do not count, so
    /// they never make a running algorithm restart.
    pub fn affected(&self, paths: &[PathBuf]) -> Vec<AlgorithmRef> {
        let mut out = Vec::new();
        for experiment in &self.experiments {
            for algorithm in &experiment.algorithms {
                let manifest = Path::new(&experiment.id).join(&algorithm.id).join(ALGORITHM_MANIFEST);
                // Listed files (and the pictures a shader samples) by library
                // path: a shared file (`../shared/grid.ts`) is
                // `<experiment>/shared/grid.ts`, so saving it re-runs every
                // algorithm that lists it.
                let listed: Vec<PathBuf> = algorithm
                    .manifest
                    .as_ref()
                    .map(|m| {
                        m.watched_files()
                            .map(|f| algorithm.library_path(&experiment.id, f))
                            .collect()
                    })
                    .unwrap_or_default();
                let touched = paths.iter().any(|path| *path == manifest || listed.contains(path));
                if touched {
                    out.push(AlgorithmRef {
                        experiment: experiment.id.clone(),
                        algorithm: algorithm.id.clone(),
                    });
                }
            }
        }
        out
    }
}

/// Whether `paths` include a manifest (the library's shape may have changed,
/// not just file contents).
pub fn touches_manifests(paths: &[PathBuf]) -> bool {
    paths.iter().any(|p| {
        p.file_name()
            .is_some_and(|n| n == EXPERIMENT_MANIFEST || n == ALGORITHM_MANIFEST)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use std::time::Instant;

    #[test]
    fn build_output_and_litter_are_ignored() {
        assert!(is_relevant(Path::new("water/gerstner/water.frag")));
        assert!(is_relevant(Path::new("water/game/src/main.rs")));
        assert!(!is_relevant(Path::new("water/game/target/release/game")));
        assert!(!is_relevant(Path::new("water/fft/.venv/lib/x.py")));
        assert!(!is_relevant(Path::new("water/fft/__pycache__/main.pyc")));
        assert!(!is_relevant(Path::new("water/.DS_Store")));
        assert!(!is_relevant(Path::new("water/a/main.py~")));
        assert!(!is_relevant(Path::new("water/a/.main.py.swp")));
        assert!(!is_relevant(Path::new("water/game/target")));
        assert!(!is_relevant(Path::new("")));
    }

    fn library() -> (tempfile::TempDir, Library) {
        let root = tempfile::tempdir().unwrap();
        let exp = root.path().join("water");
        std::fs::create_dir_all(exp.join("waves/src")).unwrap();
        std::fs::write(exp.join(EXPERIMENT_MANIFEST), "title = \"Water\"\n").unwrap();
        std::fs::write(
            exp.join("waves").join(ALGORITHM_MANIFEST),
            "title = \"Waves\"\nlanguage = \"rust\"\nruntime = \"native\"\noutput = \"surface\"\nrun = \"true\"\nfiles = [\"src/main.rs\"]\n",
        )
        .unwrap();
        std::fs::write(exp.join("waves/src/main.rs"), "fn main() {}").unwrap();
        let lib = Library::scan(root.path()).unwrap();
        (root, lib)
    }

    #[test]
    fn only_listed_files_and_manifests_affect_an_algorithm() {
        let (_root, lib) = library();
        let waves = vec![AlgorithmRef {
            experiment: "water".into(),
            algorithm: "waves".into(),
        }];
        assert_eq!(lib.affected(&["water/waves/src/main.rs".into()]), waves);
        assert_eq!(lib.affected(&["water/waves/algorithm.toml".into()]), waves);
        assert!(lib.affected(&["water/waves/thumbnail.png".into()]).is_empty());
        assert!(lib.affected(&["water/waves/Cargo.lock".into()]).is_empty());
        assert!(lib.affected(&["other/waves/src/main.rs".into()]).is_empty());
        assert!(touches_manifests(&["water/experiment.toml".into()]));
        assert!(!touches_manifests(&["water/waves/src/main.rs".into()]));
    }

    #[test]
    fn a_shared_file_affects_every_algorithm_that_lists_it() {
        let root = tempfile::tempdir().unwrap();
        let exp = root.path().join("paths");
        std::fs::create_dir_all(exp.join("shared")).unwrap();
        std::fs::write(exp.join(EXPERIMENT_MANIFEST), "title = \"Paths\"\n").unwrap();
        std::fs::write(exp.join("shared/grid.ts"), "").unwrap();
        for (alg, files) in [
            ("astar", r#"["main.ts", "../shared/grid.ts"]"#),
            ("bfs", r#"["main.ts", "../shared/grid.ts"]"#),
            ("solo", r#"["main.ts"]"#),
        ] {
            std::fs::create_dir_all(exp.join(alg)).unwrap();
            std::fs::write(exp.join(alg).join("main.ts"), "").unwrap();
            std::fs::write(
                exp.join(alg).join(ALGORITHM_MANIFEST),
                format!("title = \"{alg}\"\nlanguage = \"typescript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = {files}\n"),
            )
            .unwrap();
        }
        let lib = Library::scan(root.path()).unwrap();
        let ids = |refs: Vec<AlgorithmRef>| refs.into_iter().map(|r| r.algorithm).collect::<Vec<_>>();
        assert_eq!(ids(lib.affected(&["paths/shared/grid.ts".into()])), ["astar", "bfs"]);
        assert_eq!(ids(lib.affected(&["paths/solo/main.ts".into()])), ["solo"]);
        assert!(lib.affected(&["paths/shared/other.ts".into()]).is_empty());
    }

    #[test]
    fn a_shader_texture_affects_the_algorithms_sampling_it() {
        let root = tempfile::tempdir().unwrap();
        let exp = root.path().join("effects");
        std::fs::create_dir_all(exp.join("shared")).unwrap();
        std::fs::write(exp.join(EXPERIMENT_MANIFEST), "title = \"Effects\"\n").unwrap();
        std::fs::write(exp.join("shared/street.png"), "").unwrap();
        for (alg, file) in [("blur", "../shared/street.png"), ("edges", "own.png")] {
            std::fs::create_dir_all(exp.join(alg)).unwrap();
            std::fs::write(exp.join(alg).join("image.frag"), "").unwrap();
            std::fs::write(exp.join(alg).join("own.png"), "").unwrap();
            std::fs::write(
                exp.join(alg).join(ALGORITHM_MANIFEST),
                format!(
                    "title = \"{alg}\"\nlanguage = \"glsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"image.frag\"]\n\n[[shader.textures]]\nname = \"photo\"\nfile = \"{file}\"\n"
                ),
            )
            .unwrap();
        }
        let lib = Library::scan(root.path()).unwrap();
        let ids = |refs: Vec<AlgorithmRef>| refs.into_iter().map(|r| r.algorithm).collect::<Vec<_>>();
        assert_eq!(ids(lib.affected(&["effects/shared/street.png".into()])), ["blur"]);
        assert_eq!(ids(lib.affected(&["effects/edges/own.png".into()])), ["edges"]);
        // A picture no manifest names is just a file in the folder.
        assert!(lib.affected(&["effects/blur/own.png".into()]).is_empty());
    }

    #[test]
    fn a_burst_of_changes_is_reported_once() {
        let (root, _lib) = library();
        let seen: Arc<Mutex<Vec<Vec<PathBuf>>>> = Arc::default();
        let sink = seen.clone();
        let _watcher = LibraryWatcher::start(root.path(), Duration::from_millis(300), move |paths| {
            sink.lock().unwrap().push(paths);
        })
        .unwrap();
        // FSEvents starts delivering a moment after the stream is created,
        // and may still report the setup's own files; start from a clean slate.
        std::thread::sleep(Duration::from_millis(700));
        seen.lock().unwrap().clear();

        let main = root.path().join("water/waves/src/main.rs");
        for i in 0..5 {
            std::fs::write(&main, format!("fn main() {{ /* {i} */ }}")).unwrap();
            std::fs::create_dir_all(root.path().join("water/waves/target")).unwrap();
            std::fs::write(root.path().join("water/waves/target/out"), "x").unwrap();
            std::thread::sleep(Duration::from_millis(20));
        }

        let deadline = Instant::now() + Duration::from_secs(10);
        while seen.lock().unwrap().is_empty() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        // Give a (wrong) second report time to arrive.
        std::thread::sleep(Duration::from_millis(600));
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 1, "one report per burst: {seen:?}");
        assert!(seen[0].contains(&PathBuf::from("water/waves/src/main.rs")), "{seen:?}");
        assert!(seen[0].iter().all(|p| !p.starts_with("water/waves/target")), "{seen:?}");
    }
}
