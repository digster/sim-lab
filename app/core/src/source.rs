//! Reading an algorithm's source files for the code pane.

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
    fn large_files_are_not_loaded() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("big.txt"), vec![b'a'; MAX_SOURCE_BYTES as usize + 1]).unwrap();
        let file = read_source(dir.path(), "big.txt");
        assert!(file.content.is_none());
        assert!(file.error.unwrap().contains("too large"));
    }
}
