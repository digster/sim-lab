//! The C helper (sdk/c) speaks the same protocol as the app: it must receive
//! the exact IOSurfaces the app serves, and write frames the app can read.
//! Skipped when clang is not installed. macOS only (IOSurface, Mach).
#![cfg(target_os = "macos")]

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

/// Compiles `sources` with the system's clang into `binary`; `false` when
/// clang is not installed.
fn compile(binary: &std::path::Path, sources: &[(&str, &[&str])], dir: &std::path::Path) -> bool {
    let mut objects = Vec::new();
    for (i, (source, flags)) in sources.iter().enumerate() {
        let object = dir.join(format!("{i}.o"));
        let compiler = if source.ends_with(".mm") { "clang++" } else { "clang" };
        let Ok(out) = Command::new(compiler)
            .args(*flags)
            .args(["-Wall", "-Werror", "-O1", "-c", "-o"])
            .arg(&object)
            .arg(source)
            .output()
        else {
            return false;
        };
        assert!(
            out.status.success(),
            "{source}: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        objects.push(object);
    }
    let out = Command::new("clang++")
        .arg("-o")
        .arg(binary)
        .args(&objects)
        .args(["-framework", "Metal", "-framework", "IOSurface"])
        .args(["-framework", "CoreFoundation", "-framework", "Foundation"])
        .output()
        .unwrap();
    assert!(out.status.success(), "link: {}", String::from_utf8_lossy(&out.stderr));
    true
}

#[test]
fn c_and_cpp_programs_render_into_the_surfaces_through_metal_textures() {
    let sdk = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../c");
    let dir = tempfile::tempdir().unwrap();
    let binary = dir.path().join("metal_check");
    let path = |p: &str| sdk.join(p).display().to_string();
    let (c, m, mm) = (
        path("simlab.c"),
        path("simlab_metal.m"),
        path("examples/metal_check.mm"),
    );
    let compiled = compile(
        &binary,
        &[
            (&c, &["-std=c11"]),
            (&m, &["-fobjc-arc"]),
            (&mm, &["-fobjc-arc", "-std=c++17"]),
        ],
        dir.path(),
    );
    if !compiled {
        eprintln!("clang not installed; skipping");
        return;
    }

    let name = format!("{}.c-metal", service_name_for_pid(std::process::id()));
    let server = RendezvousServer::check_in(&name).unwrap();
    let grant = SurfaceGrant::new(40, 24, 9).unwrap();
    let served = grant.clone();
    std::thread::spawn(move || server.serve(move || Some(served.clone()), |_| {}));

    let output = Command::new(&binary)
        .env("SIMLAB_SURFACE_SERVICE", &name)
        .output()
        .unwrap();
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(
        stderr.contains("texture 0 40x24") && stderr.contains("texture 1 40x24"),
        "{stderr}"
    );
    assert_eq!(
        String::from_utf8_lossy(&output.stdout).lines().collect::<Vec<_>>(),
        [
            r#"{"type":"frame","generation":9,"buffer":0}"#,
            r#"{"type":"frame","generation":9,"buffer":1}"#,
        ]
    );
    // What the program rendered is in the surfaces the app shows (BGRA).
    assert_eq!(
        grant.surfaces[0].read_pixel(20, 12),
        Some([0, 0, 255, 255]),
        "buffer 0 red"
    );
    assert_eq!(
        grant.surfaces[1].read_pixel(20, 12),
        Some([255, 0, 0, 255]),
        "buffer 1 blue"
    );
}
