//! The library: the `experiments/` folder, scanned into experiments and
//! algorithms.
//!
//! There is no database. An experiment is a folder with `experiment.toml`;
//! each subfolder with `algorithm.toml` is one of its algorithms. The
//! gallery's folders, which group experiments, come from `folders.toml`
//! beside them ([`crate::folders`]). A broken
//! manifest never hides the rest of the library: the experiment or
//! algorithm is still listed, carrying its [`Issue`]s, so the interface can
//! say what is wrong.

use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use ts_rs::TS;

use crate::folders::{FolderCover, FolderRef, FolderSummary, Folders, MAX_COVERS};
use crate::issue::{Issue, has_errors};
use crate::manifest::{
    AlgorithmManifest, ExperimentManifest, Motion, Output, ParamSpec, Preset, Runtime, SHARED_FOLDER, is_listable,
    shared_path,
};
use crate::source::{SourceFile, read_source};

pub const EXPERIMENT_MANIFEST: &str = "experiment.toml";
pub const ALGORITHM_MANIFEST: &str = "algorithm.toml";
/// Thumbnail names tried, in order, when the manifest names none.
pub const THUMBNAIL_NAMES: [&str; 4] = ["thumbnail.png", "thumbnail.jpg", "thumbnail.jpeg", "thumbnail.webp"];

#[derive(Debug, thiserror::Error)]
pub enum LibraryError {
    #[error("the experiments folder {0} does not exist")]
    MissingRoot(PathBuf),
    #[error("could not read {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

#[derive(Debug, Clone)]
pub struct Library {
    pub root: PathBuf,
    pub experiments: Vec<Experiment>,
    /// The gallery's folders (`folders.toml`), checked against `experiments`.
    pub folders: Folders,
}

#[derive(Debug, Clone)]
pub struct Experiment {
    /// The folder name; stable across title changes.
    pub id: String,
    pub dir: PathBuf,
    pub manifest: Option<ExperimentManifest>,
    pub issues: Vec<Issue>,
    pub algorithms: Vec<Algorithm>,
    /// The gallery folder it is in, if any.
    pub folder: Option<FolderRef>,
}

#[derive(Debug, Clone)]
pub struct Algorithm {
    pub id: String,
    pub dir: PathBuf,
    pub manifest: Option<AlgorithmManifest>,
    pub issues: Vec<Issue>,
    pub thumbnail: Option<PathBuf>,
    /// Commands a native algorithm needs that are not on the login PATH.
    pub missing_tools: Vec<String>,
}

impl Library {
    /// Reads every experiment under `root`. Only an unreadable `root` is an
    /// error; problems inside it become issues.
    pub fn scan(root: &Path) -> Result<Self, LibraryError> {
        if !root.is_dir() {
            return Err(LibraryError::MissingRoot(root.to_owned()));
        }
        let mut experiments = Vec::new();
        for dir in subfolders(root)? {
            if dir.join(EXPERIMENT_MANIFEST).is_file() {
                experiments.push(Experiment::load(&dir)?);
            } else {
                tracing::debug!(dir = %dir.display(), "skipping folder without {EXPERIMENT_MANIFEST}");
            }
        }
        experiments.sort_by_key(|e| e.title().to_lowercase());

        let ids: Vec<&str> = experiments.iter().map(|e| e.id.as_str()).collect();
        let folders = Folders::load(root, &ids);
        for experiment in &mut experiments {
            experiment.folder = folders.folder_of(&experiment.id).map(|f| FolderRef {
                id: f.id.clone(),
                title: f.title.clone(),
            });
        }
        tracing::info!(
            root = %root.display(),
            experiments = experiments.len(),
            folders = folders.folders.len(),
            "library scanned"
        );
        Ok(Self {
            root: root.to_owned(),
            experiments,
            folders,
        })
    }

    pub fn experiment(&self, id: &str) -> Option<&Experiment> {
        self.experiments.iter().find(|e| e.id == id)
    }

    pub fn algorithm(&self, experiment: &str, algorithm: &str) -> Option<&Algorithm> {
        self.experiment(experiment)?.algorithm(algorithm)
    }

