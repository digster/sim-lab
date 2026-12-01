//! `lab://` URLs the interface loads images from.
//!
//! `lab://localhost/thumbnail/<experiment>/<algorithm>?v=<version>` serves
//! that algorithm's thumbnail. Only files the library knows about are
//! served, so a URL cannot reach anything else on disk.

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
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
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
    let Some((experiment, algorithm)) = parse_thumbnail_path(request.uri().path()) else {
        return respond(StatusCode::NOT_FOUND, "text/plain", b"not found".to_vec());
    };
    let state = ctx.app_handle().state::<AppState>();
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
}
