//! Sim Lab's core, independent of the desktop shell and the GPU.
//!
//! - [`manifest`]: the `experiment.toml` / `algorithm.toml` formats and
//!   their validation.
//! - [`library`]: scanning the experiments folder into experiments and
//!   algorithms, and the summaries the interface shows.
//! - [`source`]: reading source files for the code pane.
//!
//! Types the interface uses derive `ts_rs::TS`; `cargo test` writes their
//! TypeScript versions to `app/ui/src/core/bindings/`.

pub mod issue;
pub mod library;
pub mod manifest;
pub mod source;

pub use issue::{Issue, Severity};
pub use library::{Algorithm, Experiment, Library, LibraryError};
pub use manifest::{AlgorithmManifest, ExperimentManifest, Motion, Output, ParamSpec, Runtime};