    /// The file a web sketch may load at `/web/<experiment>/<algorithm>/<file>`:
    /// one its manifest lists. A sketch's relative import of a shared file
    /// (`../shared/grid.ts` from `.../<experiment>/<algorithm>/main.ts`)
    /// arrives as `<experiment>/shared/grid.ts`, which is served when any
    /// algorithm of the experiment lists `../shared/grid.ts`.
    pub fn web_file(&self, experiment: &str, algorithm: &str, file: &str) -> Option<PathBuf> {
        let experiment = self.experiment(experiment)?;
        let lists = |a: &Algorithm, name: &str| a.manifest.as_ref().is_some_and(|m| m.files.iter().any(|f| f == name));
        if algorithm == SHARED_FOLDER {
            let listed = format!("../{SHARED_FOLDER}/{file}");
            return (shared_path(&listed).is_some() && experiment.algorithms.iter().any(|a| lists(a, &listed)))
                .then(|| experiment.dir.join(SHARED_FOLDER).join(file));
        }
        let algorithm = experiment.algorithm(algorithm)?;
        (is_listable(file) && lists(algorithm, file)).then(|| algorithm.dir.join(file))
    }

    pub fn summaries(&self) -> Vec<ExperimentSummary> {
        self.experiments.iter().map(Experiment::summary).collect()
    }

    /// The gallery's folders, in the file's order, each with the covers of
    /// its first experiments (at most [`MAX_COVERS`]) for its card.
    pub fn folder_summaries(&self) -> Vec<FolderSummary> {
        self.folders
            .folders
            .iter()
            .map(|folder| FolderSummary {
                id: folder.id.clone(),
                title: folder.title.clone(),
                description: folder.description.clone(),
                experiments: folder.experiments.clone(),
                covers: folder
                    .experiments
                    .iter()
                    .filter_map(|id| self.experiment(id))
                    .filter_map(|e| {
                        e.summary().cover.map(|thumbnail| FolderCover {
                            experiment_id: e.id.clone(),
                            thumbnail,
                        })
                    })
                    .take(MAX_COVERS)
                    .collect(),
                issues: folder.issues.clone(),
            })
            .collect()
    }

    /// Every algorithm in the library, experiment by experiment (for
    /// searching across experiments).
    pub fn algorithm_summaries(&self) -> Vec<AlgorithmSummary> {
        self.experiments
            .iter()
            .flat_map(|e| e.algorithms.iter().map(|a| a.summary(&e.id)))
            .collect()
    }
}

impl Experiment {
    fn load(dir: &Path) -> Result<Self, LibraryError> {
        let id = folder_name(dir);
        let mut issues = Vec::new();
        let manifest = match read_text(&dir.join(EXPERIMENT_MANIFEST)) {
            Ok(text) => match ExperimentManifest::parse(&text) {
                Ok(m) => Some(m),
                Err(e) => {
                    issues.push(Issue::error("manifest", e.message));
                    None
                }
            },
            Err(e) => {
                issues.push(Issue::error("manifest", e.to_string()));
                None
            }
        };

        let mut algorithms = Vec::new();
        for sub in subfolders(dir)? {
            if sub.join(ALGORITHM_MANIFEST).is_file() {
                let mut algorithm = Algorithm::load(&sub);
                if algorithm.id == SHARED_FOLDER {
                    algorithm.issues.push(Issue::error(
                        "folder",
                        "\"shared\" is the folder algorithms share files from; rename this algorithm's folder",
                    ));
                }
                algorithms.push(algorithm);
            }
        }
        algorithms.sort_by(Algorithm::ordering);

        if let Some(m) = &manifest {
            let ids: Vec<&str> = algorithms.iter().map(|a| a.id.as_str()).collect();
            issues.extend(m.validate(&ids));
        }
        if algorithms.is_empty() {
            issues.push(Issue::warning("algorithms", "no subfolder has an algorithm.toml yet"));
        }
        Ok(Self {
            id,
            dir: dir.to_owned(),
            manifest,
            issues,
            algorithms,
            // Set by the library scan, which reads the folders.
            folder: None,
        })
    }

    pub fn title(&self) -> &str {
        self.manifest.as_ref().map_or(&self.id, |m| &m.title)
    }

