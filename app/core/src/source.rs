//! Reading and saving an algorithm's source files for the code pane.

use std::io::Write;
use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

/// Files bigger than this are not shown (generated data, binaries).
pub const MAX_SOURCE_BYTES: u64 = 512 * 1024;

/// One tab in the code pane.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SourceFile {
    /// Path relative to the algorithm folder, as listed in the manifest.
    pub name: String,
    /// Syntax-highlighting mode for the code pane.
    pub language: String,
    #[ts(optional)]
    pub content: Option<String>,
    /// Why the content is missing, if it is.
    #[ts(optional)]
    pub error: Option<String>,
}

/// Highlighting mode by file extension.
pub fn language_for(file: &str) -> &'static str {
    let ext = Path::new(file)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "rs" => "rust",
        "py" => "python",
        "c" | "h" => "c",
        "cc" | "cpp" | "cxx" | "hpp" | "hh" | "m" | "mm" => "cpp",
        "glsl" | "vert" | "frag" | "comp" => "glsl",
        "wgsl" => "wgsl",
        "js" | "mjs" => "javascript",
        "ts" => "typescript",
        "toml" => "toml",
        "json" => "json",
        "md" => "markdown",
        "sh" => "shell",
        _ => "text",
    }
}

/// Reads one listed file; problems become a message instead of an error.
pub fn read_source(dir: &Path, name: &str) -> SourceFile {
    let language = language_for(name).to_owned();
    let path = dir.join(name);
    let result = std::fs::metadata(&path).and_then(|meta| {
        if meta.len() > MAX_SOURCE_BYTES {
            Err(std::io::Error::other(format!(
                "too large to show ({} KiB; limit {} KiB)",
                meta.len() / 1024,
                MAX_SOURCE_BYTES / 1024
            )))
        } else {
            std::fs::read(&path)
        }
    });
    let (content, error) = match result {
        Ok(bytes) => match String::from_utf8(bytes) {
            Ok(text) => (Some(text), None),
            Err(_) => (None, Some("not a text file".to_owned())),
        },
        Err(e) => (None, Some(e.to_string())),
    };
    SourceFile {
        name: name.to_owned(),
        language,
        content,
        error,
    }
}

#[derive(Debug, thiserror::Error)]
pub enum SaveError {
    #[error("{0} is not one of the algorithm's files")]
    NotListed(String),
    #[error("too large to save ({0} KiB; limit {limit} KiB)", limit = MAX_SOURCE_BYTES / 1024)]
    TooLarge(u64),
    #[error("could not save {name}: {source}")]
    Io {
        name: String,
        #[source]
        source: std::io::Error,
    },
}

