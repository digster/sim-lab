//! Gallery folders: `folders.toml` at the library's root groups related
//! experiments under one card on the gallery's first page (the Cars
//! experiments in a "Cars" folder, say).
//!
//! A folder is a view over the library, not a place on disk. Experiment
//! folders stay directly under the root whichever gallery folder they are
//! in, so experiment ids, `lab://` routes, relative paths (SDK
//! dependencies, imports, README links) and test globs never change when an
//! experiment moves between folders.
//!
//! ```toml
//! [[folders]]
//! id = "cars"                      # stable; the title can change
//! title = "Cars"
//! description = "How a car grips, turns, stops and crashes."
//! experiments = ["tyres", "handling", "braking"]   # shown in this order
//! ```
//!
//! Reading follows the library's rule that a problem never hides the rest:
//! a file that does not parse shows every experiment on its own and carries
//! the error; an unknown experiment, or one listed by two folders, is a
//! warning on the folder that names it ([`Folders::resolve`]).
//!
//! Writing ([`create_folder`], [`update_folder`], [`delete_folder`],
//! [`place_experiment`]) edits the file with `toml_edit`, so comments and
//! layout written by hand survive, and replaces it atomically. An
//! experiment is in at most one folder: putting it in one takes it out of
//! any other.

use std::collections::HashMap;
use std::io::{ErrorKind, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};
use toml_edit::{Array, ArrayOfTables, DocumentMut, Item, Table, Value, value};
use ts_rs::TS;

use crate::issue::Issue;
use crate::library::ThumbnailRef;

/// The file, at the root of the experiments folder.
pub const FOLDERS_FILE: &str = "folders.toml";

/// The most covers a folder card shows (a 2 × 2 mosaic).
pub const MAX_COVERS: usize = 4;

/// What a new `folders.toml` starts with.
const HEADER: &str = "\
# Folders on the gallery's first page. Each groups related experiments under
# one card; an experiment in no folder shows on its own. An experiment is in
# at most one folder, and a folder lists its experiments (their folder names
# under this one) in the order they are shown.
#
# The app's New folder and Edit folder dialogs write this file, keeping
# comments; editing it by hand works too. Reference: docs/manifest.md.
";

// ------------------------------------------------------------- reading --

/// `folders.toml`, as written.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FoldersManifest {
    #[serde(default)]
    pub folders: Vec<FolderManifest>,
}

/// One `[[folders]]` table.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FolderManifest {
    /// Stable name for the folder (routes use it); made from the title when
    /// the app creates one.
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// Experiment folder names, in the order the folder shows them.
    #[serde(default)]
    pub experiments: Vec<String>,
}

/// A folder as the library sees it: only experiments that exist, each in
/// one folder.
#[derive(Debug, Clone, PartialEq)]
pub struct Folder {
    pub id: String,
    pub title: String,
    pub description: String,
    /// Experiment ids, in the folder's order.
    pub experiments: Vec<String>,
    pub issues: Vec<Issue>,
}

/// Every folder, checked against the experiments in the library.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Folders {
    /// In the file's order, which is the order the gallery shows them.
    pub folders: Vec<Folder>,
    /// Problems with the file as a whole: it does not parse, or a folder has
    /// no id or repeats one (that folder is left out).
    pub issues: Vec<Issue>,
}