    pub fn algorithm(&self, id: &str) -> Option<&Algorithm> {
        self.algorithms.iter().find(|a| a.id == id)
    }

    /// The algorithm whose thumbnail stands for the experiment: the
    /// manifest's `cover` if it exists, else the first with a thumbnail.
    pub fn cover(&self) -> Option<&Algorithm> {
        let named = self
            .manifest
            .as_ref()
            .and_then(|m| m.cover.as_deref())
            .and_then(|id| self.algorithm(id))
            .filter(|a| a.thumbnail.is_some());
        named.or_else(|| self.algorithms.iter().find(|a| a.thumbnail.is_some()))
    }

    pub fn summary(&self) -> ExperimentSummary {
        let manifest = self.manifest.as_ref();
        ExperimentSummary {
            id: self.id.clone(),
            title: self.title().to_owned(),
            description: manifest.map(|m| m.description.clone()).unwrap_or_default(),
            tags: manifest.map(|m| m.tags.clone()).unwrap_or_default(),
            algorithm_count: self.algorithms.len() as u32,
            cover: self.cover().map(|a| ThumbnailRef {
                algorithm_id: a.id.clone(),
                version: a.thumbnail_version(),
            }),
            issues: self.issues.clone(),
            folder: self.folder.clone(),
        }
    }
}

impl Algorithm {
    fn load(dir: &Path) -> Self {
        let id = folder_name(dir);
        let (manifest, mut issues) = match read_text(&dir.join(ALGORITHM_MANIFEST)) {
            Ok(text) => match AlgorithmManifest::parse(&text) {
                Ok(m) => {
                    let issues = m.validate(dir);
                    (Some(m), issues)
                }
                Err(e) => (None, vec![Issue::error("manifest", e.message)]),
            },
            Err(e) => (None, vec![Issue::error("manifest", e.to_string())]),
        };
        let thumbnail = find_thumbnail(dir, manifest.as_ref());
        let missing_tools = manifest.as_ref().map(crate::runner::missing_tools).unwrap_or_default();
        if manifest.is_some() && thumbnail.is_none() {
            issues.push(Issue::warning(
                "thumbnail",
                "no thumbnail yet; capture one from the output",
            ));
        }
        Self {
            id,
            dir: dir.to_owned(),
            manifest,
            issues,
            thumbnail,
            missing_tools,
        }
    }

    pub fn title(&self) -> &str {
        self.manifest.as_ref().map_or(&self.id, |m| &m.title)
    }

    /// Whether it can be run: parsed, and no error-level issues.
    pub fn runnable(&self) -> bool {
        self.manifest.is_some() && !has_errors(&self.issues)
    }

    /// Changes whenever the thumbnail file does, so the interface can bust
    /// its image cache after a capture.
    pub fn thumbnail_version(&self) -> String {
        self.thumbnail
            .as_deref()
            .and_then(|p| std::fs::metadata(p).ok())
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis().to_string())
            .unwrap_or_default()
    }

    /// Where a listed `file` is, relative to the library root:
    /// `<experiment>/<algorithm>/<file>`, or `<experiment>/shared/<path>` for
    /// a shared file (`../shared/<path>`).
    pub fn library_path(&self, experiment_id: &str, file: &str) -> PathBuf {
        match shared_path(file) {
            Some(inside) => Path::new(experiment_id).join(SHARED_FOLDER).join(inside),
            None => Path::new(experiment_id).join(&self.id).join(file),
        }
    }

    /// Sort by manifest `order` (unset last), then title.
    fn ordering(a: &Algorithm, b: &Algorithm) -> Ordering {
        let key = |x: &Algorithm| x.manifest.as_ref().and_then(|m| m.order).unwrap_or(i32::MAX);
        key(a)
            .cmp(&key(b))
            .then_with(|| a.title().to_lowercase().cmp(&b.title().to_lowercase()))
    }

