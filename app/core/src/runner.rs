//! Running native programs: build commands, the program itself, and stopping
//! them reliably.
//!
//! Every command runs through `sh -c` in the algorithm's folder, in its own
//! process group, so stopping kills the whole tree (a `cargo run` and the
//! binary it started, a shell and its children). Output is delivered line by
//! line as it arrives.
//!
//! A desktop app started from Finder inherits a minimal `PATH` without
//! `~/.cargo/bin`, Homebrew or `~/.local/bin`, so commands get the user's
//! login-shell `PATH` instead ([`login_path`]).

use std::io::{BufRead, BufReader, Write};
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use ts_rs::TS;

use crate::manifest::{AlgorithmManifest, Runtime};

/// Which stream a line came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stream {
    Stdout,
    Stderr,
}

/// How a process ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export)]
pub enum Exit {
    /// Exited with this code.
    Code { code: i32 },
    /// Killed by this signal (a crash, or our stop).
    Signal { signal: i32 },
    /// Ran past its time limit and was killed.
    TimedOut,
}

impl Exit {
    fn from_status(status: ExitStatus) -> Self {
        match (status.code(), status.signal()) {
            (Some(code), _) => Exit::Code { code },
            (None, Some(signal)) => Exit::Signal { signal },
            (None, None) => Exit::Code { code: -1 },
        }
    }

    pub fn success(self) -> bool {
        self == Exit::Code { code: 0 }
    }
}

impl std::fmt::Display for Exit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Exit::Code { code } => write!(f, "exited with code {code}"),
            Exit::Signal { signal } => write!(f, "stopped by signal {signal}"),
            Exit::TimedOut => write!(f, "timed out"),
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum RunError {
    #[error("could not start `{command}`: {source}")]
    Spawn {
        command: String,
        #[source]
        source: std::io::Error,
    },
}

/// What to run, and where.
#[derive(Debug, Clone)]
pub struct CommandSpec {
    pub command: String,
    pub dir: PathBuf,
    pub env: Vec<(String, String)>,
}

impl CommandSpec {
    pub fn new(command: impl Into<String>, dir: impl Into<PathBuf>) -> Self {
        Self {
            command: command.into(),
            dir: dir.into(),
            env: Vec::new(),
        }
    }

    pub fn env(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.env.push((key.into(), value.into()));
        self
    }

    fn command(&self) -> Command {
        let mut cmd = Command::new("/bin/sh");
        cmd.arg("-c")
            .arg(&self.command)
            .current_dir(&self.dir)
            .env("PATH", login_path())
            // Unbuffered Python output reaches the console as it happens.
            .env("PYTHONUNBUFFERED", "1")
            // Its own process group, so a stop reaches every descendant.
            .process_group(0);
        for (k, v) in &self.env {
            cmd.env(k, v);
        }
        cmd
    }
}

/// Sends `signal` to every process in group `pgid`.
fn kill_group(pgid: u32, signal: i32) {
    // SAFETY: killpg only sends a signal; a stale group just returns ESRCH.
    unsafe {
        libc::killpg(pgid as libc::pid_t, signal);
    }
}

/// Reads `reader` line by line on a thread, calling `on_line` for each.
fn pump(
    reader: impl std::io::Read + Send + 'static,
    stream: Stream,
    on_line: Arc<Mutex<dyn FnMut(Stream, String) + Send>>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        for line in BufReader::new(reader).lines() {
            let Ok(line) = line else { break };
            (on_line.lock().unwrap())(stream, line);
        }
    })
}

