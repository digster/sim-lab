//! Where snapshots and recordings go, and what they are called.
//!
//! `SIMLAB_CAPTURES`, else `~/Pictures/Sim Lab/` (the smoke check uses its
//! own output folder). Names read like macOS's own screenshots:
//! `Gerstner Waves 2026-12-01 at 14.03.27.png`.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// The captures folder (created on first use by [`new_path`]).
pub fn dir() -> PathBuf {
    if let Some(path) = std::env::var_os("SIMLAB_CAPTURES") {
        return PathBuf::from(path);
    }
    if crate::smoke::enabled() || crate::tour::enabled() {
        return crate::smoke::output_dir().join("captures");
    }
    let home = std::env::var_os("HOME").map_or_else(|| PathBuf::from("."), PathBuf::from);
    home.join("Pictures").join("Sim Lab")
}

/// Local date and time as `2026-12-01 at 14.03.27`.
fn timestamp(time: SystemTime) -> String {
    let secs = time
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs() as libc::time_t)
        .unwrap_or(0);
    // SAFETY: localtime_r writes into the zeroed `tm` we own; both pointers
    // are valid for the call.
    let tm = unsafe {
        let mut tm: libc::tm = std::mem::zeroed();
        libc::localtime_r(&secs, &mut tm);
        tm
    };
    format!(
        "{:04}-{:02}-{:02} at {:02}.{:02}.{:02}",
        tm.tm_year + 1900,
        tm.tm_mon + 1,
        tm.tm_mday,
        tm.tm_hour,
        tm.tm_min,
        tm.tm_sec
    )
}

/// A title made safe for a file name (no `/` or `:`, which Finder shows as
/// each other).
fn file_title(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| {
            if matches!(c, '/' | ':' | '\\') || c.is_control() {
                '-'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.');
    if trimmed.is_empty() {
        "Sim Lab".into()
    } else {
        trimmed.into()
    }
}

/// A new, unused path in the captures folder for `title` with `extension`.
pub fn new_path(title: &str, extension: &str) -> std::io::Result<PathBuf> {
    let dir = dir();
    std::fs::create_dir_all(&dir)?;
    let base = format!("{} {}", file_title(title), timestamp(SystemTime::now()));
    let mut path = dir.join(format!("{base}.{extension}"));
    // Two captures in the same second get a counter, like Finder's copies.
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{base} {n}.{extension}"));
        n += 1;
    }
    Ok(path)
}

/// Shows `path` in Finder. Only files in the captures folder, so the
/// interface cannot use it to open arbitrary paths.
pub fn reveal(path: &Path) -> Result<(), String> {
    let inside = path
        .canonicalize()
        .ok()
        .zip(dir().canonicalize().ok())
        .is_some_and(|(file, dir)| file.starts_with(dir));
    if !inside {
        return Err(format!("{} is not a capture", path.display()));
    }
    std::process::Command::new("/usr/bin/open")
        .arg("-R")
        .arg(path)
        .status()
        .map_err(|e| e.to_string())
        .and_then(|s| {
            if s.success() {
                Ok(())
            } else {
                Err(format!("open -R exited with {s}"))
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_become_file_names() {
        assert_eq!(file_title("FFT Ocean"), "FFT Ocean");
        assert_eq!(file_title("A/B: test"), "A-B- test");
        assert_eq!(file_title("..."), "Sim Lab");
    }

    #[test]
    fn timestamps_read_like_screenshots() {
        let stamp = timestamp(SystemTime::now());
        // "2026-12-01 at 14.03.27"
        assert_eq!(stamp.len(), 22, "{stamp}");
        assert_eq!(&stamp[10..14], " at ");
    }
}