    pub fn summary(&self, experiment_id: &str) -> AlgorithmSummary {
        let m = self.manifest.as_ref();
        AlgorithmSummary {
            id: self.id.clone(),
            experiment_id: experiment_id.to_owned(),
            title: self.title().to_owned(),
            description: m.map(|m| m.description.clone()).unwrap_or_default(),
            language: m.map(|m| m.language.clone()).unwrap_or_default(),
            runtime: m.map(|m| m.runtime),
            output: m.map(|m| m.output),
            motion: m.map(|m| m.output.motion()),
            tags: m.map(|m| m.tags.clone()).unwrap_or_default(),
            thumbnail: self.thumbnail.as_ref().map(|_| ThumbnailRef {
                algorithm_id: self.id.clone(),
                version: self.thumbnail_version(),
            }),
            runnable: self.runnable(),
            missing_tools: self.missing_tools.clone(),
            issues: self.issues.clone(),
        }
    }

    /// Everything the algorithm screen needs, including file contents.
    pub fn detail(&self, experiment_id: &str) -> AlgorithmDetail {
        let m = self.manifest.as_ref();
        AlgorithmDetail {
            summary: self.summary(experiment_id),
            files: m
                .map(|m| m.files.iter().map(|f| read_source(&self.dir, f)).collect())
                .unwrap_or_default(),
            params: m.map(|m| m.params.clone()).unwrap_or_default(),
            presets: m.map(|m| m.presets.clone()).unwrap_or_default(),
            readme: crate::readme::read(&self.dir),
        }
    }
}

// ------------------------------------------------------------------ DTOs --
// What the interface receives. TypeScript versions are generated by ts-rs.