impl Folders {
    /// Reads `<root>/folders.toml` against the library's experiment ids. No
    /// file means no folders, which is not a problem.
    pub fn load(root: &Path, experiment_ids: &[&str]) -> Self {
        let text = match std::fs::read_to_string(root.join(FOLDERS_FILE)) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => return Self::default(),
            Err(e) => return Self::broken(e.to_string()),
        };
        match parse(&text) {
            Ok(manifest) => Self::resolve(manifest, experiment_ids),
            Err(message) => Self::broken(message),
        }
    }

    fn broken(message: String) -> Self {
        tracing::warn!(%message, "{FOLDERS_FILE} could not be read; showing every experiment on its own");
        Self {
            folders: Vec::new(),
            issues: vec![Issue::error(FOLDERS_FILE, message)],
        }
    }

    /// Checks a parsed file against the experiments that exist. Whatever
    /// cannot be shown is left out with an issue saying why; the first
    /// folder to list an experiment keeps it.
    pub fn resolve(manifest: FoldersManifest, experiment_ids: &[&str]) -> Self {
        let mut issues = Vec::new();
        let mut folders: Vec<Folder> = Vec::new();
        // Experiment id → title of the folder that has it.
        let mut placed: HashMap<String, String> = HashMap::new();

        for (index, entry) in manifest.folders.into_iter().enumerate() {
            let id = entry.id.trim().to_owned();
            if id.is_empty() {
                issues.push(Issue::error(
                    format!("folders[{index}].id"),
                    "must not be empty; this folder is not shown",
                ));
                continue;
            }
            if folders.iter().any(|f| f.id == id) {
                issues.push(Issue::error(
                    format!("folders[{index}].id"),
                    format!("\"{id}\" is used by an earlier folder; this one is not shown"),
                ));
                continue;
            }

            let mut folder_issues = Vec::new();
            let title = match entry.title.trim() {
                "" => {
                    folder_issues.push(Issue::error("title", "must not be empty"));
                    id.clone()
                }
                title => title.to_owned(),
            };
            let mut experiments: Vec<String> = Vec::new();
            for experiment in entry.experiments {
                if !experiment_ids.contains(&experiment.as_str()) {
                    folder_issues.push(Issue::warning(
                        "experiments",
                        format!("no experiment folder named \"{experiment}\""),
                    ));
                } else if experiments.contains(&experiment) {
                    folder_issues.push(Issue::warning(
                        "experiments",
                        format!("\"{experiment}\" is listed twice"),
                    ));
                } else if let Some(other) = placed.get(&experiment) {
                    folder_issues.push(Issue::warning(
                        "experiments",
                        format!("\"{experiment}\" is already in {other}, which keeps it"),
                    ));
                } else {
                    placed.insert(experiment.clone(), title.clone());
                    experiments.push(experiment);
                }
            }
            folders.push(Folder {
                id,
                title,
                description: entry.description.trim().to_owned(),
                experiments,
                issues: folder_issues,
            });
        }
        Self { folders, issues }
    }

    pub fn folder(&self, id: &str) -> Option<&Folder> {
        self.folders.iter().find(|f| f.id == id)
    }

    /// The folder an experiment is in, if any.
    pub fn folder_of(&self, experiment: &str) -> Option<&Folder> {
        self.folders
            .iter()
            .find(|f| f.experiments.iter().any(|e| e == experiment))
    }
}

fn parse(text: &str) -> Result<FoldersManifest, String> {
    // toml's message already names the line and column.
    toml::from_str(text).map_err(|e| e.to_string().trim().to_owned())
}

// ------------------------------------------------------------------ DTOs --
// What the interface receives. TypeScript versions are generated by ts-rs.

/// Names the folder an experiment is in (breadcrumbs, search results).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct FolderRef {
    pub id: String,
    pub title: String,
}

/// One tile of a folder card's mosaic: an experiment's cover.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct FolderCover {
    pub experiment_id: String,
    pub thumbnail: ThumbnailRef,
}

/// A folder, for the gallery and the folder screen.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct FolderSummary {
    pub id: String,
    pub title: String,
    pub description: String,
    /// Experiment ids, in the folder's order.
    pub experiments: Vec<String>,
    /// Covers of the first experiments that have one, at most
    /// [`MAX_COVERS`], for the card's mosaic.
    pub covers: Vec<FolderCover>,
    pub issues: Vec<Issue>,
}

// ------------------------------------------------------------- writing --

