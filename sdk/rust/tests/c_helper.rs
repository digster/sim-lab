//! The C helper (sdk/c) speaks the same protocol as the app: it must receive
//! the exact IOSurfaces the app serves, and write frames the app can read.
//! Skipped when clang is not installed.

use std::path::PathBuf;
use std::process::Command;

use simlab::SharedSurface;
use simlab::frames::{FrameHeader, FrameReader};
use simlab::rendezvous::{RendezvousServer, SurfaceGrant, service_name_for_pid};

#[test]
fn c_programs_get_the_same_surfaces_and_write_readable_frames() {
    let sdk = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../c");
    let dir = tempfile::tempdir().unwrap();
    let binary = dir.path().join("contract_check");
    let compiled = Command::new("clang")
        .args(["-std=c11", "-Wall", "-Werror", "-O1", "-o"])
        .arg(&binary)
        .arg(sdk.join("simlab.c"))
        .arg(sdk.join("examples/contract_check.c"))
        .args(["-framework", "IOSurface", "-framework", "CoreFoundation"])
        .output();
    let Ok(compiled) = compiled else {
        eprintln!("clang not installed; skipping");
        return;
    };
    assert!(
        compiled.status.success(),
        "{}",
        String::from_utf8_lossy(&compiled.stderr)
    );

    let name = format!("{}.c-helper", service_name_for_pid(std::process::id()));
    let server = RendezvousServer::check_in(&name).unwrap();
    let grant = SurfaceGrant::new(48, 32, 5).unwrap();
    let ids = grant.surfaces.each_ref().map(SharedSurface::id);
    std::thread::spawn(move || server.serve(move || Some(grant.clone()), |_| {}));

    let frames = dir.path().join("frames");
    let output = Command::new(&binary)
        .env("SIMLAB_SURFACE_SERVICE", &name)
        .env("SIMLAB_FRAMES", &frames)
        .output()
        .unwrap();
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(
        stderr.contains(&format!("surfaces {} {} generation 5 size 48x32", ids[0], ids[1])),
        "{stderr}"
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert_eq!(
        stdout.lines().collect::<Vec<_>>(),
        [
            r#"{"type":"frame","generation":5,"buffer":1}"#,
            r#"{"type":"frame","buffer":0}"#,
            r#"{"type":"frame","buffer":1}"#,
        ]
    );
    for line in stdout.lines() {
        assert!(
            simlab::protocol::FromProgram::parse(line).is_some(),
            "the app understands {line}"
        );
    }

    let reader = FrameReader::open(&frames).unwrap();
    let mut out = Vec::new();
    assert_eq!(reader.read(1, &mut out).unwrap(), FrameHeader { width: 2, height: 1 });
    assert_eq!(out, [9, 9, 9, 9, 8, 8, 8, 8]);
}
