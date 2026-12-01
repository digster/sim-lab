//! Writes `thumbnail.png` for shader algorithms by rendering them off-screen.
//!
//! cargo run -p simlab-render --example thumbnails            # only missing ones
//! cargo run -p simlab-render --example thumbnails -- --force # all of them
//!
//! `SIMLAB_EXPERIMENTS` picks another library (default: the repository's).

use std::path::PathBuf;

use simlab::gpu::Gpu;
use simlab_core::params::ParamValues;
use simlab_core::{Library, Runtime};
use simlab_render::snapshot::render_shader;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let force = std::env::args().any(|a| a == "--force");
    let root = std::env::var_os("SIMLAB_EXPERIMENTS")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../experiments"));
    let library = Library::scan(&root)?;
    let gpu = Gpu::new_headless("thumbnails")?;

    for experiment in &library.experiments {
        for algorithm in &experiment.algorithms {
            let is_shader = algorithm
                .manifest
                .as_ref()
                .is_some_and(|m| m.runtime == Runtime::Shader);
            if !is_shader || (algorithm.thumbnail.is_some() && !force) {
                continue;
            }
            let image = render_shader(&gpu.device, &gpu.queue, algorithm, (640, 400), 3.0, &ParamValues::new())?;
            let path = algorithm.dir.join("thumbnail.png");
            image.save_png(&path)?;
            println!("wrote {}", path.display());
        }
    }
    Ok(())
}