#[derive(Debug, thiserror::Error)]
pub enum FolderError {
    #[error("a folder needs a title")]
    EmptyTitle,
    #[error("there is already a folder \"{0}\"")]
    Exists(String),
    #[error("no folder \"{0}\"")]
    NoFolder(String),
    #[error("no experiment \"{0}\"")]
    NoExperiment(String),
    #[error("{FOLDERS_FILE} has errors; fix them first: {0}")]
    Broken(String),
    #[error("could not write {FOLDERS_FILE}: {0}")]
    Io(#[from] std::io::Error),
}

/// What a folder holds, as the New folder and Edit folder dialogs send it.
#[derive(Debug, Clone, Copy)]
pub struct FolderEdit<'a> {
    pub title: &'a str,
    pub description: &'a str,
    /// Experiment ids in the order to show them. Each is taken out of any
    /// other folder.
    pub experiments: &'a [String],
}

/// Adds a folder at the end of the file; returns its id (the title as a
/// folder-style name, e.g. "Car Physics" → `car-physics`). `known` is every
/// experiment id in the library.
pub fn create_folder(root: &Path, edit: FolderEdit<'_>, known: &[&str]) -> Result<String, FolderError> {
    let id = crate::scaffold::slugify(edit.title);
    if id.is_empty() {
        return Err(FolderError::EmptyTitle);
    }
    let experiments = checked(edit.experiments, known)?;
    let mut file = FoldersDocument::read(root)?;
    if file.position(&id).is_some() {
        return Err(FolderError::Exists(id));
    }
    for experiment in &experiments {
        file.take_out(experiment);
    }
    let mut table = Table::new();
    table["id"] = value(id.as_str());
    file.folders().push(table);
    let index = file.folders().len() - 1;
    file.fill(index, edit, &experiments);
    file.write(root)?;
    tracing::info!(%id, experiments = experiments.len(), "folder created");
    Ok(id)
}

/// Replaces a folder's title, description and experiments; its id stays.
pub fn update_folder(root: &Path, id: &str, edit: FolderEdit<'_>, known: &[&str]) -> Result<(), FolderError> {
    if edit.title.trim().is_empty() {
        return Err(FolderError::EmptyTitle);
    }
    let experiments = checked(edit.experiments, known)?;
    let mut file = FoldersDocument::read(root)?;
    let index = file.position(id).ok_or_else(|| FolderError::NoFolder(id.to_owned()))?;
    for experiment in &experiments {
        file.take_out(experiment);
    }
    file.fill(index, edit, &experiments);
    file.write(root)?;
    tracing::info!(%id, experiments = experiments.len(), "folder updated");
    Ok(())
}

/// Removes a folder. Its experiments show on their own again; nothing else
/// on disk changes.
pub fn delete_folder(root: &Path, id: &str) -> Result<(), FolderError> {
    let mut file = FoldersDocument::read(root)?;
    let index = file.position(id).ok_or_else(|| FolderError::NoFolder(id.to_owned()))?;
    file.remove(index);
    file.write(root)?;
    tracing::info!(%id, "folder deleted");
    Ok(())
}

/// Moves one experiment to the end of `folder`, or out of every folder
/// (`None`). Used when an experiment is created inside a folder, before
/// the library is rescanned, so the experiment is not checked against it.
pub fn place_experiment(root: &Path, experiment: &str, folder: Option<&str>) -> Result<(), FolderError> {
    let mut file = FoldersDocument::read(root)?;
    let index = match folder {
        Some(id) => Some(file.position(id).ok_or_else(|| FolderError::NoFolder(id.to_owned()))?),
        None => None,
    };
    file.take_out(experiment);
    if let Some(index) = index {
        let table = file.table(index);
        let mut list = experiment_list(table);
        list.push(experiment.to_owned());
        table["experiments"] = Item::Value(Value::Array(layout(&list)));
    }
    file.write(root)
}

/// The dialog's experiments, each once, all known.
fn checked(experiments: &[String], known: &[&str]) -> Result<Vec<String>, FolderError> {
    let mut out: Vec<String> = Vec::new();
    for experiment in experiments {
        if !known.contains(&experiment.as_str()) {
            return Err(FolderError::NoExperiment(experiment.clone()));
        }
        if !out.contains(experiment) {
            out.push(experiment.clone());
        }
    }
    Ok(out)
}

