//! The two manifest formats: `experiment.toml` and `algorithm.toml`.
//!
//! Parsing is strict (`deny_unknown_fields`), so a typo such as `defualt`
//! is reported instead of silently ignored. Parsing only checks shape;
//! [`AlgorithmManifest::validate`] checks meaning (runtime/output pairs,
//! files that exist, parameter ranges) and returns every problem at once,
//! so one look at the gallery shows everything wrong with a manifest.

use std::collections::HashSet;
use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::issue::Issue;

/// `experiment.toml`: one experiment, which is a folder of algorithms.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct ExperimentManifest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Folder name of the algorithm whose thumbnail represents the
    /// experiment. Defaults to the first algorithm.
    #[serde(default)]
    #[ts(optional)]
    pub cover: Option<String>,
}

/// How an algorithm's code becomes output (`docs/PLAN.md` §4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Runtime {
    /// WGSL or GLSL compiled and run by the app on its GPU surface.
    Shader,
    /// Any program with a command line, run as its own process.
    Native,
    /// JavaScript drawn by the interface's web view.
    Web,
}

/// What the output pane shows (`docs/PLAN.md` §5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Output {
    Surface,
    Frames,
    Image,
    Video,
    Canvas,
}

impl Output {
    /// Whether the output moves while you watch.
    pub fn motion(self) -> Motion {
        match self {
            Output::Surface | Output::Frames | Output::Canvas => Motion::Live,
            Output::Video => Motion::Clip,
            Output::Image => Motion::Still,
        }
    }
}

/// The badge on an algorithm card.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Motion {
    Live,
    Clip,
    Still,
}

/// One tunable value, shown as a control in the parameters panel and passed
/// to the algorithm (as a shader uniform, or in `SIMLAB_PARAMS`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
#[ts(export)]
pub enum ParamSpec {
    Float {
        name: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        min: f64,
        max: f64,
        default: f64,
        #[serde(default)]
        #[ts(optional)]
        step: Option<f64>,
    },
    Int {
        name: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        // JSON carries these as plain numbers; keep TypeScript in step.
        #[ts(type = "number")]
        min: i64,
        #[ts(type = "number")]
        max: i64,
        #[ts(type = "number")]
        default: i64,
    },
    Bool {
        name: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        default: bool,
    },
    /// An sRGB colour written as `"#rrggbb"`.
    Color {
        name: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        default: String,
    },
    /// One of a list of named options, shown as a dropdown. Programs and
    /// sketches get the option's text; shaders get its index (an `int`).
    Choice {
        name: String,
        #[serde(default)]
        #[ts(optional)]
        label: Option<String>,
        options: Vec<String>,
        default: String,
    },
}

impl ParamSpec {
    pub fn name(&self) -> &str {
        match self {
            ParamSpec::Float { name, .. }
            | ParamSpec::Int { name, .. }
            | ParamSpec::Bool { name, .. }
            | ParamSpec::Color { name, .. }
            | ParamSpec::Choice { name, .. } => name,
        }
    }
}

/// `[[presets]]` in `algorithm.toml`: a named set of parameter values,
/// offered in a dropdown above the parameters. Parameters it does not name
/// keep their current values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct Preset {
    pub name: String,
    pub values: crate::params::ParamValues,
}

/// `[shader]` in `algorithm.toml`: settings for the shader runtime. Only
/// used when the shaders include a vertex stage, which switches the runtime
/// from a full-screen pass to drawing a grid mesh seen by an orbit camera.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct ShaderOptions {
    /// Vertices per side of the grid mesh.
    #[serde(default = "ShaderOptions::default_grid")]
    pub grid: u32,
    /// Side length of the grid, in world units, centred on the origin.
    #[serde(default = "ShaderOptions::default_size")]
    pub size: f32,
    #[serde(default)]
    pub camera: CameraOptions,
    /// Mesh mode, GLSL: a fragment shader (listed in `files`) drawn full
    /// screen behind the mesh, e.g. a sky. WGSL modules use an
    /// `fs_background` entry point instead.
    #[serde(default)]
    #[ts(optional)]
    pub background: Option<String>,
    /// Full-screen shaders: a flat view of a plane that dragging pans and
    /// the wheel zooms (around the pointer), instead of an orbit camera.
    #[serde(default)]
    #[ts(optional)]
    pub plane: Option<PlaneOptions>,
    /// `[[shader.buffers]]`: off-screen images the shader keeps between
    /// frames, each drawn by its own pass that can read the previous
    /// contents of every buffer (ShaderToy's Buffer A, B, ...).
    #[serde(default)]
    pub buffers: Vec<BufferOptions>,
    /// `[[shader.textures]]`: pictures (PNG files) every pass can sample,
    /// such as a photo to filter or a backdrop to refract.
    #[serde(default)]
    pub textures: Vec<TextureOptions>,
    /// How many times the buffer passes run per displayed frame: a number,
    /// or the name of an `int` parameter (a speed control).
    #[serde(default)]
    #[ts(optional)]
    pub steps: Option<Steps>,
    /// What else clears the buffers and starts over, besides opening,
    /// restarting, saving and (for pane-sized buffers) resizing:
    /// `"camera"` (the view moves), `"params"` (any parameter but the
    /// `steps` one) or a parameter's name (that parameter changes).
    #[serde(default)]
    pub reset_on: Vec<String>,
}

/// `[[shader.buffers]]`: one off-screen image and the pass that draws it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct BufferOptions {
    /// What every pass samples it as (`texture(state, uv)` in GLSL,
    /// `textureSample(state, state_sampler, uv)` in WGSL).
    pub name: String,
    /// GLSL: the `.frag` file (listed in `files`) that draws this buffer.
    #[serde(default)]
    #[ts(optional)]
    pub file: Option<String>,
    /// WGSL: the fragment entry point that draws it; default `fs_<name>`.
    #[serde(default)]
    #[ts(optional)]
    pub entry: Option<String>,
    #[serde(default)]
    pub format: BufferFormat,
    #[serde(default)]
    pub filter: BufferFilter,
    #[serde(default)]
    pub wrap: BufferWrap,
    /// Size as a fraction of the output pane (default 1: the pane's size).
    #[serde(default)]
    #[ts(optional)]
    pub scale: Option<f32>,
    /// A fixed size in texels instead (both or neither).
    #[serde(default)]
    #[ts(optional)]
    pub width: Option<u32>,
    #[serde(default)]
    #[ts(optional)]
    pub height: Option<u32>,
    /// Times the pass runs in a row each step, each run reading the last
    /// (an iterative solver's iterations). Default 1.
    #[serde(default = "BufferOptions::default_repeat")]
    pub repeat: u32,
}

impl BufferOptions {
    fn default_repeat() -> u32 {
        1
    }

