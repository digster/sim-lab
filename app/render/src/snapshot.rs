//! Render a library algorithm off-screen, without a window: for reference
//! tests, generated thumbnails and batch snapshots.

use simlab_core::params::{ParamValues, resolve};
use simlab_core::{Algorithm, Runtime};

use crate::COLOR_FORMAT;
use crate::frame::{FrameInputs, Pointer};
use crate::image::{Image, ImageError};
use crate::offscreen::OffscreenTarget;
use crate::shader::{CompileError, ShaderAlgorithm, SourceText};

#[derive(Debug, thiserror::Error)]
pub enum SnapshotError {
    #[error("{0} is not a runnable shader algorithm")]
    NotAShader(String),
    #[error("could not read {file}: {source}")]
    Read {
        file: String,
        #[source]
        source: std::io::Error,
    },
    #[error(transparent)]
    Compile(#[from] CompileError),
    #[error(transparent)]
    Image(#[from] ImageError),
}

/// Reads the shader files a shader algorithm lists.
pub fn shader_sources(algorithm: &Algorithm) -> Result<Vec<SourceText>, SnapshotError> {
    let manifest = algorithm
        .manifest
        .as_ref()
        .ok_or_else(|| SnapshotError::NotAShader(algorithm.id.clone()))?;
    manifest
        .files
        .iter()
        .filter(|f| simlab_core::manifest::shader_stage(f).is_some())
        .map(|f| {
            std::fs::read_to_string(algorithm.dir.join(f))
                .map(|text| SourceText { name: f.clone(), text })
                .map_err(|source| SnapshotError::Read {
                    file: f.clone(),
                    source,
                })
        })
        .collect()
}

/// Draws one frame of a shader `algorithm` at `time` seconds.
pub fn render_shader(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    algorithm: &Algorithm,
    size: (u32, u32),
    time: f32,
    values: &ParamValues,
) -> Result<Image, SnapshotError> {
    let manifest = algorithm
        .manifest
        .as_ref()
        .filter(|m| m.runtime == Runtime::Shader && algorithm.runnable())
        .ok_or_else(|| SnapshotError::NotAShader(algorithm.id.clone()))?;
    let sources = shader_sources(algorithm)?;
    let options = manifest.shader.clone().unwrap_or_default();
    let mut alg = ShaderAlgorithm::compile(device, COLOR_FORMAT, &sources, &manifest.params, &options)?;
    alg.set_params(queue, &resolve(&manifest.params, values));
    alg.update(
        queue,
        &FrameInputs {
            width: size.0,
            height: size.1,
            pixel_ratio: 1.0,
            time,
            delta: 1.0 / 60.0,
            frame: (time * 60.0) as u64,
            pointer: Pointer::default(),
            keys: Default::default(),
        },
    );
    let target = OffscreenTarget::new(device, size, COLOR_FORMAT);
    let mut encoder = device.create_command_encoder(&Default::default());
    alg.encode(device, &mut encoder, &target.view, size);
    queue.submit([encoder.finish()]);
    Ok(target.read(device, queue)?)
}
