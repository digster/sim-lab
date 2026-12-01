//! JSON-lines control protocol between the app and a native program.
//!
//! The app writes [`ToProgram`] lines to the program's stdin; the program
//! writes [`FromProgram`] lines to its stdout. Any stdout line that is not a
//! [`FromProgram`] message is an ordinary log line shown in the console, so
//! programs can print freely. Contract: `docs/native-programs.md`.

use serde::{Deserialize, Serialize};

/// Messages from the app to the program.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ToProgram {
    /// New shared surfaces exist (the pane changed size). Fetch them through
    /// the rendezvous and render into them from now on.
    Surface { generation: u32, width: u32, height: u32 },
    /// Parameter values changed; all current values, by name.
    Params {
        values: serde_json::Map<String, serde_json::Value>,
    },
    /// Pointer input from the output pane, in surface/frame pixels with a
    /// top-left origin. `delta` is the wheel delta for `wheel` events.
    Pointer {
        kind: PointerKind,
        x: f32,
        y: f32,
        buttons: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        delta: Option<f32>,
    },
    /// A key went down or up while the output pane had focus. `key` is the
    /// character or key name (`"a"`, `"A"`, `"ArrowLeft"`, DOM
    /// `KeyboardEvent.key`); `code` the physical key regardless of layout
    /// (`"KeyA"`, `"ArrowLeft"`, DOM `KeyboardEvent.code`). `repeat` is set
    /// for auto-repeated downs. Keys still held when the pane loses focus
    /// get an `up`.
    Key {
        kind: KeyKind,
        key: String,
        code: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        repeat: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        shift: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        ctrl: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        alt: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        meta: bool,
    },
    /// The output was paused or resumed. Programs may stop advancing time.
    Pause { paused: bool },
    /// Stop rendering and exit.
    Quit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyKind {
    Down,
    Up,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PointerKind {
    Down,
    Move,
    Up,
    Leave,
    Wheel,
}

/// Messages from the program to the app.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FromProgram {
    /// A frame is complete in `buffer` (0 or 1): of the shared surfaces of
    /// `generation` (GPU programs), or of the frame file (CPU programs,
    /// generation 0).
    Frame {
        #[serde(default)]
        generation: u32,
        buffer: u32,
    },
}

impl ToProgram {
    /// One JSON line, newline included.
    pub fn to_line(&self) -> String {
        let mut line = serde_json::to_string(self).expect("ToProgram always serialises");
        line.push('\n');
        line
    }
}

impl FromProgram {
    pub fn to_line(&self) -> String {
        let mut line = serde_json::to_string(self).expect("FromProgram always serialises");
        line.push('\n');
        line
    }

    /// Parses a stdout line; `None` means "a log line".
    pub fn parse(line: &str) -> Option<Self> {
        let trimmed = line.trim();
        if !trimmed.starts_with('{') {
            return None;
        }
        serde_json::from_str(trimmed).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn to_program_lines_are_tagged_json() {
        let msg = ToProgram::Pointer {
            kind: PointerKind::Down,
            x: 12.5,
            y: 3.0,
            buttons: 1,
            delta: None,
        };
        let line = msg.to_line();
        assert!(line.ends_with('\n'));
        assert_eq!(
            line.trim(),
            r#"{"type":"pointer","kind":"down","x":12.5,"y":3.0,"buttons":1}"#
        );
        assert_eq!(serde_json::from_str::<ToProgram>(line.trim()).unwrap(), msg);
    }

    #[test]
    fn params_and_surface_messages_round_trip() {
        let mut values = serde_json::Map::new();
        values.insert("steepness".into(), 0.5.into());
        for msg in [
            ToProgram::Params { values },
            ToProgram::Surface {
                generation: 3,
                width: 800,
                height: 600,
            },
            ToProgram::Pause { paused: true },
            ToProgram::Quit,
        ] {
            assert_eq!(serde_json::from_str::<ToProgram>(msg.to_line().trim()).unwrap(), msg);
        }
    }

    #[test]
    fn key_messages_are_compact() {
        let msg = ToProgram::Key {
            kind: KeyKind::Down,
            key: "a".into(),
            code: "KeyA".into(),
            repeat: false,
            shift: false,
            ctrl: false,
            alt: false,
            meta: false,
        };
        assert_eq!(
            msg.to_line().trim(),
            r#"{"type":"key","kind":"down","key":"a","code":"KeyA"}"#
        );
        let held = r#"{"type":"key","kind":"up","key":"A","code":"KeyA","shift":true}"#;
        assert!(matches!(
            serde_json::from_str::<ToProgram>(held).unwrap(),
            ToProgram::Key {
                kind: KeyKind::Up,
                shift: true,
                ..
            }
        ));
    }

    #[test]
    fn frame_messages_parse_and_logs_do_not() {
        assert_eq!(
            FromProgram::parse(r#"{"type":"frame","buffer":1}"#),
            Some(FromProgram::Frame {
                generation: 0,
                buffer: 1
            })
        );
        assert_eq!(FromProgram::parse("frame 12 done"), None);
        assert_eq!(FromProgram::parse("{not json"), None);
        assert_eq!(FromProgram::parse(r#"{"type":"unknown"}"#), None);
    }
}