    /// The WGSL entry point that draws this buffer.
    pub fn wgsl_entry(&self) -> String {
        self.entry.clone().unwrap_or_else(|| format!("fs_{}", self.name))
    }
}

/// `[[shader.textures]]`: a picture read from a PNG file, which every pass
/// samples by name like a buffer. It is not a source file: it is not listed
/// in `files` and gets no code tab, but changing it re-runs the algorithm.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct TextureOptions {
    /// What every pass samples it as (`texture(photo, uv)` in GLSL,
    /// `textureSample(photo, photo_sampler, uv)` in WGSL).
    pub name: String,
    /// A PNG in the algorithm's folder, or `../shared/<path>`.
    pub file: String,
    #[serde(default)]
    pub filter: BufferFilter,
    #[serde(default)]
    pub wrap: BufferWrap,
}

/// A buffer's texel format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum BufferFormat {
    /// Four 16-bit floats: enough for most simulations, and filterable.
    #[default]
    Rgba16float,
    /// Four 32-bit floats: for sums over many frames and stiff solvers.
    /// Read with `filter = "nearest"` (not every GPU filters it).
    Rgba32float,
    /// Four 8-bit values in 0..1.
    Rgba8,
}

/// How sampling between texels works.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum BufferFilter {
    #[default]
    Linear,
    Nearest,
}

/// What sampling outside 0..1 reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum BufferWrap {
    /// The edge texel.
    #[default]
    Clamp,
    /// The other side (a torus).
    Repeat,
}

/// `[shader] steps`: a count, or an `int` parameter's name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(untagged)]
#[ts(export)]
pub enum Steps {
    Count(u32),
    Param(String),
}

/// `[shader] reset_on` entries other than parameter names.
pub const RESET_ON_CAMERA: &str = "camera";
pub const RESET_ON_PARAMS: &str = "params";

/// The most steps (runs of every buffer pass) per displayed frame.
pub const MAX_STEPS: u32 = 64;
/// The most runs of one pass per step.
pub const MAX_REPEAT: u32 = 256;
/// The most buffers per algorithm.
pub const MAX_BUFFERS: usize = 8;
/// The most textures (pictures) per algorithm.
pub const MAX_TEXTURES: usize = 8;
/// The largest fixed buffer side.
pub const MAX_BUFFER_SIDE: u32 = 8192;

/// `[shader] plane`: the starting view of a flat, pannable plane. Shaders
/// map a pixel to a point on it with `planePoint` / `plane_point`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields, default)]
#[ts(export)]
pub struct PlaneOptions {
    /// The plane point at the centre of the pane.
    pub center: [f32; 2],
    /// How many plane units the pane's height spans (smaller is closer).
    pub height: f32,
}

impl Default for PlaneOptions {
    fn default() -> Self {
        Self {
            center: [0.0, 0.0],
            height: 2.0,
        }
    }
}

impl ShaderOptions {
    fn default_grid() -> u32 {
        256
    }
    fn default_size() -> f32 {
        20.0
    }
}

impl Default for ShaderOptions {
    fn default() -> Self {
        Self {
            grid: Self::default_grid(),
            size: Self::default_size(),
            camera: CameraOptions::default(),
            background: None,
            plane: None,
            buffers: Vec::new(),
            textures: Vec::new(),
            steps: None,
            reset_on: Vec::new(),
        }
    }
}

/// The orbit camera's starting pose. Dragging in the output pane orbits,
/// the wheel zooms.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields, default)]
#[ts(export)]
pub struct CameraOptions {
    pub distance: f32,
    /// Degrees around the vertical axis.
    pub yaw: f32,
    /// Degrees above the horizon.
    pub pitch: f32,
    pub target: [f32; 3],
    /// Vertical field of view in degrees.
    pub fov: f32,
}

impl Default for CameraOptions {
    fn default() -> Self {
        Self {
            distance: 18.0,
            yaw: 35.0,
            pitch: 25.0,
            target: [0.0, 0.0, 0.0],
            fov: 50.0,
        }
    }
}

/// `algorithm.toml`: one algorithm, which is a folder of source files.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct AlgorithmManifest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// Free-form, shown as a chip: `glsl`, `wgsl`, `rust`, `python`, ...
    pub language: String,
    pub runtime: Runtime,
    pub output: Output,
    /// Source files shown as tabs in the code pane, relative to the folder.
    pub files: Vec<String>,
    /// Native programs: command that builds the program (run in its folder).
    #[serde(default)]
    #[ts(optional)]
    pub build: Option<String>,
    /// Native programs: command that runs the program (run in its folder).
    #[serde(default)]
    #[ts(optional)]
    pub run: Option<String>,
    #[serde(default)]
    pub params: Vec<ParamSpec>,
    #[serde(default)]
    pub presets: Vec<Preset>,
    /// Shader runtime settings (grid mesh, camera).
    #[serde(default)]
    #[ts(optional)]
    pub shader: Option<ShaderOptions>,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Sort key within the experiment; lower comes first, then by title.
    #[serde(default)]
    #[ts(optional)]
    pub order: Option<i32>,
    /// Thumbnail image, relative to the folder. Defaults to the first of
    /// `thumbnail.png`, `thumbnail.jpg`, `thumbnail.webp` that exists.
    #[serde(default)]
    #[ts(optional)]
    pub thumbnail: Option<String>,
}

/// The module a `web` algorithm starts from: the first JavaScript (`.js`,
/// `.mjs`) or TypeScript (`.ts`, `.mts`, not `.d.ts`) file in its own folder
/// (shared files are imported, never the entry). Other listed files can be
/// imported from it.
pub fn web_entry(files: &[String]) -> Option<&str> {
    files.iter().map(String::as_str).find(|f| {
        shared_path(f).is_none()
            && (matches!(Path::new(f).extension().and_then(|e| e.to_str()), Some("js" | "mjs"))
                || crate::typescript::is_typescript(f))
    })
}

/// The folder in an experiment whose files its algorithms share. An
/// algorithm lists such a file as `../shared/<path>`.
pub const SHARED_FOLDER: &str = "shared";
const SHARED_PREFIX: &str = "../shared/";

/// For a listed file in the experiment's shared folder (`../shared/grid.ts`),
/// its path inside that folder (`grid.ts`); `None` for anything else,
/// including paths that would climb out of it (`../shared/../x`).
pub fn shared_path(file: &str) -> Option<&str> {
    file.strip_prefix(SHARED_PREFIX).filter(|rest| is_inside(rest))
}

/// Whether `files` may list `file`: a relative path inside the algorithm's
/// folder, or one inside the experiment's shared folder (`../shared/...`).
pub fn is_listable(file: &str) -> bool {
    is_inside(file) || shared_path(file).is_some()
}

