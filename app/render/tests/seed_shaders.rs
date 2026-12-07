//! Every shader algorithm in `experiments/` is rendered off-screen and
//! compared with its reference image in `tests/reference/`.
//!
//! A missing reference is written (and the test passes, saying so). After an
//! intended visual change, refresh them all with
//! `SIMLAB_UPDATE_REFERENCE=1 cargo test -p simlab-render --test seed_shaders`.
//!
//! References are Metal renders, so they are written only on macOS, where
//! every shader is compared with its reference within `MEAN_TOLERANCE`.
//! Off macOS (a software Vulkan device such as SwiftShader in a Linux
//! container) the existing references are still compared: most shaders
//! differ from Metal by a mean of 0.0 to 0.8 there, well inside the
//! tolerance. A few cannot match on another GPU at all, because a hash or a
//! turbulent flow turns the drivers' last-bit differences into a different
//! picture; `OFF_METAL` lists them and how each is checked there instead.
//! A shader with no reference yet is rendered and checked for a non-blank
//! image; its reference is written on the next run on a Mac.
//!
//! Every shader is checked before the test fails, so one mismatch does not
//! hide the others; each mismatch writes `<reference>.actual.png` beside its
//! reference (ignored by git).

use std::collections::HashSet;
use std::path::PathBuf;

use simlab::gpu::Gpu;
use simlab_core::params::ParamValues;
use simlab_core::{Algorithm, Library, Runtime};
use simlab_render::Image;
use simlab_render::snapshot::render_shader;

const SIZE: (u32, u32) = (320, 200);
const TIME: f32 = 2.0;
/// Mean per-channel difference allowed (GPU drivers differ slightly).
const MEAN_TOLERANCE: f64 = 1.5;

/// How a shader listed in `OFF_METAL` is checked on a GPU other than Metal.
#[derive(Debug, Clone, Copy, PartialEq)]
enum OffMetal {
    /// Compared with its reference within this mean difference instead.
    Within(f64),
    /// Not compared with its reference: only checked for a non-blank image.
    NotCompared,
}

/// Shaders that cannot match their Metal reference within `MEAN_TOLERANCE`
/// on another GPU, and how each is checked there instead. Ignored on a Mac.
///
/// The means are SwiftShader against Metal (Chromium 1243's SwiftShader,
/// December 2026); LEARNINGS.md has the measurements behind the reasons.
/// `Within(3.0)` is about one and a half times the largest of them, and still
/// well short of a blank frame (9.0 for GPU Fluid, whose plume covers a
/// quarter of the frame; 42 to 46 for the others). Where no tolerance could
/// tell a different GPU from a broken shader, the shader is not compared.
const OFF_METAL: &[(&str, OffMetal)] = &[
    // 1.74. Same plume, different swirls: the GPUs' bilinear filters differ in
    // precision (rounding SwiftShader's weights to 8 bits moves its render by
    // 1.46), and vorticity confinement amplifies that over 240 steps (0.06
    // with confinement off).
    ("fluid-simulation/gpu-fluid", OffMetal::Within(3.0)),
    // 1.68 and 2.23. The bubble matches; the bokeh discs behind it are placed
    // by fract(sin(x) * 43758.5) with x up to about 4000, where one rounding
    // step in sin moves the hash by a third of its range. soap-bubbles/foam
    // draws the same bokeh (shared/film.glsl) but passes, at 1.35: add it here
    // if another driver's draw tips it over.
    ("soap-bubbles/static-film", OffMetal::Within(3.0)),
    ("soap-bubbles/draining-film", OffMetal::Within(3.0)),
    // 1.75. Some droplets sit elsewhere: hash2(p) hashes p + hash(p), so a
    // rounding difference in the first hash becomes a different second one.
    ("water-on-glass/condensation", OffMetal::Within(3.0)),
    // 12.6, against 43 for a blank frame. The plates' centres are a hash of a
    // hash too, and a moved centre redraws a whole plate and its cracks.
    ("molten/cooling-crust", OffMetal::NotCompared),
    // 46.4, against 49.7 for a blank frame. The starting patches are placed by
    // a sin hash, so another GPU grows an unrelated pattern of the same kind.
    ("pattern-formation/gray-scott", OffMetal::NotCompared),
];

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// The mean difference from its reference allowed for the shader `id`, or
/// `None` if it is not compared. On Metal every shader gets `MEAN_TOLERANCE`.
fn tolerance(id: &str, metal: bool) -> Option<f64> {
    let exception = OFF_METAL.iter().find(|(listed, _)| *listed == id).map(|(_, how)| *how);
    match (metal, exception) {
        (true, _) | (false, None) => Some(MEAN_TOLERANCE),
        (false, Some(OffMetal::Within(t))) => Some(t),
        (false, Some(OffMetal::NotCompared)) => None,
    }
}