/// `folders.toml` open for editing.
///
/// toml_edit keeps a comment with the item after it, so a file's opening
/// comment lives in the first folder's prefix. `header` holds such comments
/// while there is no folder to carry them (a new file, or one whose last
/// folder was deleted); writing puts them back in front.
struct FoldersDocument {
    doc: DocumentMut,
    header: String,
}

impl FoldersDocument {
    /// The file as it is, or a new one with the explaining header. A file
    /// that does not parse, or that the scan would reject (an unknown key),
    /// is not edited: rewriting it could drop what its author meant.
    fn read(root: &Path) -> Result<Self, FolderError> {
        let text = match std::fs::read_to_string(root.join(FOLDERS_FILE)) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => {
                return Ok(Self {
                    doc: DocumentMut::new(),
                    header: format!("{HEADER}\n"),
                });
            }
            Err(e) => return Err(e.into()),
        };
        parse(&text).map_err(FolderError::Broken)?;
        let mut doc: DocumentMut = text
            .parse()
            .map_err(|e: toml_edit::TomlError| FolderError::Broken(e.to_string()))?;
        let mut header = String::new();
        let empty = doc
            .get("folders")
            .and_then(Item::as_array_of_tables)
            .is_none_or(ArrayOfTables::is_empty);
        if empty {
            // Comments only: they would print after a new folder.
            header = doc.trailing().as_str().unwrap_or_default().to_owned();
            doc.set_trailing("");
            if !header.is_empty() && !header.ends_with("\n\n") {
                header.push('\n');
            }
        }
        Ok(Self { doc, header })
    }

    fn folders(&mut self) -> &mut ArrayOfTables {
        if !self.doc.contains_array_of_tables("folders") {
            self.doc.insert("folders", Item::ArrayOfTables(ArrayOfTables::new()));
        }
        self.doc["folders"]
            .as_array_of_tables_mut()
            .expect("the strict parse accepted folders, so it is an array of tables")
    }

    fn table(&mut self, index: usize) -> &mut Table {
        self.folders().get_mut(index).expect("an index from position()")
    }

    fn position(&mut self, id: &str) -> Option<usize> {
        self.folders()
            .iter()
            .position(|t| t.get("id").and_then(Item::as_str).is_some_and(|i| i.trim() == id))
    }

    /// Takes `experiment` out of every folder that lists it.
    fn take_out(&mut self, experiment: &str) {
        for table in self.folders().iter_mut() {
            let list = experiment_list(table);
            if list.iter().any(|e| e == experiment) {
                let rest: Vec<String> = list.into_iter().filter(|e| e != experiment).collect();
                table["experiments"] = Item::Value(Value::Array(layout(&rest)));
            }
        }
    }

    /// Writes the dialog's fields into the folder at `index`, keys in the
    /// order a person would write them (`experiments` last).
    fn fill(&mut self, index: usize, edit: FolderEdit<'_>, experiments: &[String]) {
        let table = self.table(index);
        table["title"] = value(edit.title.trim());
        let description = edit.description.trim();
        if description.is_empty() {
            table.remove("description");
        } else if table.contains_key("description") {
            table["description"] = value(description);
        } else {
            // A new key goes last; keep the long list after it.
            table.remove("experiments");
            table["description"] = value(description);
        }
        table["experiments"] = Item::Value(Value::Array(layout(experiments)));
    }

    /// Removes the folder at `index`. The first folder also carries the
    /// file's opening comment: whatever comes before its last blank line
    /// stays in the file, the comment right above it goes with it.
    fn remove(&mut self, index: usize) {
        let removed = self.folders().remove(index);
        if index > 0 {
            return;
        }
        let prefix = removed.decor().prefix().and_then(|p| p.as_str()).unwrap_or_default();
        let header = prefix.rfind("\n\n").map_or("", |end| &prefix[..end + 2]);
        if header.is_empty() {
            return;
        }
        let header = header.to_owned();
        match self.folders().get_mut(0) {
            Some(next) => {
                let own = next.decor().prefix().and_then(|p| p.as_str()).unwrap_or_default();
                let own = own.trim_start_matches('\n').to_owned();
                next.decor_mut().set_prefix(format!("{header}{own}"));
            }
            None => self.header = header,
        }
    }

    /// Replaces the file atomically (a temporary file renamed over it), so
    /// the watcher never reads half of it.
    fn write(&mut self, root: &Path) -> Result<(), FolderError> {
        let header = std::mem::take(&mut self.header);
        if !header.is_empty() {
            match self.folders().get_mut(0) {
                Some(first) => {
                    let own = first.decor().prefix().and_then(|p| p.as_str()).unwrap_or_default();
                    let own = own.trim_start_matches('\n').to_owned();
                    first.decor_mut().set_prefix(format!("{header}{own}"));
                }
                None => self.doc.set_trailing(header.trim_end_matches('\n').to_owned() + "\n"),
            }
        }
        let mut temp = tempfile::NamedTempFile::new_in(root)?;
        temp.write_all(self.doc.to_string().as_bytes())?;
        temp.persist(root.join(FOLDERS_FILE)).map_err(|e| e.error)?;
        Ok(())
    }
}

