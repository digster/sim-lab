//! `lab://` URLs the interface loads from.
//!
//! - `lab://localhost/thumbnail/<experiment>/<algorithm>?v=<version>`: that
//!   algorithm's thumbnail.
//! - `lab://localhost/web/<experiment>/<algorithm>/<file>`: a file a `web`
//!   algorithm's manifest lists, for its sketch worker to import (modules
//!   import each other by relative URL, which lands here too). Sent with
//!   CORS allowed, since the worker's origin is the interface's, and never
//!   cached, so a re-run loads what was just saved. TypeScript files are
//!   served as JavaScript (`simlab_core::typescript`); one that does not
//!   compile is served as a module that throws its error.
//! - `lab://localhost/docs/<experiment>/<path>`: an image inside an
//!   experiment's folder, for its READMEs (png, jpg, gif, webp, svg).
//!
//! Only files the library knows about are served, so a URL cannot reach
//! anything else on disk.

use std::borrow::Cow;

use tauri::http::{Request, Response, StatusCode, header};
use tauri::{Manager, Runtime, UriSchemeContext};

use crate::state::AppState;

pub const SCHEME: &str = "lab";

fn mime_for(path: &std::path::Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("png") => "image/png",
        Some("gif") => "image/gif",
        Some("svg") => "image/svg+xml",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json",
        Some("txt" | "md" | "csv") => "text/plain; charset=utf-8",
        Some("wgsl" | "glsl" | "frag" | "vert") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn respond(status: StatusCode, mime: &str, body: Vec<u8>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        // Versioned URLs change when the file does.
        .header(header::CACHE_CONTROL, "max-age=31536000, immutable")
        .body(Cow::Owned(body))
        .expect("valid response")
}

/// A sketch's file, never cached, readable from the worker's origin.
fn respond_source(mime: &str, body: Vec<u8>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(Cow::Owned(body))
        .expect("valid response")
}

/// Splits `/docs/<exp>/<path...>` into its parts (percent-decoded).
pub fn parse_docs_path(path: &str) -> Option<(String, String)> {
    let rest = path.trim_start_matches('/').strip_prefix("docs/")?;
    let (exp, file) = rest.split_once('/')?;
    let file: Vec<String> = file.split('/').map(percent_decode).collect::<Option<_>>()?;
    let file = file.join("/");
    (!file.is_empty()).then_some((percent_decode(exp)?, file))
}

/// Images a README may show.
fn is_image(file: &str) -> bool {
    let lower = file.to_ascii_lowercase();
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]
        .iter()
        .any(|e| lower.ends_with(e))
}

/// Splits `/web/<exp>/<alg>/<file...>` into its parts (percent-decoded).
pub fn parse_web_path(path: &str) -> Option<(String, String, String)> {
    let rest = path.trim_start_matches('/').strip_prefix("web/")?;
    let mut parts = rest.splitn(3, '/');
    let (exp, alg, file) = (parts.next()?, parts.next()?, parts.next()?);
    let file: Vec<String> = file.split('/').map(percent_decode).collect::<Option<_>>()?;
    let file = file.join("/");
    (!file.is_empty()).then_some((percent_decode(exp)?, percent_decode(alg)?, file))
}

/// Splits `/thumbnail/<exp>/<alg>` into its parts (percent-decoded).
pub fn parse_thumbnail_path(path: &str) -> Option<(String, String)> {
    let mut parts = path.trim_start_matches('/').split('/');
    if parts.next()? != "thumbnail" {
        return None;
    }
    let decode = |s: &str| percent_decode(s);
    let (exp, alg) = (decode(parts.next()?)?, decode(parts.next()?)?);
    parts.next().is_none().then_some((exp, alg))
}

