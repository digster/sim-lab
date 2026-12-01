// Turning a sketch error's stack into "file:line:column" in the sketch's
// own files, the way shader and build errors are reported.

/**
 * The first stack frame inside the sketch's folder, as `file:line:column`
 * relative to it. `base` is the folder's URL (ending in `/`); `entry` names
 * the entry module, for sketches loaded from a single URL (a blob in the
 * browser) that has no folder.
 */
export function locate(
  stack: string | undefined,
  base: string,
  entry: { url: string; name: string },
): string | null {
  if (!stack) return null;
  for (const line of stack.split("\n")) {
    // WebKit: "draw@lab://localhost/web/w/r/main.js:12:5"; Chrome:
    // "    at draw (blob:http://localhost:5173/uuid:12:5)".
    const match = /((?:[a-z][a-z0-9+.-]*:)[^\s()@]*?):(\d+):(\d+)\)?\s*$/i.exec(line);
    if (!match) continue;
    const [, url = "", row, column] = match;
    // Engines differ on keeping a URL's #fragment in stacks.
    const bare = (u: string) => u.split("#")[0];
    if (bare(url) === bare(entry.url)) return `${entry.name}:${row}:${column}`;
    if (base && url.startsWith(base)) return `${decodeURIComponent(url.slice(base.length))}:${row}:${column}`;
  }
  return null;
}

/** `message` with the sketch location in front, when there is one. */
export function describeError(error: unknown, base: string, entry: { url: string; name: string }): string {
  const err = error instanceof Error ? error : new Error(String(error));
  const where = locate(err.stack, base, entry);
  const message = `${err.name === "Error" ? "" : `${err.name}: `}${err.message}`;
  return where ? `${where}: ${message}` : message;
}
