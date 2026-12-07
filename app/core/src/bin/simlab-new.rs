//! `simlab-new`: create experiments and algorithms from the command line.
//!
//! ```text
//! simlab-new experiment "Particle Systems" [--description TEXT] [--tag TAG]... [--folder ID]
//! simlab-new algorithm <experiment-id> "Boids" [--template rust-native]
//! simlab-new templates
//! ```
//!
//! The library is `SIMLAB_EXPERIMENTS` or the repository's `experiments/`.
//! The app's "New experiment" and "New algorithm" dialogs do the same;
//! `--folder` puts the new experiment in a gallery folder (`folders.toml`).

use std::path::PathBuf;
use std::process::ExitCode;

use simlab_core::folders::{Folders, place_experiment};
use simlab_core::scaffold::{Template, create_algorithm, create_experiment};

const USAGE: &str = "usage:
  simlab-new experiment <title> [--description <text>] [--tag <tag>]... [--folder <folder-id>]
  simlab-new algorithm <experiment-id> <title> [--template <template>]
  simlab-new templates";

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn experiments_root() -> PathBuf {
    std::env::var_os("SIMLAB_EXPERIMENTS")
        .map(PathBuf::from)
        .unwrap_or_else(|| repo().join("experiments"))
}

/// The value after `flag` at `args[i]`, advancing `i`.
fn value(args: &[String], i: &mut usize, flag: &str) -> Result<String, String> {
    *i += 1;
    args.get(*i).cloned().ok_or_else(|| format!("{flag} needs a value"))
}

fn run(args: &[String]) -> Result<String, String> {
    let root = experiments_root();
    match args.first().map(String::as_str) {
        Some("templates") => Ok(Template::ALL
            .iter()
            .map(|t| {
                let info = t.info();
                let id = serde_json::to_value(t).unwrap();
                format!("{:<16} {}", id.as_str().unwrap_or_default(), info.description)
            })
            .collect::<Vec<_>>()
            .join("\n")),
        Some("experiment") => {
            let title = args.get(1).ok_or(USAGE)?;
            let (mut description, mut tags, mut folder, mut i) = (String::new(), Vec::new(), None, 2);
            while i < args.len() {
                match args[i].as_str() {
                    "--description" => description = value(args, &mut i, "--description")?,
                    "--tag" => tags.push(value(args, &mut i, "--tag")?),
                    "--folder" => folder = Some(value(args, &mut i, "--folder")?),
                    other => return Err(format!("unknown option {other}\n{USAGE}")),
                }
                i += 1;
            }
            // Check the folder first, so a typo creates nothing.
            if let Some(folder) = &folder
                && Folders::load(&root, &[]).folder(folder).is_none()
            {
                return Err(format!("no folder \"{folder}\" in folders.toml"));
            }
            let id = create_experiment(&root, title, &description, &tags).map_err(|e| e.to_string())?;
            if let Some(folder) = &folder {
                place_experiment(&root, &id, Some(folder)).map_err(|e| e.to_string())?;
            }
            Ok(format!("created {}", root.join(id).display()))
        }
        Some("algorithm") => {
            let (Some(experiment), Some(title)) = (args.get(1), args.get(2)) else {
                return Err(USAGE.into());
            };
            let (mut template, mut i) = (Template::GlslFullscreen, 3);
            while i < args.len() {
                match args[i].as_str() {
                    "--template" => {
                        let name = value(args, &mut i, "--template")?;
                        template = serde_json::from_value(serde_json::Value::String(name.clone()))
                            .map_err(|_| format!("unknown template {name}; see `simlab-new templates`"))?;
                    }
                    other => return Err(format!("unknown option {other}\n{USAGE}")),
                }
                i += 1;
            }
            let dir = root.join(experiment);
            if !dir.is_dir() {
                return Err(format!("no experiment folder {}", dir.display()));
            }
            let id = create_algorithm(&dir, title, template, &repo().join("sdk")).map_err(|e| e.to_string())?;
            Ok(format!("created {}", dir.join(id).display()))
        }
        _ => Err(USAGE.into()),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(message) => {
            println!("{message}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