/// Points at an algorithm's thumbnail; `version` changes when it does.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ThumbnailRef {
    pub algorithm_id: String,
    pub version: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ExperimentSummary {
    pub id: String,
    pub title: String,
    pub description: String,
    pub tags: Vec<String>,
    pub algorithm_count: u32,
    #[ts(optional)]
    pub cover: Option<ThumbnailRef>,
    pub issues: Vec<Issue>,
    /// The gallery folder it is in, if any.
    #[ts(optional)]
    pub folder: Option<FolderRef>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AlgorithmSummary {
    pub id: String,
    pub experiment_id: String,
    pub title: String,
    pub description: String,
    pub language: String,
    #[ts(optional)]
    pub runtime: Option<Runtime>,
    #[ts(optional)]
    pub output: Option<Output>,
    #[ts(optional)]
    pub motion: Option<Motion>,
    pub tags: Vec<String>,
    #[ts(optional)]
    pub thumbnail: Option<ThumbnailRef>,
    pub runnable: bool,
    /// Tools the build or run command needs that are not installed.
    pub missing_tools: Vec<String>,
    pub issues: Vec<Issue>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AlgorithmDetail {
    pub summary: AlgorithmSummary,
    pub files: Vec<SourceFile>,
    pub params: Vec<ParamSpec>,
    pub presets: Vec<Preset>,
    /// The folder's README.md as HTML (see [`crate::readme`]), if it has one.
    #[ts(optional)]
    pub readme: Option<String>,
}

/// An experiment with its algorithms, for the experiment screen.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ExperimentDetail {
    pub summary: ExperimentSummary,
    pub algorithms: Vec<AlgorithmSummary>,
    /// The folder's README.md as HTML (see [`crate::readme`]), if it has one.
    #[ts(optional)]
    pub readme: Option<String>,
}

impl Experiment {
    pub fn detail(&self) -> ExperimentDetail {
        ExperimentDetail {
            summary: self.summary(),
            algorithms: self.algorithms.iter().map(|a| a.summary(&self.id)).collect(),
            readme: crate::readme::read(&self.dir),
        }
    }
}

// --------------------------------------------------------------- helpers --

fn read_text(path: &Path) -> std::io::Result<String> {
    std::fs::read_to_string(path)
}

fn folder_name(dir: &Path) -> String {
    dir.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Visible subfolders, sorted by name for stable results.
fn subfolders(dir: &Path) -> Result<Vec<PathBuf>, LibraryError> {
    let entries = std::fs::read_dir(dir).map_err(|source| LibraryError::Io {
        path: dir.to_owned(),
        source,
    })?;
    let mut dirs: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.is_dir() && !folder_name(p).starts_with('.'))
        .collect();
    dirs.sort();
    Ok(dirs)
}

fn find_thumbnail(dir: &Path, manifest: Option<&AlgorithmManifest>) -> Option<PathBuf> {
    if let Some(name) = manifest.and_then(|m| m.thumbnail.as_deref()) {
        let path = dir.join(name);
        return path.is_file().then_some(path);
    }
    THUMBNAIL_NAMES.iter().map(|n| dir.join(n)).find(|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::issue::Severity;

    /// Builds a library tree from (relative path, contents) pairs.
    fn tree(files: &[(&str, &str)]) -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        for (path, contents) in files {
            let full = root.path().join(path);
            std::fs::create_dir_all(full.parent().unwrap()).unwrap();
            std::fs::write(full, contents).unwrap();
        }
        root
    }

    const SHADER: &str =
        "title = \"T\"\nlanguage = \"wgsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"a.wgsl\"]\n";

    #[test]
    fn scans_experiments_and_algorithms_in_order() {
        let root = tree(&[
            (
                "water/experiment.toml",
                "title = \"Water Rendering\"\ntags = [\"graphics\"]\ncover = \"gerstner\"",
            ),
            (
                "water/gerstner/algorithm.toml",
                &format!("{SHADER}order = 2\n").replace("\"T\"", "\"Gerstner Waves\""),
            ),
            ("water/gerstner/a.wgsl", ""),
            ("water/gerstner/thumbnail.png", "png"),
            (
                "water/sines/algorithm.toml",
                &format!("{SHADER}order = 1\n").replace("\"T\"", "\"Sum of Sines\""),
            ),
            ("water/sines/a.wgsl", ""),
            ("water/assets/readme.txt", "not an algorithm"),
            ("aurora/experiment.toml", "title = \"Aurora\""),
            ("notes/readme.md", "not an experiment"),
            (".git/experiment.toml", "title = \"hidden\""),
        ]);
        let lib = Library::scan(root.path()).unwrap();
        let titles: Vec<_> = lib.experiments.iter().map(|e| e.title()).collect();
        assert_eq!(titles, ["Aurora", "Water Rendering"]);

        let water = lib.experiment("water").unwrap();
        let algos: Vec<_> = water.algorithms.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(algos, ["sines", "gerstner"], "sorted by `order`");
        assert_eq!(water.cover().unwrap().id, "gerstner");

        let summary = water.summary();
        assert_eq!(summary.algorithm_count, 2);
        assert_eq!(summary.tags, ["graphics"]);
        assert_eq!(summary.cover.as_ref().unwrap().algorithm_id, "gerstner");
        assert!(!summary.cover.unwrap().version.is_empty());

        let aurora = lib.experiment("aurora").unwrap();
        assert!(aurora.issues.iter().any(|i| i.field == "algorithms"));
    }

    #[test]
    fn folders_group_experiments_and_show_their_first_four_covers() {
        let mut files: Vec<(String, String)> = Vec::new();
        // Six experiments; "e3" has no thumbnail, so it has no cover.
        for n in 1..=6 {
            files.push((format!("e{n}/experiment.toml"), format!("title = \"E{n}\"")));
            files.push((format!("e{n}/a/algorithm.toml"), SHADER.to_owned()));
            files.push((format!("e{n}/a/a.wgsl"), String::new()));
            if n != 3 {
                files.push((format!("e{n}/a/thumbnail.png"), "png".to_owned()));
            }
        }
        files.push((
            crate::folders::FOLDERS_FILE.to_owned(),
            "[[folders]]\nid = \"big\"\ntitle = \"Big\"\nexperiments = [\"e6\", \"e3\", \"e1\", \"e2\", \"e4\"]\n\n\
             [[folders]]\nid = \"empty\"\ntitle = \"Empty\"\n"
                .to_owned(),
        ));
        let refs: Vec<(&str, &str)> = files.iter().map(|(p, c)| (p.as_str(), c.as_str())).collect();
        let root = tree(&refs);
        let lib = Library::scan(root.path()).unwrap();

        let folders = lib.folder_summaries();
        let ids: Vec<_> = folders.iter().map(|f| f.id.as_str()).collect();
        assert_eq!(ids, ["big", "empty"], "the file's order");
        let big = &folders[0];
        assert_eq!(big.experiments, ["e6", "e3", "e1", "e2", "e4"]);
        let covers: Vec<_> = big.covers.iter().map(|c| c.experiment_id.as_str()).collect();
        assert_eq!(
            covers,
            ["e6", "e1", "e2", "e4"],
            "the first four with a cover, in order"
        );
        assert_eq!(big.covers[0].thumbnail.algorithm_id, "a");
        assert!(folders[1].covers.is_empty());

        let summaries = lib.summaries();
        let folder_of = |id: &str| {
            summaries
                .iter()
                .find(|e| e.id == id)
                .unwrap()
                .folder
                .as_ref()
                .map(|f| (f.id.as_str(), f.title.as_str()))
        };
        assert_eq!(folder_of("e1"), Some(("big", "Big")));
        assert_eq!(folder_of("e5"), None, "on its own");
        assert_eq!(
            lib.experiment("e2").unwrap().detail().summary.folder.unwrap().title,
            "Big",
            "the experiment screen's breadcrumbs know the folder"
        );
    }

    #[test]
    fn broken_manifests_are_listed_with_issues() {
        let root = tree(&[
            ("exp/experiment.toml", "title = \"Exp\""),
            ("exp/bad-toml/algorithm.toml", "title = "),
            ("exp/bad-meaning/algorithm.toml", &SHADER.replace("surface", "image")),
            ("exp/bad-meaning/a.wgsl", ""),
            ("broken/experiment.toml", "tilte = \"x\""),
        ]);
        let lib = Library::scan(root.path()).unwrap();

        let exp = lib.experiment("exp").unwrap();
        let bad_toml = exp.algorithm("bad-toml").unwrap();
        assert!(bad_toml.manifest.is_none());
        assert_eq!(bad_toml.title(), "bad-toml", "falls back to the folder name");
        assert!(!bad_toml.runnable());

        let bad_meaning = exp.algorithm("bad-meaning").unwrap();
        assert!(bad_meaning.manifest.is_some());
        assert!(!bad_meaning.runnable());
        let summary = bad_meaning.summary("exp");
        assert!(
            summary
                .issues
                .iter()
                .any(|i| i.severity == Severity::Error && i.field == "output")
        );

        let broken = lib.experiment("broken").unwrap();
        assert_eq!(broken.title(), "broken");
        assert!(broken.issues[0].message.contains("tilte"));
    }

    #[test]
    fn missing_root_is_an_error() {
        let err = Library::scan(Path::new("/definitely/not/here")).unwrap_err();
        assert!(matches!(err, LibraryError::MissingRoot(_)));
    }

    #[test]
    fn detail_reads_listed_files() {
        let root = tree(&[
            ("exp/experiment.toml", "title = \"Exp\""),
            (
                "exp/alg/algorithm.toml",
                &format!("{SHADER}\n[[params]]\nname = \"k\"\ntype = \"bool\"\ndefault = true\n"),
            ),
            ("exp/alg/a.wgsl", "@fragment fn fs_main() {}"),
            ("exp/alg/README.md", "# Alg\n\nHow it works."),
            ("exp/README.md", "# Exp"),
        ]);
        let lib = Library::scan(root.path()).unwrap();
        let detail = lib.algorithm("exp", "alg").unwrap().detail("exp");
        assert_eq!(detail.readme.as_deref(), Some("<h1>Alg</h1>\n<p>How it works.</p>\n"));
        assert_eq!(
            lib.experiment("exp").unwrap().detail().readme.as_deref(),
            Some("<h1>Exp</h1>\n")
        );
        assert_eq!(detail.files.len(), 1);
        assert_eq!(detail.files[0].content.as_deref(), Some("@fragment fn fs_main() {}"));
        assert_eq!(detail.params.len(), 1);
        assert!(detail.summary.thumbnail.is_none());
        assert!(
            detail.summary.issues.iter().any(|i| i.field == "thumbnail"),
            "missing thumbnail is a warning"
        );
        assert!(detail.summary.runnable, "warnings do not block running");
    }

    #[test]
    fn native_algorithms_report_missing_tools() {
        let native = "title = \"N\"\nlanguage = \"zig\"\nruntime = \"native\"\noutput = \"frames\"\nfiles = [\"main.zig\"]\nrun = \"zig-not-installed run main.zig\"\n";
        let root = tree(&[
            ("exp/experiment.toml", "title = \"Exp\""),
            ("exp/alg/algorithm.toml", native),
            ("exp/alg/main.zig", ""),
        ]);
        let lib = Library::scan(root.path()).unwrap();
        let summary = lib.algorithm("exp", "alg").unwrap().summary("exp");
        assert_eq!(summary.missing_tools, ["zig-not-installed"]);
        assert!(summary.runnable, "a missing tool is not a manifest error");
    }

    #[test]
    fn named_thumbnail_wins_over_defaults() {
        let root = tree(&[
            ("exp/experiment.toml", "title = \"Exp\""),
            (
                "exp/alg/algorithm.toml",
                &format!("{SHADER}thumbnail = \"shots/cover.jpg\"\n"),
            ),
            ("exp/alg/a.wgsl", ""),
            ("exp/alg/thumbnail.png", "png"),
            ("exp/alg/shots/cover.jpg", "jpg"),
        ]);
        let lib = Library::scan(root.path()).unwrap();
        let alg = lib.algorithm("exp", "alg").unwrap();
        assert!(alg.thumbnail.as_ref().unwrap().ends_with("shots/cover.jpg"));
    }

    #[test]
    fn sketches_load_listed_files_and_shared_ones_another_algorithm_lists() {
        let root = tempfile::tempdir().unwrap();
        let exp = root.path().join("paths");
        std::fs::create_dir_all(exp.join("shared")).unwrap();
        std::fs::create_dir_all(exp.join("astar")).unwrap();
        std::fs::write(exp.join(EXPERIMENT_MANIFEST), "title = \"Paths\"\n").unwrap();
        for file in [
            "shared/grid.ts",
            "shared/unlisted.ts",
            "astar/main.ts",
            "astar/notes.txt",
        ] {
            std::fs::write(exp.join(file), "").unwrap();
        }
        std::fs::write(
            exp.join("astar").join(ALGORITHM_MANIFEST),
            "title = \"A*\"\nlanguage = \"typescript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = [\"main.ts\", \"../shared/grid.ts\"]\n",
        )
        .unwrap();
        let lib = Library::scan(root.path()).unwrap();
        assert_eq!(
            lib.web_file("paths", "astar", "main.ts"),
            Some(exp.join("astar/main.ts"))
        );
        assert_eq!(
            lib.web_file("paths", "shared", "grid.ts"),
            Some(exp.join("shared/grid.ts"))
        );
        assert_eq!(lib.web_file("paths", "astar", "notes.txt"), None);
        assert_eq!(lib.web_file("paths", "shared", "unlisted.ts"), None);
        assert_eq!(lib.web_file("paths", "shared", "../astar/main.ts"), None);
        assert_eq!(lib.web_file("elsewhere", "shared", "grid.ts"), None);

        let astar = lib.algorithm("paths", "astar").unwrap();
        assert_eq!(
            astar.library_path("paths", "../shared/grid.ts"),
            Path::new("paths/shared/grid.ts")
        );
        assert_eq!(astar.library_path("paths", "main.ts"), Path::new("paths/astar/main.ts"));
        // The detail reads shared files like its own.
        let detail = astar.detail("paths");
        assert!(detail.files.iter().all(|f| f.error.is_none()), "{:?}", detail.files);
    }

    #[test]
    fn an_algorithm_cannot_be_called_shared() {
        let root = tempfile::tempdir().unwrap();
        let exp = root.path().join("e");
        std::fs::create_dir_all(exp.join("shared")).unwrap();
        std::fs::write(exp.join(EXPERIMENT_MANIFEST), "title = \"E\"\n").unwrap();
        std::fs::write(exp.join("shared/a.frag"), "void main() {}").unwrap();
        std::fs::write(
            exp.join("shared").join(ALGORITHM_MANIFEST),
            "title = \"S\"\nlanguage = \"glsl\"\nruntime = \"shader\"\noutput = \"surface\"\nfiles = [\"a.frag\"]\n",
        )
        .unwrap();
        let lib = Library::scan(root.path()).unwrap();
        let shared = lib.algorithm("e", "shared").unwrap();
        assert!(!shared.runnable());
        assert!(
            shared
                .issues
                .iter()
                .any(|i| i.message.contains("folder algorithms share"))
        );
    }
}