/// A folder table's experiment ids, as written.
fn experiment_list(table: &Table) -> Vec<String> {
    table
        .get("experiments")
        .and_then(Item::as_array)
        .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect())
        .unwrap_or_default()
}

/// One experiment per line, as a person would write a long list.
fn layout(experiments: &[String]) -> Array {
    let mut array: Array = experiments.iter().map(String::as_str).collect();
    if !experiments.is_empty() {
        for item in array.iter_mut() {
            item.decor_mut().set_prefix("\n  ");
            item.decor_mut().set_suffix("");
        }
        array.set_trailing_comma(true);
        array.set_trailing("\n");
    }
    array
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::issue::Severity;

    const KNOWN: [&str; 5] = ["tyres", "handling", "braking", "glass", "fractals"];

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_owned()).collect()
    }

    fn edit<'a>(title: &'a str, experiments: &'a [String]) -> FolderEdit<'a> {
        FolderEdit {
            title,
            description: "",
            experiments,
        }
    }

    fn load(root: &Path) -> Folders {
        Folders::load(root, &KNOWN)
    }

    #[test]
    fn no_file_means_no_folders() {
        let root = tempfile::tempdir().unwrap();
        assert_eq!(load(root.path()), Folders::default());
    }

    #[test]
    fn folders_keep_the_files_order_and_their_own() {
        let manifest = parse(
            r#"
            [[folders]]
            id = "cars"
            title = "Cars"
            description = "Grip, turns, stops."
            experiments = ["tyres", "handling", "braking"]

            [[folders]]
            id = "maths"
            title = "Maths"
            experiments = ["fractals"]
            "#,
        )
        .unwrap();
        let folders = Folders::resolve(manifest, &KNOWN);
        assert!(folders.issues.is_empty());
        let titles: Vec<_> = folders.folders.iter().map(|f| f.title.as_str()).collect();
        assert_eq!(titles, ["Cars", "Maths"]);
        let cars = folders.folder("cars").unwrap();
        assert_eq!(
            cars.experiments,
            ["tyres", "handling", "braking"],
            "listed order, not sorted"
        );
        assert_eq!(cars.description, "Grip, turns, stops.");
        assert!(cars.issues.is_empty());
        assert_eq!(folders.folder_of("braking").unwrap().id, "cars");
        assert!(folders.folder_of("glass").is_none(), "glass is on its own");
    }

    #[test]
    fn problems_are_issues_and_the_first_folder_keeps_an_experiment() {
        let manifest = parse(
            r#"
            [[folders]]
            id = "cars"
            title = "Cars"
            experiments = ["tyres", "spaceships", "tyres"]

            [[folders]]
            id = "also-cars"
            title = ""
            experiments = ["tyres", "handling"]

            [[folders]]
            id = "cars"
            title = "Cars again"

            [[folders]]
            id = " "
            title = "Nameless"
            "#,
        )
        .unwrap();
        let folders = Folders::resolve(manifest, &KNOWN);
        let shown: Vec<_> = folders.folders.iter().map(|f| f.id.as_str()).collect();
        assert_eq!(shown, ["cars", "also-cars"]);
        assert_eq!(folders.issues.len(), 2, "{:?}", folders.issues);
        assert!(folders.issues.iter().all(|i| i.severity == Severity::Error));
        assert!(folders.issues[0].message.contains("earlier folder"));
        assert_eq!(folders.issues[1].field, "folders[3].id");

        let cars = folders.folder("cars").unwrap();
        assert_eq!(cars.experiments, ["tyres"]);
        let messages: Vec<_> = cars.issues.iter().map(|i| i.message.as_str()).collect();
        assert_eq!(
            messages,
            ["no experiment folder named \"spaceships\"", "\"tyres\" is listed twice"]
        );

        let also = folders.folder("also-cars").unwrap();
        assert_eq!(also.title, "also-cars", "an empty title falls back to the id");
        assert_eq!(also.experiments, ["handling"]);
        assert!(
            also.issues
                .iter()
                .any(|i| i.field == "title" && i.severity == Severity::Error)
        );
        assert!(
            also.issues
                .iter()
                .any(|i| i.message == "\"tyres\" is already in Cars, which keeps it")
        );
    }

    #[test]
    fn a_file_that_does_not_parse_is_one_issue_and_no_folders() {
        let root = tempfile::tempdir().unwrap();
        std::fs::write(
            root.path().join(FOLDERS_FILE),
            "[[folders]]\nid = \"cars\"\ntitle = \"Cars\"\nexperimets = []\n",
        )
        .unwrap();
        let folders = load(root.path());
        assert!(folders.folders.is_empty());
        assert_eq!(folders.issues.len(), 1);
        assert_eq!(folders.issues[0].field, FOLDERS_FILE);
        assert!(folders.issues[0].message.contains("experimets"), "{:?}", folders.issues);
    }

    #[test]
    fn creating_a_folder_writes_a_readable_file() {
        let root = tempfile::tempdir().unwrap();
        let list = ids(&["tyres", "handling"]);
        let id = create_folder(
            root.path(),
            FolderEdit {
                title: "  Car Physics ",
                description: "Grip and turns.",
                experiments: &list,
            },
            &KNOWN,
        )
        .unwrap();
        assert_eq!(id, "car-physics");
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert!(text.starts_with(HEADER), "{text}");
        assert!(
            text.ends_with(
                "[[folders]]\nid = \"car-physics\"\ntitle = \"Car Physics\"\ndescription = \"Grip and turns.\"\nexperiments = [\n  \"tyres\",\n  \"handling\",\n]\n"
            ),
            "{text}"
        );
        let folders = load(root.path());
        assert_eq!(folders.folder("car-physics").unwrap().experiments, list);

        // The same title again, or one with nothing to make a name of.
        assert!(matches!(
            create_folder(root.path(), edit("Car physics", &[]), &KNOWN),
            Err(FolderError::Exists(id)) if id == "car-physics"
        ));
        assert!(matches!(
            create_folder(root.path(), edit(" !? ", &[]), &KNOWN),
            Err(FolderError::EmptyTitle)
        ));
        assert!(matches!(
            create_folder(root.path(), edit("Space", &ids(&["rockets"])), &KNOWN),
            Err(FolderError::NoExperiment(e)) if e == "rockets"
        ));
    }

    #[test]
    fn an_experiment_moves_to_the_folder_it_is_put_in() {
        let root = tempfile::tempdir().unwrap();
        create_folder(
            root.path(),
            edit("Cars", &ids(&["tyres", "handling", "braking"])),
            &KNOWN,
        )
        .unwrap();
        create_folder(
            root.path(),
            edit("Favourites", &ids(&["braking", "glass", "glass"])),
            &KNOWN,
        )
        .unwrap();
        let folders = load(root.path());
        assert!(
            folders.folders.iter().all(|f| f.issues.is_empty()),
            "moving leaves no duplicates: {:?}",
            folders.folders
        );
        assert_eq!(folders.folder("cars").unwrap().experiments, ["tyres", "handling"]);
        assert_eq!(folders.folder("favourites").unwrap().experiments, ["braking", "glass"]);

        place_experiment(root.path(), "handling", Some("favourites")).unwrap();
        place_experiment(root.path(), "tyres", None).unwrap();
        let folders = load(root.path());
        assert!(folders.folder("cars").unwrap().experiments.is_empty());
        assert_eq!(
            folders.folder("favourites").unwrap().experiments,
            ["braking", "glass", "handling"]
        );
        assert!(folders.folder_of("tyres").is_none());
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert!(
            text.contains("experiments = []\n"),
            "an emptied folder reads cleanly: {text}"
        );
        assert!(matches!(
            place_experiment(root.path(), "tyres", Some("nowhere")),
            Err(FolderError::NoFolder(_))
        ));
    }

    #[test]
    fn edits_keep_hand_written_comments_and_the_id() {
        let root = tempfile::tempdir().unwrap();
        let original = "\
# My folders.

# The car series, in learning order.
[[folders]]
id = \"cars\"
title = \"Cars\"
experiments = [\"tyres\", \"handling\"]

[[folders]]
id = \"maths\" # keep me
title = \"Maths\"
experiments = [\"fractals\"]
";
        std::fs::write(root.path().join(FOLDERS_FILE), original).unwrap();
        update_folder(
            root.path(),
            "cars",
            FolderEdit {
                title: "Car Physics",
                description: "From one tyre to a soft-body car.",
                experiments: &ids(&["tyres", "handling", "braking"]),
            },
            &KNOWN,
        )
        .unwrap();
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert!(
            text.starts_with("# My folders.\n\n# The car series, in learning order.\n[[folders]]\nid = \"cars\"\n"),
            "{text}"
        );
        assert!(text.contains("id = \"maths\" # keep me"), "{text}");
        let folders = load(root.path());
        let cars = folders.folder("cars").unwrap();
        assert_eq!(cars.title, "Car Physics", "renamed, same id");
        assert_eq!(cars.description, "From one tyre to a soft-body car.");
        assert_eq!(cars.experiments, ["tyres", "handling", "braking"]);

        delete_folder(root.path(), "cars").unwrap();
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert!(text.starts_with("# My folders.\n"), "{text}");
        assert!(text.contains("id = \"maths\" # keep me"), "{text}");
        let folders = load(root.path());
        assert!(folders.folder("cars").is_none());
        assert!(
            folders.folder_of("tyres").is_none(),
            "its experiments are on their own again"
        );
        assert!(matches!(
            delete_folder(root.path(), "cars"),
            Err(FolderError::NoFolder(_))
        ));
        assert!(matches!(
            update_folder(root.path(), "maths", edit("  ", &[]), &KNOWN),
            Err(FolderError::EmptyTitle)
        ));
    }

    #[test]
    fn the_header_survives_the_last_folder_going() {
        let root = tempfile::tempdir().unwrap();
        create_folder(root.path(), edit("Cars", &ids(&["tyres"])), &KNOWN).unwrap();
        delete_folder(root.path(), "cars").unwrap();
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert_eq!(text, HEADER, "only the header is left");
        assert_eq!(load(root.path()), Folders::default());

        create_folder(root.path(), edit("Maths", &ids(&["fractals"])), &KNOWN).unwrap();
        let text = std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap();
        assert!(
            text.starts_with(&format!("{HEADER}\n[[folders]]\nid = \"maths\"")),
            "{text}"
        );
        assert_eq!(text.matches("# Folders on").count(), 1, "{text}");
    }

    #[test]
    fn a_broken_file_is_not_edited() {
        let root = tempfile::tempdir().unwrap();
        let broken = "[[folders]]\nid = \"cars\"\ntitle = \"Cars\"\nicon = \"car\"\n";
        std::fs::write(root.path().join(FOLDERS_FILE), broken).unwrap();
        assert!(matches!(
            create_folder(root.path(), edit("Maths", &[]), &KNOWN),
            Err(FolderError::Broken(message)) if message.contains("icon")
        ));
        assert_eq!(std::fs::read_to_string(root.path().join(FOLDERS_FILE)).unwrap(), broken);
    }
}