fn percent_decode(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

pub fn handle<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let state = ctx.app_handle().state::<AppState>();
    if let Some((experiment, file)) = parse_docs_path(request.uri().path()) {
        // Images inside the experiment's own folder only.
        let path = match &*state.library.read().unwrap() {
            Ok(lib) => lib
                .experiment(&experiment)
                .filter(|_| is_image(&file) && simlab_core::manifest::is_inside(&file))
                .map(|e| e.dir.join(&file)),
            Err(_) => None,
        };
        return match path.and_then(|p| std::fs::read(&p).ok().map(|bytes| (p, bytes))) {
            Some((p, bytes)) => respond_source(mime_for(&p), bytes),
            None => respond(StatusCode::NOT_FOUND, "text/plain", b"no such image".to_vec()),
        };
    }
    if let Some((experiment, algorithm, file)) = parse_web_path(request.uri().path()) {
        // Listed files only (the manifest's own validation keeps them inside
        // the folder; `is_inside` checks again).
        let path = match &*state.library.read().unwrap() {
            Ok(lib) => lib
                .algorithm(&experiment, &algorithm)
                .filter(|a| a.manifest.as_ref().is_some_and(|m| m.files.contains(&file)))
                .filter(|_| simlab_core::manifest::is_inside(&file))
                .map(|a| a.dir.join(&file)),
            Err(_) => None,
        };
        return match path.and_then(|p| std::fs::read(&p).ok().map(|bytes| (p, bytes))) {
            Some((_, bytes)) if simlab_core::typescript::is_typescript(&file) => {
                let source = String::from_utf8_lossy(&bytes);
                let js = simlab_core::typescript::strip_types(&file, &source)
                    .unwrap_or_else(|error| simlab_core::typescript::failing_module(&error));
                respond_source("text/javascript; charset=utf-8", js.into_bytes())
            }
            Some((p, bytes)) => respond_source(mime_for(&p), bytes),
            None => respond(
                StatusCode::NOT_FOUND,
                "text/plain",
                b"not a file of this algorithm".to_vec(),
            ),
        };
    }
    let Some((experiment, algorithm)) = parse_thumbnail_path(request.uri().path()) else {
        return respond(StatusCode::NOT_FOUND, "text/plain", b"not found".to_vec());
    };
    let path = match &*state.library.read().unwrap() {
        Ok(lib) => lib.algorithm(&experiment, &algorithm).and_then(|a| a.thumbnail.clone()),
        Err(_) => None,
    };
    match path.and_then(|p| std::fs::read(&p).ok().map(|bytes| (p, bytes))) {
        Some((p, bytes)) => respond(StatusCode::OK, mime_for(&p), bytes),
        None => respond(StatusCode::NOT_FOUND, "text/plain", b"no thumbnail".to_vec()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_thumbnail_paths() {
        assert_eq!(
            parse_thumbnail_path("/thumbnail/water-rendering/gerstner%20waves"),
            Some(("water-rendering".into(), "gerstner waves".into()))
        );
        assert_eq!(parse_thumbnail_path("/thumbnail/a"), None);
        assert_eq!(parse_thumbnail_path("/thumbnail/a/b/c"), None);
        assert_eq!(parse_thumbnail_path("/source/a/b"), None);
        assert_eq!(parse_thumbnail_path("/thumbnail/%zz/b"), None);
    }

    #[test]
    fn parses_docs_paths() {
        assert_eq!(
            parse_docs_path("/docs/water/gerstner-waves/diagram%201.png"),
            Some(("water".into(), "gerstner-waves/diagram 1.png".into()))
        );
        assert_eq!(parse_docs_path("/docs/water/"), None);
        assert_eq!(parse_docs_path("/docs/water"), None);
        assert!(is_image("a/B.PNG") && is_image("x.svg") && !is_image("main.rs"));
    }

    #[test]
    fn parses_web_paths() {
        assert_eq!(
            parse_web_path("/web/water/ripples/src/main%20file.js"),
            Some(("water".into(), "ripples".into(), "src/main file.js".into()))
        );
        assert_eq!(parse_web_path("/web/water/ripples/"), None);
        assert_eq!(parse_web_path("/web/water"), None);
        assert_eq!(parse_web_path("/thumbnail/a/b"), None);
    }
}
