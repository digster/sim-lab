//! The repository's own library is complete: every experiment and algorithm
//! in `experiments/` parses and validates without issues, explains itself
//! in a README.md (CLAUDE.md asks for one in every folder), and has a
//! thumbnail for its card; and the gallery's folders (`folders.toml`) name
//! only experiments that exist, each once.

use std::path::PathBuf;

use simlab_core::Library;

#[test]
fn every_experiment_and_algorithm_is_valid_explained_and_pictured() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../experiments");
    let library = Library::scan(&root).expect("the experiments folder");
    assert!(!library.experiments.is_empty(), "no experiments found");
    let mut problems = Vec::new();
    for experiment in &library.experiments {
        if !experiment.issues.is_empty() {
            problems.push(format!("{}: {:?}", experiment.id, experiment.issues));
        }
        if !experiment.dir.join("README.md").is_file() {
            problems.push(format!("{}: no README.md", experiment.id));
        }
        for algorithm in &experiment.algorithms {
            let id = format!("{}/{}", experiment.id, algorithm.id);
            // Missing tools (cargo, uv, ffmpeg) are the machine's business,
            // not the library's; anything else is a mistake in the folder.
            if !algorithm.issues.is_empty() {
                problems.push(format!("{id}: {:?}", algorithm.issues));
            }
            if !algorithm.dir.join("README.md").is_file() {
                problems.push(format!("{id}: no README.md"));
            }
            if algorithm.thumbnail.is_none() {
                problems.push(format!("{id}: no thumbnail"));
            }
        }
    }
    assert!(problems.is_empty(), "library problems:\n{}", problems.join("\n"));
}

#[test]
fn the_gallery_folders_are_valid_and_pictured() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../experiments");
    let library = Library::scan(&root).expect("the experiments folder");
    assert!(
        library.folders.issues.is_empty(),
        "folders.toml: {:?}",
        library.folders.issues
    );
    let mut problems = Vec::new();
    for folder in library.folder_summaries() {
        if !folder.issues.is_empty() {
            problems.push(format!("{}: {:?}", folder.id, folder.issues));
        }
        if folder.experiments.is_empty() {
            problems.push(format!("{}: no experiments", folder.id));
        }
        if folder.covers.len() != folder.experiments.len().min(4) {
            problems.push(format!("{}: {} covers for its mosaic", folder.id, folder.covers.len()));
        }
    }
    assert!(problems.is_empty(), "folder problems:\n{}", problems.join("\n"));
}