/// Runs `spec` to completion (a build), streaming its output, and kills its
/// process group if it runs longer than `timeout`.
pub fn run_to_completion(
    spec: &CommandSpec,
    timeout: Duration,
    on_line: impl FnMut(Stream, String) + Send + 'static,
) -> Result<Exit, RunError> {
    let mut child = spec
        .command()
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|source| RunError::Spawn {
            command: spec.command.clone(),
            source,
        })?;
    let pgid = child.id();
    let on_line: Arc<Mutex<dyn FnMut(Stream, String) + Send>> = Arc::new(Mutex::new(on_line));
    let out = pump(child.stdout.take().expect("piped"), Stream::Stdout, on_line.clone());
    let err = pump(child.stderr.take().expect("piped"), Stream::Stderr, on_line);

    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(child.wait());
    });
    let exit = match rx.recv_timeout(timeout) {
        Ok(Ok(status)) => Exit::from_status(status),
        Ok(Err(_)) => Exit::Code { code: -1 },
        Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => {
            kill_group(pgid, libc::SIGKILL);
            let _ = rx.recv_timeout(Duration::from_secs(2));
            Exit::TimedOut
        }
    };
    // Drain the remaining output before reporting.
    let _ = out.join();
    let _ = err.join();
    Ok(exit)
}

/// A program running in the background.
pub struct Process {
    pgid: u32,
    stdin: Mutex<Option<ChildStdin>>,
    exited: Arc<OnceLock<Exit>>,
}

impl Process {
    /// Starts `spec` with piped stdio. `on_line` gets every output line;
    /// `on_exit` runs once, after the output is drained.
    pub fn spawn(
        spec: &CommandSpec,
        on_line: impl FnMut(Stream, String) + Send + 'static,
        on_exit: impl FnOnce(Exit) + Send + 'static,
    ) -> Result<Self, RunError> {
        let mut child = spec
            .command()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|source| RunError::Spawn {
                command: spec.command.clone(),
                source,
            })?;
        let pgid = child.id();
        let on_line: Arc<Mutex<dyn FnMut(Stream, String) + Send>> = Arc::new(Mutex::new(on_line));
        let out = pump(child.stdout.take().expect("piped"), Stream::Stdout, on_line.clone());
        let err = pump(child.stderr.take().expect("piped"), Stream::Stderr, on_line);
        let stdin = child.stdin.take();
        let exited = Arc::new(OnceLock::new());
        let exited_flag = exited.clone();
        std::thread::spawn(move || {
            let exit = child.wait().map_or(Exit::Code { code: -1 }, Exit::from_status);
            let _ = out.join();
            let _ = err.join();
            let _ = exited_flag.set(exit);
            on_exit(exit);
        });
        Ok(Self {
            pgid,
            stdin: Mutex::new(stdin),
            exited,
        })
    }

    pub fn pid(&self) -> u32 {
        self.pgid
    }

    pub fn exit(&self) -> Option<Exit> {
        self.exited.get().copied()
    }

    /// Writes one line to the program's stdin. Returns false once the
    /// program can no longer read (it exited or closed stdin).
    pub fn send_line(&self, line: &str) -> bool {
        let mut guard = self.stdin.lock().unwrap();
        let Some(stdin) = guard.as_mut() else { return false };
        let ok = stdin
            .write_all(line.as_bytes())
            .and_then(|()| {
                if line.ends_with('\n') {
                    Ok(())
                } else {
                    stdin.write_all(b"\n")
                }
            })
            .and_then(|()| stdin.flush())
            .is_ok();
        if !ok {
            *guard = None;
        }
        ok
    }

    /// Stops the program: closes stdin (a polite program exits on EOF),
    /// then SIGTERM to the group, then SIGKILL after `grace`.
    pub fn stop(&self, grace: Duration) {
        self.stdin.lock().unwrap().take();
        if self.exited.get().is_some() {
            return;
        }
        kill_group(self.pgid, libc::SIGTERM);
        let deadline = std::time::Instant::now() + grace;
        while std::time::Instant::now() < deadline {
            if self.exited.get().is_some() {
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        kill_group(self.pgid, libc::SIGKILL);
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        if self.exited.get().is_none() {
            kill_group(self.pgid, libc::SIGKILL);
        }
    }
}

// ------------------------------------------------------------ toolchains --

/// The user's login-shell `PATH`, read once, with common tool folders
/// appended in case the shell's profile does not set them.
pub fn login_path() -> &'static str {
    static PATH: OnceLock<String> = OnceLock::new();
    PATH.get_or_init(|| {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let from_shell = Command::new(&shell)
            .args(["-l", "-c", "printf '%s' \"$PATH\""])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()
            .filter(|o| o.status.success())
            .and_then(|o| String::from_utf8(o.stdout).ok())
            .filter(|p| !p.trim().is_empty());
        let mut parts: Vec<String> = from_shell
            .or_else(|| std::env::var("PATH").ok())
            .unwrap_or_default()
            .split(':')
            .filter(|p| !p.is_empty())
            .map(str::to_owned)
            .collect();
        let home = std::env::var("HOME").unwrap_or_default();
        for extra in [
            format!("{home}/.cargo/bin"),
            format!("{home}/.local/bin"),
            "/opt/homebrew/bin".to_owned(),
            "/usr/local/bin".to_owned(),
            "/usr/bin".to_owned(),
            "/bin".to_owned(),
        ] {
            if !parts.contains(&extra) {
                parts.push(extra);
            }
        }
        parts.join(":")
    })
}

