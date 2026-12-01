// An experiment's or algorithm's README, rendered by the core (HTML that is
// safe to insert: raw HTML in the Markdown is shown as text).
//
// Links work as they do on GitHub, but inside the app: another README opens
// that experiment or algorithm, a source file opens its tab (the caller
// decides), web links open in the browser. Relative images are served from
// the experiment's folder.

import { useMemo } from "react";
import { useCore } from "../core";
import { type ReadmeLink, resolvePath, resolveReadmeLink } from "../lib/readmeLinks";

export function Readme({
  html,
  base,
  onLink,
  className = "",
}: {
  html: string;
  /** The README's folder from the library root: [experiment] or [experiment, algorithm]. */
  base: string[];
  /** Navigation for links inside the library (web links are handled here). */
  onLink: (link: ReadmeLink) => void;
  className?: string;
}) {
  const core = useCore();
  // Callers build `base` inline; its contents are what matter (ids are
  // folder names, so they never contain "/").
  const folder = base.join("/");
  // Point relative images at the experiment's folder. A <template> parses
  // without loading anything, so no request goes to the wrong place first.
  const prepared = useMemo(() => {
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const img of template.content.querySelectorAll("img")) {
      const parts = resolvePath(img.getAttribute("src") ?? "", folder ? folder.split("/") : []);
      if (parts && parts.length > 1) {
        const [experiment = "", ...path] = parts;
        img.setAttribute("src", core.docsUrl(experiment, path.join("/")));
      }
      img.setAttribute("loading", "lazy");
    }
    return template.innerHTML;
  }, [html, folder, core]);

  const follow = (event: React.MouseEvent) => {
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    event.preventDefault();
    const link = resolveReadmeLink(anchor.getAttribute("href") ?? "", base);
    if (link.kind === "external") void core.openExternal(link.url);
    else if (link.kind !== "none") onLink(link);
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: clicks come from the links inside, which take Enter themselves.
    // biome-ignore lint/a11y/noStaticElementInteractions: see above; the container only routes its links' clicks.
    <div
      className={`readme ${className}`}
      onClick={follow}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the core renders it and neutralises raw HTML and script URLs.
      dangerouslySetInnerHTML={{ __html: prepared }}
    />
  );
}