/// Shader files the `shader` runtime understands, by extension.
pub fn shader_stage(file: &str) -> Option<ShaderStage> {
    match Path::new(file).extension().and_then(|e| e.to_str()) {
        Some("frag") => Some(ShaderStage::GlslFragment),
        Some("vert") => Some(ShaderStage::GlslVertex),
        Some("glsl") => Some(ShaderStage::GlslLibrary),
        Some("wgsl") => Some(ShaderStage::Wgsl),
        _ => None,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShaderStage {
    GlslVertex,
    GlslFragment,
    /// Functions and constants put in front of every GLSL stage, in the
    /// order listed (often a shared file, `../shared/scene.glsl`).
    GlslLibrary,
    /// WGSL: every listed `.wgsl` file is joined, in order, into one module
    /// holding `fs_main` and, optionally, `vs_main` and the other entry
    /// points.
    Wgsl,
}

#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct ParseError {
    pub message: String,
}

fn parse<T: for<'de> Deserialize<'de>>(text: &str) -> Result<T, ParseError> {
    toml::from_str(text).map_err(|e| ParseError {
        // toml's message already names the line and column.
        message: e.to_string().trim().to_owned(),
    })
}

impl ExperimentManifest {
    pub fn parse(text: &str) -> Result<Self, ParseError> {
        parse(text)
    }

    /// Checks the manifest against the algorithms found in its folder.
    pub fn validate(&self, algorithm_ids: &[&str]) -> Vec<Issue> {
        let mut issues = Vec::new();
        if self.title.trim().is_empty() {
            issues.push(Issue::error("title", "must not be empty"));
        }
        if let Some(cover) = &self.cover
            && !algorithm_ids.contains(&cover.as_str())
        {
            issues.push(Issue::warning(
                "cover",
                format!("no algorithm folder named \"{cover}\"; using the first algorithm"),
            ));
        }
        issues
    }
}

impl AlgorithmManifest {
    pub fn parse(text: &str) -> Result<Self, ParseError> {
        parse(text)
    }

    /// Checks everything parsing cannot: combinations, files and ranges.
    /// `dir` is the algorithm's folder, used to check that files exist.
    pub fn validate(&self, dir: &Path) -> Vec<Issue> {
        let mut issues = Vec::new();
        if self.title.trim().is_empty() {
            issues.push(Issue::error("title", "must not be empty"));
        }
        self.validate_runtime(&mut issues);
        self.validate_files(dir, &mut issues);
        self.validate_params(&mut issues);
        self.validate_presets(&mut issues);
        self.validate_shader_options(&mut issues);
        issues
    }

    /// Every file whose change re-runs the algorithm: the listed source
    /// files, then the pictures its shader samples (`[[shader.textures]]`).
    pub fn watched_files(&self) -> impl Iterator<Item = &String> {
        let textures = self.shader.iter().flat_map(|s| s.textures.iter().map(|t| &t.file));
        self.files.iter().chain(textures)
    }

    fn validate_shader_options(&self, issues: &mut Vec<Issue>) {
        let Some(options) = &self.shader else { return };
        if self.runtime != Runtime::Shader {
            issues.push(Issue::warning("shader", "only the shader runtime uses [shader]"));
        }
        if !(2..=2048).contains(&options.grid) {
            issues.push(Issue::error("shader.grid", "must be between 2 and 2048"));
        }
        if options.size.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater) {
            issues.push(Issue::error("shader.size", "must be positive"));
        }
        let camera = &options.camera;
        if camera.distance.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater) {
            issues.push(Issue::error("shader.camera.distance", "must be positive"));
        }
        if !(-89.0..=89.0).contains(&camera.pitch) {
            issues.push(Issue::error(
                "shader.camera.pitch",
                "must be between -89 and 89 degrees",
            ));
        }
        if !(1.0..=170.0).contains(&camera.fov) {
            issues.push(Issue::error("shader.camera.fov", "must be between 1 and 170 degrees"));
        }
        if let Some(plane) = &options.plane {
            if !(plane.height.is_finite() && plane.height > 0.0) {
                issues.push(Issue::error("shader.plane.height", "must be positive"));
            }
            if !plane.center.iter().all(|c| c.is_finite()) {
                issues.push(Issue::error("shader.plane.center", "must be two finite numbers"));
            }
            if options.background.is_some() {
                issues.push(Issue::warning(
                    "shader.plane",
                    "a plane view is for full-screen shaders; mesh mode orbits its camera",
                ));
            }
        }
        self.validate_buffers(options, issues);
        self.validate_textures(options, issues);
        if let Some(background) = &options.background {
            if !self.files.contains(background) {
                issues.push(Issue::error(
                    "shader.background",
                    format!("\"{background}\" must also be listed in files"),
                ));
            } else if shader_stage(background) != Some(ShaderStage::GlslFragment) {
                issues.push(Issue::error(
                    "shader.background",
                    "must be a .frag file (WGSL uses an fs_background entry point)",
                ));
            }
        }
    }

    fn validate_runtime(&self, issues: &mut Vec<Issue>) {
        let allowed: &[Output] = match self.runtime {
            Runtime::Shader => &[Output::Surface],
            Runtime::Native => &[Output::Surface, Output::Frames, Output::Image, Output::Video],
            Runtime::Web => &[Output::Canvas],
        };
        if !allowed.contains(&self.output) {
            let names: Vec<_> = allowed.iter().map(|o| format!("{o:?}").to_lowercase()).collect();
            issues.push(Issue::error(
                "output",
                format!(
                    "a {} algorithm can output {}",
                    format!("{:?}", self.runtime).to_lowercase(),
                    names.join(" or ")
                ),
            ));
        }
        match self.runtime {
            Runtime::Native if self.run.as_deref().is_none_or(|r| r.trim().is_empty()) => {
                issues.push(Issue::error("run", "a native algorithm needs a run command"));
            }
            Runtime::Web if web_entry(&self.files).is_none() => {
                issues.push(Issue::error(
                    "files",
                    "a web algorithm needs a JavaScript or TypeScript module (.js, .mjs, .ts) to start from",
                ));
            }
            Runtime::Shader => {
                let stages: Vec<_> = self.files.iter().filter_map(|f| shader_stage(f)).collect();
                let has_fragment = stages
                    .iter()
                    .any(|s| matches!(s, ShaderStage::GlslFragment | ShaderStage::Wgsl));
                if !has_fragment {
                    issues.push(Issue::error(
                        "files",
                        "a shader algorithm needs a fragment shader (.frag or .wgsl)",
                    ));
                }
                let glsl = stages.iter().any(|s| *s != ShaderStage::Wgsl);
                let wgsl = stages.contains(&ShaderStage::Wgsl);
                if glsl && wgsl {
                    issues.push(Issue::error("files", "mix of GLSL and WGSL shaders; use one language"));
                }
            }
            _ => {}
        }
    }

    fn validate_files(&self, dir: &Path, issues: &mut Vec<Issue>) {
        if self.files.is_empty() {
            issues.push(Issue::error("files", "list at least one source file"));
        }
        let mut listed: Vec<(&str, &String, bool)> = self.files.iter().map(|f| ("files", f, is_listable(f))).collect();
        if let Some(thumbnail) = &self.thumbnail {
            listed.push(("thumbnail", thumbnail, is_inside(thumbnail)));
        }
        if let Some(options) = &self.shader {
            listed.extend(
                options
                    .textures
                    .iter()
                    .map(|t| ("shader.textures", &t.file, is_listable(&t.file))),
            );
        }
        for (field, file, allowed) in listed {
            if !allowed {
                let shared = if field != "thumbnail" {
                    ", or in the experiment's shared folder (\"../shared/...\")"
                } else {
                    ""
                };
                issues.push(Issue::error(
                    field,
                    format!("\"{file}\" must be a relative path inside the folder{shared}"),
                ));
            } else if !dir.join(file).is_file() {
                issues.push(Issue::error(field, format!("\"{file}\" does not exist")));
            }
        }
    }

    fn validate_params(&self, issues: &mut Vec<Issue>) {
        let mut seen = HashSet::new();
        for (i, param) in self.params.iter().enumerate() {
            let field = format!("params[{i}]");
            let name = param.name();
            if !is_identifier(name) {
                issues.push(Issue::error(
                    &field,
                    format!("name \"{name}\" must be letters, digits and _ (not starting with a digit)"),
                ));
            }
            if !seen.insert(name.to_owned()) {
                issues.push(Issue::error(&field, format!("duplicate name \"{name}\"")));
            }
            match param {
                ParamSpec::Float {
                    min,
                    max,
                    default,
                    step,
                    ..
                } => {
                    // partial_cmp so NaN bounds count as wrong, too.
                    if min.partial_cmp(max) != Some(std::cmp::Ordering::Less) {
                        issues.push(Issue::error(&field, format!("min ({min}) must be below max ({max})")));
                    } else if !(min..=max).contains(&default) {
                        issues.push(Issue::error(
                            &field,
                            format!("default {default} is outside {min}..{max}"),
                        ));
                    }
                    if step.is_some_and(|s| s <= 0.0) {
                        issues.push(Issue::error(&field, "step must be positive"));
                    }
                }
                ParamSpec::Int { min, max, default, .. } => {
                    if min >= max {
                        issues.push(Issue::error(&field, format!("min ({min}) must be below max ({max})")));
                    } else if !(min..=max).contains(&default) {
                        issues.push(Issue::error(
                            &field,
                            format!("default {default} is outside {min}..{max}"),
                        ));
                    }
                }
                ParamSpec::Color { default, .. } => {
                    if parse_hex_color(default).is_none() {
                        issues.push(Issue::error(
                            &field,
                            format!("default \"{default}\" must look like \"#3fa7d6\""),
                        ));
                    }
                }
                ParamSpec::Choice { options, default, .. } => {
                    let mut seen = HashSet::new();
                    if options.is_empty() {
                        issues.push(Issue::error(&field, "list at least one option"));
                    }
                    for option in options {
                        if option.trim().is_empty() {
                            issues.push(Issue::error(&field, "options must not be empty"));
                        } else if !seen.insert(option.as_str()) {
                            issues.push(Issue::error(&field, format!("duplicate option \"{option}\"")));
                        }
                    }
                    if !options.is_empty() && !options.contains(default) {
                        issues.push(Issue::error(
                            &field,
                            format!("default \"{default}\" is not one of the options"),
                        ));
                    }
                }
                ParamSpec::Bool { .. } => {}
            }
        }
    }

    /// `[[shader.buffers]]`, `steps` and `reset_on`: names, files or entry
    /// points by language, sizes, formats.
    fn validate_buffers(&self, options: &ShaderOptions, issues: &mut Vec<Issue>) {
        if options.buffers.is_empty() {
            if options.steps.is_some() || !options.reset_on.is_empty() {
                issues.push(Issue::warning(
                    "shader",
                    "steps and reset_on only matter with [[shader.buffers]]",
                ));
            }
            return;
        }
        if options.buffers.len() > MAX_BUFFERS {
            issues.push(Issue::error("shader.buffers", format!("at most {MAX_BUFFERS} buffers")));
        }
        let wgsl = self.files.iter().any(|f| shader_stage(f) == Some(ShaderStage::Wgsl));
        let mut names = HashSet::new();
        let mut files = HashSet::new();
        for (i, buffer) in options.buffers.iter().enumerate() {
            let field = format!("shader.buffers[{i}]");
            let name = &buffer.name;
            if !is_identifier(name) {
                issues.push(Issue::error(
                    &field,
                    format!("name \"{name}\" must be letters, digits and _ (not starting with a digit)"),
                ));
            } else if !names.insert(name.as_str()) {
                issues.push(Issue::error(&field, format!("duplicate buffer \"{name}\"")));
            } else if self.params.iter().any(|p| p.name() == name) {
                issues.push(Issue::error(&field, format!("\"{name}\" is also a parameter's name")));
            }
            match (wgsl, &buffer.file, &buffer.entry) {
                (false, None, _) => issues.push(Issue::error(&field, "a GLSL buffer needs file = \"<name>.frag\"")),
                (false, Some(_), Some(_)) => {
                    issues.push(Issue::error(&field, "entry is for WGSL; GLSL buffers name a file"))
                }
                (false, Some(file), None) => {
                    if !self.files.contains(file) {
                        issues.push(Issue::error(&field, format!("\"{file}\" must also be listed in files")));
                    } else if shader_stage(file) != Some(ShaderStage::GlslFragment) {
                        issues.push(Issue::error(&field, "file must be a .frag file"));
                    } else if options.background.as_ref() == Some(file) || !files.insert(file.as_str()) {
                        issues.push(Issue::error(&field, format!("\"{file}\" already draws something else")));
                    }
                }
                (true, Some(_), _) => issues.push(Issue::error(
                    &field,
                    "WGSL buffers are entry points (entry = \"fs_<name>\"), not files",
                )),
                (true, None, Some(entry)) if !is_identifier(entry) => {
                    issues.push(Issue::error(&field, format!("entry \"{entry}\" is not a WGSL name")))
                }
                (true, None, _) => {}
            }
            if buffer.format == BufferFormat::Rgba32float && buffer.filter == BufferFilter::Linear {
                issues.push(Issue::error(
                    &field,
                    "rgba32float buffers need filter = \"nearest\" (not every GPU filters 32-bit floats)",
                ));
            }
            match (buffer.scale, buffer.width, buffer.height) {
                (Some(_), Some(_), _) | (Some(_), _, Some(_)) => {
                    issues.push(Issue::error(&field, "give a scale or a width and height, not both"))
                }
                (Some(scale), None, None) if !(scale > 0.0 && scale <= 4.0) => {
                    issues.push(Issue::error(&field, "scale must be above 0 and at most 4"))
                }
                (None, Some(w), Some(h))
                    if !(1..=MAX_BUFFER_SIDE).contains(&w) || !(1..=MAX_BUFFER_SIDE).contains(&h) =>
                {
                    issues.push(Issue::error(
                        &field,
                        format!("width and height must be between 1 and {MAX_BUFFER_SIDE}"),
                    ))
                }
                (None, Some(_), None) | (None, None, Some(_)) => {
                    issues.push(Issue::error(&field, "give both width and height"))
                }
                _ => {}
            }
            if !(1..=MAX_REPEAT).contains(&buffer.repeat) {
                issues.push(Issue::error(
                    &field,
                    format!("repeat must be between 1 and {MAX_REPEAT}"),
                ));
            }
        }
        if !wgsl {
            let image = self.files.iter().any(|f| {
                shader_stage(f) == Some(ShaderStage::GlslFragment)
                    && !options.buffers.iter().any(|b| b.file.as_ref() == Some(f))
                    && options.background.as_ref() != Some(f)
            });
            if !image {
                issues.push(Issue::error(
                    "files",
                    "the image pass needs a .frag of its own, besides the buffers' files",
                ));
            }
        }
        for name in &options.reset_on {
            if name != RESET_ON_CAMERA && name != RESET_ON_PARAMS && !self.params.iter().any(|p| p.name() == name) {
                issues.push(Issue::error(
                    "shader.reset_on",
                    format!("\"{name}\" is not \"camera\", \"params\" or a parameter's name"),
                ));
            }
        }
        match &options.steps {
            Some(Steps::Count(n)) if !(1..=MAX_STEPS).contains(n) => issues.push(Issue::error(
                "shader.steps",
                format!("must be between 1 and {MAX_STEPS}"),
            )),
            Some(Steps::Param(name)) => match self.params.iter().find(|p| p.name() == name) {
                Some(ParamSpec::Int { min, max, .. }) if *min >= 0 && *max <= i64::from(MAX_STEPS) => {}
                Some(ParamSpec::Int { .. }) => issues.push(Issue::error(
                    "shader.steps",
                    format!("parameter \"{name}\" must stay within 0..{MAX_STEPS}"),
                )),
                Some(_) => issues.push(Issue::error(
                    "shader.steps",
                    format!("parameter \"{name}\" must be an int"),
                )),
                None => issues.push(Issue::error("shader.steps", format!("no parameter named \"{name}\""))),
            },
            _ => {}
        }
    }

    /// `[[shader.textures]]`: names that clash with nothing else, PNG files
    /// (existence is checked with the listed files), and a limit.
    fn validate_textures(&self, options: &ShaderOptions, issues: &mut Vec<Issue>) {
        if options.textures.len() > MAX_TEXTURES {
            issues.push(Issue::error(
                "shader.textures",
                format!("at most {MAX_TEXTURES} textures"),
            ));
        }
        let mut names: HashSet<&str> = HashSet::new();
        for (i, texture) in options.textures.iter().enumerate() {
            let field = format!("shader.textures[{i}]");
            let name = texture.name.as_str();
            if !is_identifier(name) {
                issues.push(Issue::error(
                    &field,
                    format!("name \"{name}\" must be letters, digits and _ (not starting with a digit)"),
                ));
            } else if !names.insert(name) {
                issues.push(Issue::error(&field, format!("duplicate texture \"{name}\"")));
            } else if options.buffers.iter().any(|b| b.name == name) {
                issues.push(Issue::error(&field, format!("\"{name}\" is also a buffer's name")));
            } else if self.params.iter().any(|p| p.name() == name) {
                issues.push(Issue::error(&field, format!("\"{name}\" is also a parameter's name")));
            }
            let png = Path::new(&texture.file)
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("png"));
            if !png {
                issues.push(Issue::error(&field, "file must be a PNG image (.png)"));
            }
        }
    }

    /// Every preset names known parameters with values that fit them as
    /// they are (in range, the right kind, a listed option).
    fn validate_presets(&self, issues: &mut Vec<Issue>) {
        let mut names = HashSet::new();
        for (i, preset) in self.presets.iter().enumerate() {
            let field = format!("presets[{i}]");
            if preset.name.trim().is_empty() {
                issues.push(Issue::error(&field, "name must not be empty"));
            } else if !names.insert(preset.name.as_str()) {
                issues.push(Issue::error(&field, format!("duplicate preset \"{}\"", preset.name)));
            }
            if preset.values.is_empty() {
                issues.push(Issue::warning(&field, "sets no values"));
            }
            for (name, value) in &preset.values {
                match self.params.iter().find(|p| p.name() == name) {
                    None => issues.push(Issue::error(&field, format!("no parameter named \"{name}\""))),
                    Some(spec) if spec.coerce(Some(value)) != *value => issues.push(Issue::error(
                        &field,
                        format!("{name} = {} does not fit the parameter", value_text(value)),
                    )),
                    Some(_) => {}
                }
            }
        }
    }
}