/// Finds `program` on the login `PATH`.
pub fn find_program(program: &str) -> Option<PathBuf> {
    login_path()
        .split(':')
        .map(|dir| Path::new(dir).join(program))
        .find(|p| p.is_file())
}

/// The program a shell command starts, skipping `VAR=value` prefixes.
/// `None` for paths (`./target/release/x`) and shell built-ins we cannot
/// check before a build.
pub fn command_program(command: &str) -> Option<&str> {
    let word = command.split_whitespace().find(|w| !w.contains('='))?;
    (!word.contains('/') && !matches!(word, "cd" | "exec" | "env" | "set")).then_some(word)
}

/// The tools a native algorithm needs that are not installed, by name.
pub fn missing_tools(manifest: &AlgorithmManifest) -> Vec<String> {
    if manifest.runtime != Runtime::Native {
        return Vec::new();
    }
    let mut missing = Vec::new();
    for command in [manifest.build.as_deref(), manifest.run.as_deref()]
        .into_iter()
        .flatten()
    {
        if let Some(program) = command_program(command)
            && find_program(program).is_none()
            && !missing.iter().any(|m| m == program)
        {
            missing.push(program.to_owned());
        }
    }
    // Video output is decoded with ffmpeg.
    if manifest.output == crate::Output::Video && find_program("ffmpeg").is_none() {
        missing.push("ffmpeg".to_owned());
    }
    missing
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn here() -> PathBuf {
        std::env::temp_dir()
    }

    fn collect() -> (Arc<Mutex<Vec<String>>>, impl FnMut(Stream, String) + Send + 'static) {
        let lines = Arc::new(Mutex::new(Vec::new()));
        let sink = lines.clone();
        (lines, move |stream, line| {
            let tag = if stream == Stream::Stderr { "err:" } else { "" };
            sink.lock().unwrap().push(format!("{tag}{line}"));
        })
    }

    #[test]
    fn builds_stream_output_and_report_exit_codes() {
        let (lines, on_line) = collect();
        let spec = CommandSpec::new("echo one; echo two >&2; exit 3", here());
        let exit = run_to_completion(&spec, Duration::from_secs(5), on_line).unwrap();
        assert_eq!(exit, Exit::Code { code: 3 });
        let lines = lines.lock().unwrap();
        assert!(
            lines.contains(&"one".to_owned()) && lines.contains(&"err:two".to_owned()),
            "{lines:?}"
        );
    }

    #[test]
    fn slow_builds_time_out_and_are_killed() {
        let (_, on_line) = collect();
        let started = std::time::Instant::now();
        let exit = run_to_completion(
            &CommandSpec::new("sleep 5", here()),
            Duration::from_millis(200),
            on_line,
        )
        .unwrap();
        assert_eq!(exit, Exit::TimedOut);
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn programs_get_env_and_stdin_lines() {
        let (lines, on_line) = collect();
        let (tx, rx) = mpsc::channel();
        let spec = CommandSpec::new("echo \"$SIMLAB_TEST\"; read line; echo \"got:$line\"", here())
            .env("SIMLAB_TEST", "hello");
        let process = Process::spawn(&spec, on_line, move |exit| tx.send(exit).unwrap()).unwrap();
        assert!(process.send_line("ping"));
        let exit = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(exit.success());
        assert_eq!(*lines.lock().unwrap(), ["hello", "got:ping"]);
        assert_eq!(process.exit(), Some(exit));
        assert!(!process.send_line("too late"), "stdin is gone after exit");
    }

    #[test]
    fn stop_kills_the_whole_process_tree() {
        let (lines, on_line) = collect();
        let (tx, rx) = mpsc::channel();
        // A shell that starts a background child and prints its pid.
        let spec = CommandSpec::new("sleep 30 & echo $!; wait", here());
        let process = Process::spawn(&spec, on_line, move |exit| tx.send(exit).unwrap()).unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        let child: i32 = loop {
            if let Some(pid) = lines.lock().unwrap().first().and_then(|l| l.parse().ok()) {
                break pid;
            }
            assert!(std::time::Instant::now() < deadline, "no pid printed");
            std::thread::sleep(Duration::from_millis(10));
        };
        process.stop(Duration::from_millis(500));
        let exit = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(!exit.success());
        std::thread::sleep(Duration::from_millis(100));
        // SAFETY: signal 0 only checks whether the process exists.
        let exists = unsafe { libc::kill(child, 0) } == 0;
        assert!(!exists || is_zombie(child), "the background child survived the stop");
    }

    /// A process that was killed but not yet reaped. The orphaned child is
    /// reparented to PID 1, which in some Linux containers never reaps, so it
    /// stays a zombie there; `kill(pid, 0)` still finds it. macOS has no
    /// `/proc`, and launchd reaps, so there this is always false.
    fn is_zombie(pid: i32) -> bool {
        std::fs::read_to_string(format!("/proc/{pid}/stat"))
            .ok()
            // The state follows the parenthesised command name: "pid (comm) Z ...".
            .and_then(|stat| {
                stat.rsplit_once(')')
                    .map(|(_, rest)| rest.trim_start().starts_with('Z'))
            })
            .unwrap_or(false)
    }

    #[test]
    fn crashes_report_the_signal() {
        let (_, on_line) = collect();
        let exit = run_to_completion(
            &CommandSpec::new("kill -SEGV $$", here()),
            Duration::from_secs(5),
            on_line,
        )
        .unwrap();
        assert_eq!(exit, Exit::Signal { signal: libc::SIGSEGV });
        assert_eq!(exit.to_string(), format!("stopped by signal {}", libc::SIGSEGV));
    }

    #[test]
    fn finds_the_program_a_command_starts() {
        assert_eq!(command_program("cargo build --release"), Some("cargo"));
        assert_eq!(command_program("RUST_LOG=info uv run main.py"), Some("uv"));
        assert_eq!(command_program("./target/release/water"), None);
        assert_eq!(command_program("cd src && make"), None);
        assert!(find_program("sh").is_some());
        assert!(find_program("definitely-not-a-real-tool-xyz").is_none());
    }

    #[test]
    fn reports_missing_tools_for_native_algorithms() {
        let manifest = AlgorithmManifest::parse(
            "title = \"t\"\nlanguage = \"zig\"\nruntime = \"native\"\noutput = \"surface\"\nfiles = [\"a\"]\nbuild = \"zig-not-installed build\"\nrun = \"sh -c true\"\n",
        )
        .unwrap();
        assert_eq!(missing_tools(&manifest), ["zig-not-installed"]);
    }

    #[test]
    fn login_path_includes_common_tool_folders() {
        assert!(login_path().split(':').any(|p| p == "/usr/bin"));
    }
}
