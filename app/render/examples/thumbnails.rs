//! Writes `thumbnail.png` for shader algorithms by rendering them off-screen.
//!
//! cargo run -p simlab-render --example thumbnails            # only missing ones
//! cargo run -p simlab-render --example thumbnails -- --force # all of them
//! cargo run -p simlab-render --example thumbnails -- --only fractals/mandelbrot --time 8 --force
//!
//! `--only <experiment>[/<algorithm>]` limits it to one experiment or
//! algorithm; `--size <width>x<height>` renders at another size (default
//! 640x400) and `--out <file.png>` writes there instead of the algorithm's
//! thumbnail (with one `--only` algorithm; how Image Effects' pictures were
//! made); `--time <seconds>` renders that moment (default 3), which for
//! a stateful shader (`[[shader.buffers]]`) means running it that long.
//! `SIMLAB_EXPERIMENTS` picks another library (default: the repository's).

use std::path::PathBuf;

use simlab::gpu::Gpu;
use simlab_core::params::ParamValues;
use simlab_core::{Library, Runtime};
use simlab_render::snapshot::render_shader;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().collect();
    let force = args.iter().any(|a| a == "--force");
    let value = |flag: &str| {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let only = value("--only");
    let size = match value("--size") {
        Some(s) => {
            let (w, h) = s.split_once('x').ok_or("--size takes WIDTHxHEIGHT")?;
            (w.parse::<u32>().map_err(|_| "--size width")?, h.parse::<u32>().map_err(|_| "--size height")?)
        }
        None => (640, 400),
    };
    let out = value("--out").map(PathBuf::from);
    let time: f32 = value("--time")
        .map_or(Ok(3.0), |t| t.parse())
        .map_err(|_| "--time takes seconds")?;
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
            let id = format!("{}/{}", experiment.id, algorithm.id);
            let selected = only.as_deref().is_none_or(|o| o == experiment.id || o == id);
            if !is_shader || !selected || (algorithm.thumbnail.is_some() && !force && out.is_none()) {
                continue;
            }
            let image = render_shader(
                &gpu.device,
                &gpu.queue,
                algorithm,
                size,
                time,
                &ParamValues::new(),
            )?;
            let path = out.clone().unwrap_or_else(|| algorithm.dir.join("thumbnail.png"));
            image.save_png(&path)?;
            println!("wrote {}", path.display());
        }
    }
    Ok(())
}