fn value_text(value: &crate::params::ParamValue) -> String {
    match value {
        crate::params::ParamValue::Bool(b) => b.to_string(),
        crate::params::ParamValue::Number(n) => n.to_string(),
        crate::params::ParamValue::Text(t) => format!("\"{t}\""),
    }
}

/// `"#rrggbb"` to linear-free sRGB components in 0..1.
pub fn parse_hex_color(text: &str) -> Option<[f32; 3]> {
    let hex = text.strip_prefix('#')?;
    if hex.len() != 6 || !hex.is_ascii() {
        return None;
    }
    let channel = |i: usize| {
        u8::from_str_radix(&hex[i..i + 2], 16)
            .ok()
            .map(|v| f32::from(v) / 255.0)
    };
    Some([channel(0)?, channel(2)?, channel(4)?])
}

/// A name usable as a shader identifier and a JSON key.
pub fn is_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// True for a relative path that cannot climb out of its folder.
/// A relative path that stays inside the folder (no `..`, no root).
pub fn is_inside(file: &str) -> bool {
    let path = Path::new(file);
    !file.is_empty()
        && path
            .components()
            .all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::issue::Severity;

    const GERSTNER: &str = r#"
title = "Gerstner Waves"
language = "glsl"
runtime = "shader"
files = ["water.vert", "water.frag"]
output = "surface"

[[params]]
name = "steepness"
type = "float"
min = 0.0
max = 1.0
default = 0.5
"#;

    fn dir_with(files: &[&str]) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        for f in files {
            std::fs::write(dir.path().join(f), "").unwrap();
        }
        dir
    }

    fn errors(issues: &[Issue]) -> Vec<String> {
        issues
            .iter()
            .filter(|i| i.severity == Severity::Error)
            .map(|i| format!("{}: {}", i.field, i.message))
            .collect()
    }

    #[test]
    fn parses_the_plan_example() {
        let m = AlgorithmManifest::parse(GERSTNER).unwrap();
        assert_eq!(m.runtime, Runtime::Shader);
        assert_eq!(m.output.motion(), Motion::Live);
        assert_eq!(m.params.len(), 1);
        assert_eq!(m.params[0].name(), "steepness");
        let dir = dir_with(&["water.vert", "water.frag"]);
        assert!(errors(&m.validate(dir.path())).is_empty());
    }

    #[test]
    fn unknown_fields_are_rejected_with_a_location() {
        let err = AlgorithmManifest::parse(&GERSTNER.replace("output", "outptu")).unwrap_err();
        assert!(err.message.contains("outptu"), "{}", err.message);
        assert!(err.message.contains("line"), "{}", err.message);
    }

    #[test]
    fn wrong_runtime_output_pair_is_an_error() {
        let m = AlgorithmManifest::parse(&GERSTNER.replace(r#"output = "surface""#, r#"output = "image""#)).unwrap();
        let dir = dir_with(&["water.vert", "water.frag"]);
        let errs = errors(&m.validate(dir.path()));
        assert_eq!(errs, vec!["output: a shader algorithm can output surface"]);
    }

    #[test]
    fn missing_and_escaping_files_are_errors() {
        let text = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["water.frag", "../secret.frag"]"#);
        let m = AlgorithmManifest::parse(&text).unwrap();
        let dir = dir_with(&[]);
        let errs = errors(&m.validate(dir.path()));
        assert!(
            errs.contains(&r#"files: "water.frag" does not exist"#.to_owned()),
            "{errs:?}"
        );
        assert!(
            errs.iter()
                .any(|e| e.contains("../secret.frag") && e.contains("inside the folder")),
            "{errs:?}"
        );
    }

    #[test]
    fn web_needs_a_javascript_module() {
        let text = "title = \"W\"\nlanguage = \"javascript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = [\"notes.md\"]\n";
        let m = AlgorithmManifest::parse(text).unwrap();
        let errs = errors(&m.validate(dir_with(&["notes.md"]).path()));
        assert_eq!(
            errs,
            vec!["files: a web algorithm needs a JavaScript or TypeScript module (.js, .mjs, .ts) to start from"]
        );
        assert_eq!(
            web_entry(&["notes.md".into(), "src/main.js".into(), "b.mjs".into()]),
            Some("src/main.js")
        );
        assert_eq!(web_entry(&["lab.d.ts".into(), "main.ts".into()]), Some("main.ts"));
    }

    #[test]
    fn native_needs_a_run_command() {
        let m = AlgorithmManifest::parse(
            r#"
title = "Water"
language = "rust"
runtime = "native"
output = "surface"
files = ["main.rs"]
"#,
        )
        .unwrap();
        let dir = dir_with(&["main.rs"]);
        assert_eq!(
            errors(&m.validate(dir.path())),
            vec!["run: a native algorithm needs a run command"]
        );
    }

    #[test]
    fn shader_needs_a_fragment_stage_and_one_language() {
        let only_vertex = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["water.vert"]"#);
        let m = AlgorithmManifest::parse(&only_vertex).unwrap();
        let errs = errors(&m.validate(dir_with(&["water.vert"]).path()));
        assert!(errs[0].contains("needs a fragment shader"), "{errs:?}");

        let mixed = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["water.frag", "extra.wgsl"]"#);
        let m = AlgorithmManifest::parse(&mixed).unwrap();
        let errs = errors(&m.validate(dir_with(&["water.frag", "extra.wgsl"]).path()));
        assert!(errs.iter().any(|e| e.contains("mix of GLSL and WGSL")), "{errs:?}");

        // A .glsl library is GLSL too; several .wgsl files make one module.
        let library = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["noise.glsl", "water.frag"]"#);
        let m = AlgorithmManifest::parse(&library).unwrap();
        assert!(errors(&m.validate(dir_with(&["noise.glsl", "water.frag"]).path())).is_empty());
        let library = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["noise.glsl", "x.wgsl"]"#);
        let m = AlgorithmManifest::parse(&library).unwrap();
        let errs = errors(&m.validate(dir_with(&["noise.glsl", "x.wgsl"]).path()));
        assert!(errs.iter().any(|e| e.contains("mix of GLSL and WGSL")), "{errs:?}");
        let modules = GERSTNER.replace(r#"["water.vert", "water.frag"]"#, r#"["lib.wgsl", "main.wgsl"]"#);
        let m = AlgorithmManifest::parse(&modules).unwrap();
        assert!(errors(&m.validate(dir_with(&["lib.wgsl", "main.wgsl"]).path())).is_empty());
    }

    #[test]
    fn shared_files_are_listed_from_the_experiments_shared_folder() {
        assert_eq!(shared_path("../shared/grid.ts"), Some("grid.ts"));
        assert_eq!(shared_path("../shared/lib/scene.glsl"), Some("lib/scene.glsl"));
        assert_eq!(shared_path("../shared/../secrets"), None);
        assert_eq!(shared_path("../other/grid.ts"), None);
        assert_eq!(shared_path("grid.ts"), None);
        assert!(is_listable("../shared/grid.ts") && is_listable("src/main.rs"));
        assert!(!is_listable("../other/x.ts") && !is_listable("/etc/passwd") && !is_listable("../shared/"));

        let experiment = tempfile::tempdir().unwrap();
        let alg = experiment.path().join("dijkstra");
        std::fs::create_dir_all(experiment.path().join("shared")).unwrap();
        std::fs::create_dir_all(&alg).unwrap();
        std::fs::write(experiment.path().join("shared/grid.ts"), "").unwrap();
        std::fs::write(alg.join("main.ts"), "").unwrap();
        let manifest = |files: &str| {
            AlgorithmManifest::parse(&format!(
                "title = \"D\"\nlanguage = \"typescript\"\nruntime = \"web\"\noutput = \"canvas\"\nfiles = {files}\n"
            ))
            .unwrap()
        };
        let m = manifest(r#"["../shared/grid.ts", "main.ts"]"#);
        assert!(errors(&m.validate(&alg)).is_empty());
        // The entry is the algorithm's own module, even when a shared one comes first.
        assert_eq!(web_entry(&m.files), Some("main.ts"));
        let errs = errors(&manifest(r#"["../shared/missing.ts", "main.ts"]"#).validate(&alg));
        assert_eq!(errs, vec![r#"files: "../shared/missing.ts" does not exist"#]);
        let errs = errors(&manifest(r#"["../elsewhere/x.ts", "main.ts"]"#).validate(&alg));
        assert!(errs[0].contains("shared folder"), "{errs:?}");
        // Only shared files: no entry of its own.
        let errs = errors(&manifest(r#"["../shared/grid.ts"]"#).validate(&alg));
        assert!(errs[0].contains("needs a JavaScript or TypeScript module"), "{errs:?}");
    }

    #[test]
    fn choices_and_presets_are_checked() {
        let text = r##"
title = "Patterns"
language = "glsl"
runtime = "shader"
output = "surface"
files = ["a.frag"]

[[params]]
name = "feed"
type = "float"
min = 0.0
max = 0.1
default = 0.055

[[params]]
name = "show"
type = "choice"
options = ["Chemical", "Gradient"]
default = "Chemical"

[[presets]]
name = "Coral"
values = { feed = 0.0545, show = "Gradient" }

[[presets]]
name = "Mitosis"
values = { feed = 0.0367 }
"##;
        let m = AlgorithmManifest::parse(text).unwrap();
        assert!(errors(&m.validate(dir_with(&["a.frag"]).path())).is_empty());
        assert_eq!(
            m.presets[0].values["show"],
            crate::params::ParamValue::Text("Gradient".into())
        );

        let bad = text
            .replace(r#"default = "Chemical""#, r#"default = "Plasma""#)
            .replace(r#"show = "Gradient""#, r#"show = "Nope", kill = 1"#)
            .replace("feed = 0.0367", "feed = 0.5")
            .replace(r#"name = "Mitosis""#, r#"name = "Coral""#);
        let m = AlgorithmManifest::parse(&bad).unwrap();
        let errs = errors(&m.validate(dir_with(&["a.frag"]).path()));
        assert!(
            errs.iter().any(|e| e.contains("\"Plasma\" is not one of the options")),
            "{errs:?}"
        );
        assert!(
            errs.iter().any(|e| e.contains("show = \"Nope\" does not fit")),
            "{errs:?}"
        );
        assert!(
            errs.iter().any(|e| e.contains("no parameter named \"kill\"")),
            "{errs:?}"
        );
        assert!(errs.iter().any(|e| e.contains("feed = 0.5 does not fit")), "{errs:?}");
        assert!(
            errs.iter().any(|e| e.contains("duplicate preset \"Coral\"")),
            "{errs:?}"
        );

        let empty = text.replace(
            r#"options = ["Chemical", "Gradient"]"#,
            r#"options = ["Chemical", "Chemical", " "]"#,
        );
        let errs = errors(
            &AlgorithmManifest::parse(&empty)
                .unwrap()
                .validate(dir_with(&["a.frag"]).path()),
        );
        assert!(errs.iter().any(|e| e.contains("duplicate option")), "{errs:?}");
        assert!(errs.iter().any(|e| e.contains("options must not be empty")), "{errs:?}");
    }

    #[test]
    fn buffers_are_checked_by_language() {
        let glsl = r##"
title = "Gray-Scott"
language = "glsl"
runtime = "shader"
output = "surface"
files = ["state.frag", "image.frag"]

[shader]
steps = "speed"
reset_on = ["params"]

[[shader.buffers]]
name = "state"
file = "state.frag"
scale = 0.5
filter = "nearest"
wrap = "repeat"
repeat = 2

[[params]]
name = "speed"
type = "int"
min = 1
max = 32
default = 8
"##;
        let dir = dir_with(&["state.frag", "image.frag"]);
        let m = AlgorithmManifest::parse(glsl).unwrap();
        assert!(
            errors(&m.validate(dir.path())).is_empty(),
            "{:?}",
            m.validate(dir.path())
        );
        let options = m.shader.as_ref().unwrap();
        assert_eq!(options.steps, Some(Steps::Param("speed".into())));
        assert_eq!(options.reset_on, ["params"]);
        let state = &options.buffers[0];
        assert_eq!(
            (state.format, state.filter, state.wrap, state.repeat),
            (BufferFormat::Rgba16float, BufferFilter::Nearest, BufferWrap::Repeat, 2)
        );

        // Every mistake at once.
        let bad = glsl
            .replace(r#"files = ["state.frag", "image.frag"]"#, r#"files = ["state.frag"]"#)
            .replace(r#"steps = "speed""#, "steps = 500")
            .replace(
                "scale = 0.5",
                "scale = 0.5\nwidth = 64\nformat = \"rgba32float\"\nfilter = \"linear\"\nentry = \"fs_x\"",
            )
            .replace("filter = \"nearest\"\n", "")
            .replace("repeat = 2", "repeat = 0");
        let m = AlgorithmManifest::parse(&bad).unwrap();
        let errs = errors(&m.validate(dir_with(&["state.frag"]).path()));
        for expected in [
            "entry is for WGSL",
            "need filter = \"nearest\"",
            "not both",
            "repeat must be between",
            "shader.steps: must be between 1 and 64",
            "image pass needs a .frag",
        ] {
            assert!(
                errs.iter().any(|e| e.contains(expected)),
                "missing {expected}: {errs:?}"
            );
        }

        // WGSL: entry points, not files; names must not clash with parameters.
        let wgsl = r##"
title = "Life"
language = "wgsl"
runtime = "shader"
output = "surface"
files = ["life.wgsl"]

[shader]
steps = "rate"
reset_on = ["camera", "rate", "zoom"]

[[shader.buffers]]
name = "cells"
width = 128
height = 64

[[shader.buffers]]
name = "rate"
file = "x.frag"

[[params]]
name = "rate"
type = "float"
min = 0.0
max = 1.0
default = 0.5
"##;
        let m = AlgorithmManifest::parse(wgsl).unwrap();
        assert_eq!(m.shader.as_ref().unwrap().buffers[0].wgsl_entry(), "fs_cells");
        let errs = errors(&m.validate(dir_with(&["life.wgsl"]).path()));
        assert!(errs.iter().any(|e| e.contains("also a parameter's name")), "{errs:?}");
        assert!(
            errs.iter().any(|e| e.contains("WGSL buffers are entry points")),
            "{errs:?}"
        );
        assert!(errs.iter().any(|e| e.contains("\"rate\" must be an int")), "{errs:?}");
        assert!(
            errs.iter().any(|e| e.contains("\"zoom\" is not \"camera\"")),
            "{errs:?}"
        );
        assert_eq!(
            errs.iter().filter(|e| e.contains("reset_on")).count(),
            1,
            "camera and a parameter are fine: {errs:?}"
        );
    }

    #[test]
    fn param_problems_are_all_reported() {
        let text = r##"
title = "P"
language = "wgsl"
runtime = "shader"
output = "surface"
files = ["a.wgsl"]

[[params]]
name = "2fast"
type = "float"
min = 1.0
max = 0.0
default = 0.5

[[params]]
name = "count"
type = "int"
min = 0
max = 10
default = 11

[[params]]
name = "count"
type = "color"
default = "blue"
"##;
        let m = AlgorithmManifest::parse(text).unwrap();
        let errs = errors(&m.validate(dir_with(&["a.wgsl"]).path()));
        assert_eq!(errs.len(), 5, "{errs:?}");
        assert!(errs.iter().any(|e| e.contains("\"2fast\" must be letters")));
        assert!(errs.iter().any(|e| e.contains("min (1) must be below max (0)")));
        assert!(errs.iter().any(|e| e.contains("default 11 is outside 0..10")));
        assert!(errs.iter().any(|e| e.contains("duplicate name \"count\"")));
        assert!(errs.iter().any(|e| e.contains("\"blue\" must look like")));
    }

    #[test]
    fn param_type_typos_are_parse_errors() {
        let text = GERSTNER.replace(r#"type = "float""#, r#"type = "flaot""#);
        assert!(AlgorithmManifest::parse(&text).is_err());
    }

    #[test]
    fn experiment_cover_must_name_an_algorithm() {
        let m = ExperimentManifest::parse("title = \"Water\"\ncover = \"nope\"").unwrap();
        let issues = m.validate(&["gerstner-waves"]);
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].severity, Severity::Warning);
        assert!(m.validate(&["nope"]).is_empty());
    }

    #[test]
    fn shader_options_parse_with_defaults_and_validate() {
        let text = format!("{GERSTNER}\n[shader]\ngrid = 64\ncamera = {{ distance = 12.0 }}\n");
        let m = AlgorithmManifest::parse(&text).unwrap();
        let options = m.shader.as_ref().unwrap();
        assert_eq!(options.grid, 64);
        assert_eq!(options.size, 20.0);
        assert_eq!(options.camera.distance, 12.0);
        assert_eq!(options.camera.pitch, 25.0, "unset camera fields keep their defaults");
        assert!(errors(&m.validate(dir_with(&["water.vert", "water.frag"]).path())).is_empty());

        let bad = format!("{GERSTNER}\n[shader]\ngrid = 1\ncamera = {{ pitch = 95.0 }}\n");
        let m = AlgorithmManifest::parse(&bad).unwrap();
        let errs = errors(&m.validate(dir_with(&["water.vert", "water.frag"]).path()));
        assert_eq!(errs.len(), 2, "{errs:?}");
    }

    #[test]
    fn background_must_be_a_listed_fragment_shader() {
        let dir = dir_with(&["water.vert", "water.frag", "sky.frag"]);
        let ok = GERSTNER.replace(
            r#"["water.vert", "water.frag"]"#,
            r#"["water.vert", "water.frag", "sky.frag"]"#,
        ) + "\n[shader]\nbackground = \"sky.frag\"\n";
        assert!(errors(&AlgorithmManifest::parse(&ok).unwrap().validate(dir.path())).is_empty());

        let unlisted = format!("{GERSTNER}\n[shader]\nbackground = \"sky.frag\"\n");
        let errs = errors(&AlgorithmManifest::parse(&unlisted).unwrap().validate(dir.path()));
        assert!(errs[0].contains("must also be listed"), "{errs:?}");
    }

    #[test]
    fn hex_colors_and_identifiers() {
        assert_eq!(parse_hex_color("#ff0080"), Some([1.0, 0.0, 128.0 / 255.0]));
        assert_eq!(parse_hex_color("ff0080"), None);
        assert_eq!(parse_hex_color("#ff00"), None);
        assert!(is_identifier("steepness_2"));
        assert!(is_identifier("_x"));
        assert!(!is_identifier("2x"));
        assert!(!is_identifier("a-b"));
        assert!(!is_identifier(""));
    }

    #[test]
    fn shader_stages_by_extension() {
        assert_eq!(shader_stage("water.vert"), Some(ShaderStage::GlslVertex));
        assert_eq!(shader_stage("dir/water.frag"), Some(ShaderStage::GlslFragment));
        assert_eq!(shader_stage("waves.wgsl"), Some(ShaderStage::Wgsl));
        assert_eq!(shader_stage("main.rs"), None);
    }

    #[test]
    fn textures_are_pictures_with_their_own_names() {
        let text = r##"
title = "Kuwahara"
language = "glsl"
runtime = "shader"
output = "surface"
files = ["image.frag"]

[[shader.textures]]
name = "photo"
file = "street.png"
wrap = "repeat"

[[params]]
name = "radius"
type = "int"
min = 1
max = 8
default = 4
"##;
        let dir = dir_with(&["image.frag", "street.png"]);
        let m = AlgorithmManifest::parse(text).unwrap();
        assert!(
            errors(&m.validate(dir.path())).is_empty(),
            "{:?}",
            m.validate(dir.path())
        );
        let photo = &m.shader.as_ref().unwrap().textures[0];
        assert_eq!(
            (photo.name.as_str(), photo.filter, photo.wrap),
            ("photo", BufferFilter::Linear, BufferWrap::Repeat)
        );
        // The picture is watched with the source files, after them.
        assert_eq!(m.watched_files().collect::<Vec<_>>(), ["image.frag", "street.png"]);

        let errs = |text: String| errors(&AlgorithmManifest::parse(&text).unwrap().validate(dir.path()));
        let missing = errs(text.replace("street.png", "night.png"));
        assert!(
            missing
                .iter()
                .any(|e| e.contains("shader.textures: \"night.png\" does not exist")),
            "{missing:?}"
        );
        let jpeg = errs(text.replace("street.png", "image.frag"));
        assert!(jpeg.iter().any(|e| e.contains("must be a PNG image")), "{jpeg:?}");
        let outside = errs(text.replace("street.png", "../../street.png"));
        assert!(
            outside.iter().any(|e| e.contains("must be a relative path")),
            "{outside:?}"
        );
        let clash = errs(text.replace(r#"name = "photo""#, r#"name = "radius""#));
        assert!(clash.iter().any(|e| e.contains("also a parameter's name")), "{clash:?}");
        let twice = errs(format!(
            "{text}\n[[shader.textures]]\nname = \"photo\"\nfile = \"street.png\"\n"
        ));
        assert!(twice.iter().any(|e| e.contains("duplicate texture")), "{twice:?}");
        let unknown = AlgorithmManifest::parse(&text.replace("wrap = \"repeat\"", "mipmaps = true"));
        assert!(unknown.is_err(), "unknown keys are errors");
    }
}
