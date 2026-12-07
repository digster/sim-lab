//! Sim Lab's core, independent of the desktop shell and the GPU.
//!
//! - [`manifest`]: the `experiment.toml` / `algorithm.toml` formats and
//!   their validation.
//! - [`library`]: scanning the experiments folder into experiments and
//!   algorithms, and the summaries the interface shows.
//! - [`folders`]: `folders.toml`, which groups experiments into folders on
//!   the gallery's first page, and editing it.
//! - [`params`]: parameter values, defaults and coercion.
//! - [`runner`]: building and running native programs, stopping them, and
//!   finding their toolchains.
//! - [`source`]: reading and saving source files for the code pane.
//! - [`scaffold`]: new experiments and algorithms from templates.
//! - [`recording`]: encoding the output pane to video with ffmpeg.
//! - [`playback`]: decoding a native program's video output with ffmpeg.
//! - [`typescript`]: stripping types from TypeScript web sketches.
//! - [`readme`]: the explainer READMEs, rendered for the interface.
//! - [`watch`]: noticing changes in the experiments folder.
//!
//! Types the interface uses derive `ts_rs::TS`; `cargo test` writes their
//! TypeScript versions to `app/ui/src/core/bindings/`.

pub mod folders;
pub mod issue;
pub mod library;
pub mod manifest;
pub mod params;
pub mod playback;
pub mod readme;
pub mod recording;
pub mod runner;
pub mod scaffold;
pub mod source;
pub mod typescript;
pub mod watch;

pub use folders::{Folder, Folders};
pub use issue::{Issue, Severity};
pub use library::{Algorithm, Experiment, Library, LibraryError};
pub use manifest::{
    AlgorithmManifest, BufferFilter, BufferFormat, BufferOptions, BufferWrap, CameraOptions, ExperimentManifest,
    Motion, Output, ParamSpec, PlaneOptions, Preset, Runtime, ShaderOptions, Steps, TextureOptions,
};
pub use params::{ParamValue, ParamValues};
