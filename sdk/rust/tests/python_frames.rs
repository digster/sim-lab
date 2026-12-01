//! The frame file is a contract between languages: frames written by the
//! Python SDK must read back through the Rust reader the app uses.
//! Skipped when `uv` is not installed.

use std::path::PathBuf;
use std::process::Command;

use simlab::frames::{FrameHeader, FrameReader};

#[test]
fn frames_written_by_python_read_back_in_rust() {
    if Command::new("uv").arg("--version").output().is_err() {
        eprintln!("uv not installed; skipping");
        return;
    }
    let project = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../python");
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("frames");
    let script = "import os, simlab\n\
                  f = simlab.FrameFile(os.environ['FRAMES'], 2, 1)\n\
                  f.write(bytes([1, 2, 3, 4, 5, 6, 7, 8]))\n\
                  f.write(bytes([9, 9, 9, 9, 8, 8, 8, 8]))\n";
    let output = Command::new("uv")
        .args(["run", "--quiet", "--project"])
        .arg(&project)
        .args(["python", "-c", script])
        .env("FRAMES", &path)
        .output()
        .expect("run uv");
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    assert_eq!(
        String::from_utf8_lossy(&output.stdout).lines().collect::<Vec<_>>(),
        [r#"{"type":"frame","buffer":0}"#, r#"{"type":"frame","buffer":1}"#]
    );

    let reader = FrameReader::open(&path).unwrap();
    let mut out = Vec::new();
    assert_eq!(reader.read(1, &mut out).unwrap(), FrameHeader { width: 2, height: 1 });
    assert_eq!(out, [9, 9, 9, 9, 8, 8, 8, 8]);
    reader.read(0, &mut out).unwrap();
    assert_eq!(out, [1, 2, 3, 4, 5, 6, 7, 8]);
}
