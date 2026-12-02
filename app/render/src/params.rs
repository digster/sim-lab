//! The parameters uniform block, generated from the manifest's `[[params]]`.
//!
//! Each parameter becomes a named field, so shader code reads
//! `steepness` (GLSL) or `params.steepness` (WGSL). Offsets follow the
//! rules GLSL std140 and WGSL uniform layout share for these types:
//! scalars are 4-aligned, `vec3` is 16-aligned and 12 bytes long.

use simlab_core::ParamSpec;
use simlab_core::manifest::parse_hex_color;
use simlab_core::params::{ParamValue, ParamValues, resolve};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldKind {
    F32,
    /// Ints and bools (bools are 0 or 1: GPU uniforms have no bool).
    I32,
    /// Colours, as display-ready (sRGB-encoded) RGB.
    Vec3,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Field {
    pub name: String,
    pub kind: FieldKind,
    pub offset: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParamsLayout {
    specs: Vec<ParamSpec>,
    pub fields: Vec<Field>,
    /// Byte size, a multiple of 16.
    pub size: usize,
}

/// Uniform blocks cannot be empty; this stands in when there are no params.
const PLACEHOLDER: &str = "_simlab_no_params";

fn align_up(value: usize, align: usize) -> usize {
    value.div_ceil(align) * align
}

impl ParamsLayout {
    pub fn new(specs: &[ParamSpec]) -> Self {
        let mut fields = Vec::new();
        let mut offset = 0;
        for spec in specs {
            let kind = match spec {
                ParamSpec::Float { .. } => FieldKind::F32,
                // Choices are the option's index.
                ParamSpec::Int { .. } | ParamSpec::Bool { .. } | ParamSpec::Choice { .. } => FieldKind::I32,
                ParamSpec::Color { .. } => FieldKind::Vec3,
            };
            let (align, size) = if kind == FieldKind::Vec3 { (16, 12) } else { (4, 4) };
            offset = align_up(offset, align);
            fields.push(Field {
                name: spec.name().to_owned(),
                kind,
                offset,
            });
            offset += size;
        }
        if fields.is_empty() {
            fields.push(Field {
                name: PLACEHOLDER.to_owned(),
                kind: FieldKind::F32,
                offset: 0,
            });
            offset = 4;
        }
        Self {
            specs: specs.to_vec(),
            fields,
            size: align_up(offset, 16),
        }
    }

    /// Field declarations for a GLSL uniform block body.
    pub fn glsl_fields(&self) -> String {
        self.fields
            .iter()
            .map(|f| {
                let ty = match f.kind {
                    FieldKind::F32 => "float",
                    FieldKind::I32 => "int",
                    FieldKind::Vec3 => "vec3",
                };
                format!("    {ty} {};\n", f.name)
            })
            .collect()
    }

    /// Field declarations for a WGSL struct body.
    pub fn wgsl_fields(&self) -> String {
        self.fields
            .iter()
            .map(|f| {
                let ty = match f.kind {
                    FieldKind::F32 => "f32",
                    FieldKind::I32 => "i32",
                    FieldKind::Vec3 => "vec3<f32>",
                };
                format!("    {}: {ty},\n", f.name)
            })
            .collect()
    }

    /// The uniform buffer contents for `values` (coerced to the specs).
    pub fn pack(&self, values: &ParamValues) -> Vec<u8> {
        let values = resolve(&self.specs, values);
        let mut bytes = vec![0u8; self.size];
        for field in &self.fields {
            let Some(value) = values.get(&field.name) else { continue };
            let at = field.offset;
            match (field.kind, value) {
                (FieldKind::F32, ParamValue::Number(v)) => {
                    bytes[at..at + 4].copy_from_slice(&(*v as f32).to_le_bytes());
                }
                (FieldKind::I32, ParamValue::Number(v)) => {
                    bytes[at..at + 4].copy_from_slice(&(*v as i32).to_le_bytes());
                }
                (FieldKind::I32, ParamValue::Bool(b)) => {
                    bytes[at..at + 4].copy_from_slice(&i32::from(*b).to_le_bytes());
                }
                (FieldKind::I32, ParamValue::Text(option)) => {
                    let index = self
                        .specs
                        .iter()
                        .find(|s| s.name() == field.name)
                        .and_then(|s| match s {
                            ParamSpec::Choice { options, .. } => options.iter().position(|o| o == option),
                            _ => None,
                        })
                        .unwrap_or(0) as i32;
                    bytes[at..at + 4].copy_from_slice(&index.to_le_bytes());
                }
                (FieldKind::Vec3, ParamValue::Text(c)) => {
                    let rgb = parse_hex_color(c).unwrap_or_default();
                    for (i, channel) in rgb.iter().enumerate() {
                        bytes[at + i * 4..at + i * 4 + 4].copy_from_slice(&channel.to_le_bytes());
                    }
                }
                _ => {}
            }
        }
        bytes
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn float(name: &str, default: f64) -> ParamSpec {
        ParamSpec::Float {
            name: name.into(),
            label: None,
            min: 0.0,
            max: 10.0,
            default,
            step: None,
        }
    }

    #[test]
    fn offsets_follow_std140_rules() {
        let layout = ParamsLayout::new(&[
            float("a", 1.0),
            ParamSpec::Color {
                name: "c".into(),
                label: None,
                default: "#ff0000".into(),
            },
            float("b", 2.0),
            ParamSpec::Bool {
                name: "on".into(),
                label: None,
                default: true,
            },
        ]);
        let offsets: Vec<_> = layout.fields.iter().map(|f| (f.name.as_str(), f.offset)).collect();
        // a@0; vec3 aligns to 16; b fills the vec3's last 4 bytes; on@32.
        assert_eq!(offsets, [("a", 0), ("c", 16), ("b", 28), ("on", 32)]);
        assert_eq!(layout.size, 48);
    }

    #[test]
    fn empty_params_get_a_placeholder() {
        let layout = ParamsLayout::new(&[]);
        assert_eq!(layout.size, 16);
        assert!(layout.glsl_fields().contains("_simlab_no_params"));
        assert!(layout.wgsl_fields().contains("_simlab_no_params: f32"));
    }

    #[test]
    fn packs_values_with_defaults_and_coercion() {
        let layout = ParamsLayout::new(&[
            float("a", 1.5),
            ParamSpec::Color {
                name: "c".into(),
                label: None,
                default: "#ff0000".into(),
            },
            ParamSpec::Int {
                name: "n".into(),
                label: None,
                min: 0,
                max: 5,
                default: 2,
            },
        ]);
        let mut values = ParamValues::new();
        values.insert("n".into(), ParamValue::Number(9.0)); // clamped to 5
        let bytes = layout.pack(&values);
        let f = |o: usize| f32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        let i = |o: usize| i32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        assert_eq!(f(0), 1.5);
        assert_eq!((f(16), f(20), f(24)), (1.0, 0.0, 0.0));
        assert_eq!(i(28), 5);
    }

    #[test]
    fn choices_pack_as_the_option_index() {
        let layout = ParamsLayout::new(&[ParamSpec::Choice {
            name: "rule".into(),
            label: None,
            options: vec!["Life".into(), "HighLife".into(), "Seeds".into()],
            default: "HighLife".into(),
        }]);
        assert_eq!(layout.glsl_fields(), "    int rule;\n");
        assert_eq!(layout.pack(&ParamValues::new())[0..4], 1i32.to_le_bytes());
        let mut values = ParamValues::new();
        values.insert("rule".into(), ParamValue::Text("Seeds".into()));
        assert_eq!(layout.pack(&values)[0..4], 2i32.to_le_bytes());
    }
}