#[test]
fn seed_shaders_match_their_reference_images() {
    let library = Library::scan(&repo().join("experiments")).expect("experiments folder");
    let gpu = Gpu::new_headless("seed shader tests").expect("a Metal device");
    let update = std::env::var_os("SIMLAB_UPDATE_REFERENCE").is_some();
    let metal = cfg!(target_os = "macos");
    let mut checked = HashSet::new();
    let mut failures = Vec::new();

    for experiment in &library.experiments {
        for algorithm in &experiment.algorithms {
            let Some(manifest) = &algorithm.manifest else { continue };
            if manifest.runtime != Runtime::Shader {
                continue;
            }
            let id = format!("{}/{}", experiment.id, algorithm.id);
            if let Err(failure) = check(&gpu, algorithm, &id, update, metal) {
                failures.push(failure);
            }
            checked.insert(id);
        }
    }
    assert!(!checked.is_empty(), "no shader algorithms found");
    // A renamed or removed algorithm must not leave its exception behind.
    for (id, _) in OFF_METAL {
        if !checked.contains(*id) {
            failures.push(format!("OFF_METAL lists {id}, which is not a shader algorithm"));
        }
    }
    assert!(
        failures.is_empty(),
        "{} of {} seed shaders failed:\n{}",
        failures.len(),
        checked.len(),
        failures.join("\n")
    );
}

/// Renders one shader algorithm and checks it: runnable, not blank, and
/// within its tolerance of its reference (or writes the reference).
fn check(gpu: &Gpu, algorithm: &Algorithm, id: &str, update: bool, metal: bool) -> Result<(), String> {
    if !algorithm.runnable() {
        return Err(format!("{id}: {:?}", algorithm.issues));
    }
    let image = render_shader(&gpu.device, &gpu.queue, algorithm, SIZE, TIME, &ParamValues::new())
        .map_err(|e| format!("{id}: {e}"))?;

    // Not blank: some spread of brightness across the frame.
    let lum: Vec<u32> = image
        .rgba
        .chunks(4)
        .map(|p| u32::from(p[0]) + u32::from(p[1]) + u32::from(p[2]))
        .collect();
    let (min, max) = (lum.iter().min().unwrap(), lum.iter().max().unwrap());
    if max - min <= 60 {
        return Err(format!("{id} renders an almost flat image"));
    }

    // `<experiment>--<algorithm>.png`
    let reference = repo()
        .join("app/render/tests/reference")
        .join(format!("{}.png", id.replacen('/', "--", 1)));
    if update || !reference.exists() {
        if metal {
            image.save_png(&reference).map_err(|e| format!("{id}: {e}"))?;
            eprintln!("wrote reference {}", reference.display());
        } else {
            eprintln!(
                "no Metal reference for {} yet; a run on a Mac writes it",
                reference.display()
            );
        }
        return Ok(());
    }

    let expected = Image::load_png(&reference).map_err(|e| format!("{id}: {e}"))?;
    let mean = image
        .mean_difference(&expected)
        .ok_or_else(|| format!("{id}: the render and {} differ in size", reference.display()))?;
    match tolerance(id, metal) {
        Some(allowed) if mean > allowed => {
            let actual = reference.with_extension("actual.png");
            image.save_png(&actual).map_err(|e| format!("{id}: {e}"))?;
            Err(format!(
                "{id} differs from its reference (mean {mean:.2}, allowed {allowed}); see {}",
                actual.display()
            ))
        }
        Some(allowed) => {
            if allowed > MEAN_TOLERANCE && mean <= MEAN_TOLERANCE {
                eprintln!(
                    "{id} now matches its reference within {MEAN_TOLERANCE} (mean {mean:.2}): drop it from OFF_METAL?"
                );
            }
            Ok(())
        }
        None => {
            eprintln!("{id}: mean {mean:.2} from its reference, not compared off a Mac (OFF_METAL)");
            Ok(())
        }
    }
}

/// The exceptions never reach a Mac, and only ever loosen the check.
#[test]
fn off_metal_exceptions_leave_the_mac_check_alone() {
    for (id, how) in OFF_METAL {
        assert_eq!(tolerance(id, true), Some(MEAN_TOLERANCE), "{id} on a Mac");
        if let OffMetal::Within(t) = how {
            assert!(*t > MEAN_TOLERANCE, "{id}: an exception narrower than the default");
        }
    }
    assert_eq!(tolerance("water-rendering/sum-of-sines", false), Some(MEAN_TOLERANCE));
    assert_eq!(tolerance("fluid-simulation/gpu-fluid", false), Some(3.0));
    assert_eq!(tolerance("pattern-formation/gray-scott", false), None);
}
