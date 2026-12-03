// Where a link or image in a README points.
//
// READMEs link the way they would on GitHub: relative paths between
// folders (`../gerstner-waves/README.md`, `src/main.rs`) and web links. In
// the app, a relative path is resolved against the README's folder (as
// path segments from the library root: `[experiment]` or `[experiment,
// algorithm]`) and becomes navigation: another README opens that
// experiment or algorithm, a source file opens its tab.

export type ReadmeLink =
  | { kind: "external"; url: string }
  | { kind: "experiment"; experimentId: string }
  | { kind: "algorithm"; experimentId: string; algorithmId: string; file?: string }
  | { kind: "none" };

/** `path` (relative, with `..`) from folder `base`, as segments from the library root; null when it leaves the library or is not relative. */
export function resolvePath(path: string, base: string[]): string[] | null {
  const trimmed = path.trim();
  if (!trimmed || trimmed.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
  const bare = trimmed.split(/[?#]/)[0] ?? "";
  if (!bare) return null;
  const parts = [...base];
  let decoded: string;
  try {
    decoded = decodeURIComponent(bare);
  } catch {
    return null;
  }
  for (const segment of decoded.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return parts;
}

/** What following `href` in the README in folder `base` should do. */
export function resolveReadmeLink(href: string, base: string[]): ReadmeLink {
  const trimmed = href.trim();
  if (/^https?:\/\//i.test(trimmed)) return { kind: "external", url: trimmed };
  const parts = resolvePath(trimmed, base);
  if (!parts || parts.length === 0) return { kind: "none" };
  const [experimentId = "", second, ...rest] = parts;
  // The experiment's own folder or README.
  if (second === undefined || (second === "README.md" && rest.length === 0))
    return { kind: "experiment", experimentId };
  // A file in the experiment's shared folder, from an algorithm's README:
  // the algorithm lists it as `../shared/<file>` and opens its tab.
  const file = rest.join("/");
  if (second === "shared" && file) {
    const [baseExperiment, baseAlgorithm] = base;
    return baseAlgorithm !== undefined && baseExperiment === experimentId
      ? { kind: "algorithm", experimentId, algorithmId: baseAlgorithm, file: `../shared/${file}` }
      : { kind: "none" };
  }
  // An algorithm's folder or README, or one of its files.
  if (!file || file === "README.md") return { kind: "algorithm", experimentId, algorithmId: second };
  return { kind: "algorithm", experimentId, algorithmId: second, file };
}
