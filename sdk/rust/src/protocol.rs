//! JSON-lines control protocol between the app and a native program.
//!
//! The app writes [`ToProgram`] lines to the program's stdin; the program
//! writes [`FromProgram`] lines to its stdout. Anything on stdout that does not
//! parse as a [`FromProgram`] line is treated as an ordinary log line, so a
//! program can print freely. This mirrors the contract in `docs/PLAN.md` §6.

use serde::{Deserialize, Serialize};

/// Messages from the app to the program.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ToProgram {
    /// A new shared surface exists (the pane changed size). Fetch it through
    /// the rendezvous service and render into it from now on.
    Surface {
        generation: u32,
        width: u32,
        height: u32,
    },
    /// Pointer input from the output pane, in surface pixels, origin top-left.
    Pointer {
        kind: PointerKind,
        x: f32,
        y: f32,
        /// Bitmask of pressed buttons, as in DOM `PointerEvent.buttons`.
        buttons: u32,
    },
    /// Stop rendering and exit.
    Quit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PointerKind {
    Down,
    Move,
    Up,
    Leave,
}

/// Messages from the program to the app.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FromProgram {
    /// The program has rendered into surface `generation`.
    Rendering { generation: u32, frame: u64 },
    /// The program received a pointer event (P0 uses this to prove input
    /// reaches the separate process).
    PointerAck {
        kind: PointerKind,
        x: f32,
        y: f32,
    },
}

impl ToProgram {
    /// Serialises to one JSON line, newline included.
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

    /// Parses a stdout line; `None` means "plain log line".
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
    fn to_program_round_trips_as_tagged_json() {
        let msg = ToProgram::Pointer {
            kind: PointerKind::Down,
            x: 12.5,
            y: 3.0,
            buttons: 1,
        };
        let line = msg.to_line();
        assert!(line.ends_with('\n'));
        assert!(line.contains(r#""type":"pointer""#));
        assert!(line.contains(r#""kind":"down""#));
        let back: ToProgram = serde_json::from_str(line.trim()).unwrap();
        assert_eq!(back, msg);
    }

    #[test]
    fn surface_message_round_trips() {
        let msg = ToProgram::Surface {
            generation: 3,
            width: 800,
            height: 600,
        };
        let back: ToProgram = serde_json::from_str(msg.to_line().trim()).unwrap();
        assert_eq!(back, msg);
    }

    #[test]
    fn plain_stdout_lines_are_logs() {
        assert_eq!(FromProgram::parse("hello world"), None);
        assert_eq!(FromProgram::parse("{not json"), None);
        assert_eq!(FromProgram::parse(r#"{"type":"unknown"}"#), None);
    }

    #[test]
    fn acks_parse() {
        let ack = FromProgram::PointerAck {
            kind: PointerKind::Move,
            x: 1.0,
            y: 2.0,
        };
        assert_eq!(FromProgram::parse(&ack.to_line()), Some(ack));
    }
}
