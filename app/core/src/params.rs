//! Parameter values: what the parameters panel edits, the shader runtime
//! uploads as uniforms, and native programs receive in `SIMLAB_PARAMS`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::manifest::{ParamSpec, parse_hex_color};

/// One value. Untagged, so JSON stays natural: `0.5`, `true`, `"#3fa7d6"`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(untagged)]
#[ts(export)]
pub enum ParamValue {
    Bool(bool),
    Number(f64),
    Color(String),
}

/// Values by parameter name.
pub type ParamValues = BTreeMap<String, ParamValue>;

impl ParamSpec {
    pub fn default_value(&self) -> ParamValue {
        match self {
            ParamSpec::Float { default, .. } => ParamValue::Number(*default),
            ParamSpec::Int { default, .. } => ParamValue::Number(*default as f64),
            ParamSpec::Bool { default, .. } => ParamValue::Bool(*default),
            ParamSpec::Color { default, .. } => ParamValue::Color(default.clone()),
        }
    }

    /// Makes `value` fit this parameter: numbers are clamped (and rounded
    /// for ints), wrong types and bad colours fall back to the default.
    pub fn coerce(&self, value: Option<&ParamValue>) -> ParamValue {
        match (self, value) {
            (ParamSpec::Float { min, max, .. }, Some(ParamValue::Number(v))) if v.is_finite() => {
                ParamValue::Number(v.clamp(*min, *max))
            }
            (ParamSpec::Int { min, max, .. }, Some(ParamValue::Number(v))) if v.is_finite() => {
                ParamValue::Number((v.round() as i64).clamp(*min, *max) as f64)
            }
            (ParamSpec::Bool { .. }, Some(ParamValue::Bool(b))) => ParamValue::Bool(*b),
            (ParamSpec::Color { .. }, Some(ParamValue::Color(c))) if parse_hex_color(c).is_some() => {
                ParamValue::Color(c.to_ascii_lowercase())
            }
            _ => self.default_value(),
        }
    }
}

/// A complete, valid set of values for `specs`: every parameter present,
/// each coerced; names not in `specs` are dropped.
pub fn resolve(specs: &[ParamSpec], values: &ParamValues) -> ParamValues {
    specs
        .iter()
        .map(|spec| (spec.name().to_owned(), spec.coerce(values.get(spec.name()))))
        .collect()
}

/// The defaults for `specs`.
pub fn defaults(specs: &[ParamSpec]) -> ParamValues {
    resolve(specs, &ParamValues::new())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn specs() -> Vec<ParamSpec> {
        vec![
            ParamSpec::Float {
                name: "steepness".into(),
                label: None,
                min: 0.0,
                max: 1.0,
                default: 0.5,
                step: None,
            },
            ParamSpec::Int {
                name: "waves".into(),
                label: None,
                min: 1,
                max: 8,
                default: 4,
            },
            ParamSpec::Bool {
                name: "foam".into(),
                label: None,
                default: true,
            },
            ParamSpec::Color {
                name: "deep".into(),
                label: None,
                default: "#003355".into(),
            },
        ]
    }

    #[test]
    fn defaults_cover_every_param() {
        let d = defaults(&specs());
        assert_eq!(d.len(), 4);
        assert_eq!(d["waves"], ParamValue::Number(4.0));
        assert_eq!(d["deep"], ParamValue::Color("#003355".into()));
    }

    #[test]
    fn values_are_coerced_into_range_and_type() {
        let mut v = ParamValues::new();
        v.insert("steepness".into(), ParamValue::Number(3.0));
        v.insert("waves".into(), ParamValue::Number(2.6));
        v.insert("foam".into(), ParamValue::Number(1.0)); // wrong type
        v.insert("deep".into(), ParamValue::Color("#ABCDEF".into()));
        v.insert("unknown".into(), ParamValue::Bool(true));
        let r = resolve(&specs(), &v);
        assert_eq!(r["steepness"], ParamValue::Number(1.0));
        assert_eq!(r["waves"], ParamValue::Number(3.0));
        assert_eq!(r["foam"], ParamValue::Bool(true), "falls back to the default");
        assert_eq!(r["deep"], ParamValue::Color("#abcdef".into()));
        assert!(!r.contains_key("unknown"));
    }

    #[test]
    fn json_is_untagged() {
        let v: ParamValues = serde_json::from_str(r##"{"a": 0.5, "b": true, "c": "#ff0000"}"##).unwrap();
        assert_eq!(v["a"], ParamValue::Number(0.5));
        assert_eq!(v["b"], ParamValue::Bool(true));
        assert_eq!(
            serde_json::to_string(&v).unwrap(),
            r##"{"a":0.5,"b":true,"c":"#ff0000"}"##
        );
    }
}