/// Saves `content` to `name` in `dir`. Only files in `listed` (the
/// manifest's `files`, which validation keeps inside the folder or the
/// experiment's shared folder) can be written, so the interface cannot be
/// used to write anywhere else.
///
/// The text goes to a temporary file next to the target first and is then
/// renamed over it, so a watcher or a build never sees half a file.
pub fn write_source(dir: &Path, listed: &[String], name: &str, content: &str) -> Result<(), SaveError> {
    // A listed file can still point outside if its manifest has that error;
    // check again rather than trust validation ran.
    if !listed.iter().any(|f| f == name) || !crate::manifest::is_listable(name) {
        return Err(SaveError::NotListed(name.to_owned()));
    }
    if content.len() as u64 > MAX_SOURCE_BYTES {
        return Err(SaveError::TooLarge(content.len() as u64 / 1024));
    }
    let io = |source| SaveError::Io {
        name: name.to_owned(),
        source,
    };
    let path = dir.join(name);
    let parent = path.parent().unwrap_or(dir);
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(io)?;
    temp.write_all(content.as_bytes()).map_err(io)?;
    // Keep the original's permissions (an executable script stays one).
    if let Ok(meta) = std::fs::metadata(&path) {
        temp.as_file().set_permissions(meta.permissions()).map_err(io)?;
    }
    temp.persist(&path).map_err(|e| io(e.error))?;
    tracing::info!(file = %path.display(), bytes = content.len(), "source saved");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn languages_by_extension() {
        assert_eq!(language_for("src/main.rs"), "rust");
        assert_eq!(language_for("water.FRAG"), "glsl");
        assert_eq!(language_for("ocean.py"), "python");
        assert_eq!(language_for("Makefile"), "text");
    }

    #[test]
    fn reads_text_and_reports_problems() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.wgsl"), "fn main() {}").unwrap();
        std::fs::write(dir.path().join("b.bin"), [0xff, 0xfe, 0x00]).unwrap();

        let ok = read_source(dir.path(), "a.wgsl");
        assert_eq!(ok.content.as_deref(), Some("fn main() {}"));
        assert_eq!(ok.language, "wgsl");

        assert_eq!(
            read_source(dir.path(), "b.bin").error.as_deref(),
            Some("not a text file")
        );
        assert!(read_source(dir.path(), "missing.rs").error.is_some());
    }

    #[test]
    fn saves_only_listed_files() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("src")).unwrap();
        let listed = vec!["src/main.rs".to_owned()];

        write_source(dir.path(), &listed, "src/main.rs", "fn main() {}\n").unwrap();
        assert_eq!(
            std::fs::read_to_string(dir.path().join("src/main.rs")).unwrap(),
            "fn main() {}\n"
        );
        // Saving again replaces the file.
        write_source(dir.path(), &listed, "src/main.rs", "").unwrap();
        assert_eq!(std::fs::read_to_string(dir.path().join("src/main.rs")).unwrap(), "");

        assert!(matches!(
            write_source(dir.path(), &listed, "../escape.rs", "x"),
            Err(SaveError::NotListed(_))
        ));
        let escaping = vec!["../escape.rs".to_owned()];
        assert!(matches!(
            write_source(dir.path(), &escaping, "../escape.rs", "x"),
            Err(SaveError::NotListed(_))
        ));
        assert!(matches!(
            write_source(dir.path(), &listed, "algorithm.toml", "x"),
            Err(SaveError::NotListed(_))
        ));
        // A shared file the algorithm lists is saved in the experiment's shared folder.
        let experiment = tempfile::tempdir().unwrap();
        let alg = experiment.path().join("astar");
        std::fs::create_dir_all(experiment.path().join("shared")).unwrap();
        std::fs::create_dir_all(&alg).unwrap();
        let with_shared = vec!["main.ts".to_owned(), "../shared/grid.ts".to_owned()];
        write_source(&alg, &with_shared, "../shared/grid.ts", "export {};\n").unwrap();
        assert_eq!(
            std::fs::read_to_string(experiment.path().join("shared/grid.ts")).unwrap(),
            "export {};\n"
        );
        let climbing = vec!["../shared/../escape.ts".to_owned()];
        assert!(matches!(
            write_source(&alg, &climbing, "../shared/../escape.ts", "x"),
            Err(SaveError::NotListed(_))
        ));

        let big = "a".repeat(MAX_SOURCE_BYTES as usize + 1);
        assert!(matches!(
            write_source(dir.path(), &listed, "src/main.rs", &big),
            Err(SaveError::TooLarge(_))
        ));
        // No temporary files are left behind.
        assert_eq!(std::fs::read_dir(dir.path().join("src")).unwrap().count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn saving_keeps_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let script = dir.path().join("run.sh");
        std::fs::write(&script, "#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        write_source(dir.path(), &["run.sh".to_owned()], "run.sh", "#!/bin/sh\necho hi\n").unwrap();
        assert_eq!(std::fs::metadata(&script).unwrap().permissions().mode() & 0o777, 0o755);
    }

    #[test]
    fn large_files_are_not_loaded() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("big.txt"), vec![b'a'; MAX_SOURCE_BYTES as usize + 1]).unwrap();
        let file = read_source(dir.path(), "big.txt");
        assert!(file.content.is_none());
        assert!(file.error.unwrap().contains("too large"));
    }
}
