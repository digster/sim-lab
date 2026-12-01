//! The explainer `README.md` every experiment and algorithm folder has,
//! rendered as HTML for the interface's About views.
//!
//! GitHub-flavoured Markdown (tables, strikethrough, task lists, alerts).
//! Raw HTML in a README is shown as text, never interpreted, and links or
//! images with script-capable schemes (`javascript:`, `data:`, `vbscript:`)
//! are dropped, so the interface can insert the result as it is. Relative
//! links and images are left alone: the interface resolves them (another
//! algorithm's README opens that algorithm, a source file opens its tab,
//! an image is served from the folder).

use std::path::Path;

use pulldown_cmark::{CowStr, Event, Options, Parser, Tag, html};

/// The explainer's file name.
pub const README: &str = "README.md";

/// READMEs bigger than this are not rendered.
pub const MAX_README_BYTES: u64 = 512 * 1024;

/// Whether a URL could run script when followed or loaded.
fn unsafe_url(url: &str) -> bool {
    let scheme = url
        .trim_start()
        .split(':')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    url.contains(':') && matches!(scheme.trim(), "javascript" | "data" | "vbscript")
}

/// Markdown as HTML that is safe to insert into the page.
pub fn render(markdown: &str) -> String {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_GFM;
    let events = Parser::new_ext(markdown, options).map(|event| match event {
        // Raw HTML is shown, not interpreted.
        Event::Html(text) | Event::InlineHtml(text) => Event::Text(text),
        Event::Start(Tag::Link {
            link_type,
            dest_url,
            title,
            id,
        }) if unsafe_url(&dest_url) => Event::Start(Tag::Link {
            link_type,
            dest_url: CowStr::Borrowed(""),
            title,
            id,
        }),
        Event::Start(Tag::Image {
            link_type,
            dest_url,
            title,
            id,
        }) if unsafe_url(&dest_url) => Event::Start(Tag::Image {
            link_type,
            dest_url: CowStr::Borrowed(""),
            title,
            id,
        }),
        other => other,
    });
    let mut out = String::with_capacity(markdown.len() * 3 / 2);
    html::push_html(&mut out, events);
    out
}

/// The rendered `README.md` in `dir`, if there is one (and it is readable
/// text of a sensible size).
pub fn read(dir: &Path) -> Option<String> {
    let path = dir.join(README);
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > MAX_README_BYTES {
        return None;
    }
    let text = std::fs::read_to_string(&path).ok()?;
    Some(render(&text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_github_flavoured_markdown() {
        let html = render(
            "# Title\n\nSome `code` and **bold**.\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\n```glsl\nvoid main() {}\n```\n",
        );
        assert!(html.contains("<h1>Title</h1>"), "{html}");
        assert!(
            html.contains("<code>code</code>") && html.contains("<strong>bold</strong>"),
            "{html}"
        );
        assert!(html.contains("<table>") && html.contains("<td>1</td>"), "{html}");
        assert!(html.contains("type=\"checkbox\""), "{html}");
        assert!(
            html.contains("<pre><code class=\"language-glsl\">void main() {}"),
            "{html}"
        );
    }

    #[test]
    fn raw_html_is_shown_not_run() {
        let html = render("Hi <script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n");
        assert!(!html.contains("<script>") && html.contains("&lt;script&gt;"), "{html}");
        assert!(!html.contains("<img src=x"), "{html}");
    }

    #[test]
    fn script_urls_are_dropped_and_relative_links_kept() {
        let html = render(
            "[bad](javascript:alert(1)) [also](  JavaScript:x) ![img](data:text/html,x) [ok](../gerstner-waves/README.md) [web](https://example.com)",
        );
        assert!(!html.to_lowercase().contains("javascript:"), "{html}");
        assert!(!html.contains("data:text"), "{html}");
        assert!(html.contains("href=\"../gerstner-waves/README.md\""), "{html}");
        assert!(html.contains("href=\"https://example.com\""), "{html}");
    }

    #[test]
    fn reads_the_folders_readme() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read(dir.path()), None);
        std::fs::write(dir.path().join(README), "# Waves\n").unwrap();
        assert_eq!(read(dir.path()).as_deref(), Some("<h1>Waves</h1>\n"));
    }
}
