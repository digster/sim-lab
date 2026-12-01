//! Every shader algorithm in `experiments/` is rendered off-screen and
//! compared with its reference image in `tests/reference/`.
//!
//! A missing reference is written (and the test passes, saying so). After an
//! intended visual change, refresh them all with
//! `SIMLAB_UPDATE_REFERENCE=1 cargo test -p simlab-render --test seed_shaders`.

use std::path::PathBuf;

use simlab::gpu::Gpu;
use simlab_core::params::ParamValues;
use simlab_core::{Library, Runtime};
use simlab_render::Image;
use simlab_render::snapshot::render_shader;

const SIZE: (u32, u32) = (320, 200);
const TIME: f32 = 2.0;
/// Mean per-channel difference allowed (GPU drivers differ slightly).
const MEAN_TOLERANCE: f64 = 1.5;

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

#[test]
fn seed_shaders_match_their_reference_images() {
    let library = Library::scan(&repo().join("experiments")).expect("experiments folder");
    let gpu = Gpu::new_headless("seed shader tests").expect("a Metal device");
    let update = std::env::var_os("SIMLAB_UPDATE_REFERENCE").is_some();
    let mut checked = 0;

    for experiment in &library.experiments {
        for algorithm in &experiment.algorithms {
            let Some(manifest) = &algorithm.manifest else { continue };
            if manifest.runtime != Runtime::Shader {
                continue;
            }
            assert!(
                algorithm.runnable(),
                "{}/{}: {:?}",
                experiment.id,
                algorithm.id,
                algorithm.issues
            );
            let image = render_shader(&gpu.device, &gpu.queue, algorithm, SIZE, TIME, &ParamValues::new())
                .unwrap_or_else(|e| panic!("{}/{}: {e}", experiment.id, algorithm.id));

            // Not blank: some spread of brightness across the frame.
            let lum: Vec<u32> = image
                .rgba
                .chunks(4)
                .map(|p| u32::from(p[0]) + u32::from(p[1]) + u32::from(p[2]))
                .collect();
            let (min, max) = (lum.iter().min().unwrap(), lum.iter().max().unwrap());
            assert!(
                max - min > 60,
                "{}/{} renders an almost flat image",
                experiment.id,
                algorithm.id
            );

            let reference = repo()
                .join("app/render/tests/reference")
                .join(format!("{}--{}.png", experiment.id, algorithm.id));
            if update || !reference.exists() {
                image.save_png(&reference).unwrap();
                eprintln!("wrote reference {}", reference.display());
            } else {
                let expected = Image::load_png(&reference).unwrap();
                let mean = image.mean_difference(&expected).expect("same size");
                if mean > MEAN_TOLERANCE {
                    let actual = reference.with_extension("actual.png");
                    image.save_png(&actual).unwrap();
                    panic!(
                        "{}/{} differs from its reference (mean {mean:.2}); see {}",
                        experiment.id,
                        algorithm.id,
                        actual.display()
                    );
                }
            }
            checked += 1;
        }
    }
    assert!(checked > 0, "no shader algorithms found");
}
