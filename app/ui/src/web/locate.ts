// Turning a sketch error's stack into "file:line:column" in the sketch's
// own files, the way shader and build errors are reported. TypeScript files
// are served as generated JavaScript, so their positions are mapped back
// through the file's inline source map (see sourcemap.ts).

import { inlineSourceMap, originalPosition } from "./sourcemap";

export interface Entry {
  url: string;
  name: string;
}

export interface Frame {
  /** The module's URL, as in the stack. */
  url: string;
  /** Its path in the sketch's folder. */
  file: string;
  line: number;
  column: number;
}

/**
 * The experiment's shared folder for a sketch folder URL: imports of
 * `../shared/grid.ts` from `.../<experiment>/<algorithm>/` load from
 * `.../<experiment>/shared/`. Empty when `base` is not a folder URL.
 */
export function sharedBase(base: string): string {
  return /[^/]+\/$/.test(base) ? base.replace(/[^/]+\/$/, "shared/") : "";
}

/**
 * The first stack frame inside the sketch's files: its folder, or the
 * experiment's shared folder (named `../shared/<file>`, as the manifest lists
 * it). `base` is the folder's URL (ending in `/`); `entry` names the entry
 * module, for sketches loaded from a single URL (a blob in the browser) that
 * has no folder.
 */
export function locateFrame(stack: string | undefined, base: string, entry: Entry): Frame | null {
  const shared = sharedBase(base);
  if (!stack) return null;
  for (const text of stack.split("\n")) {
    // WebKit: "draw@lab://localhost/web/w/r/main.js:12:5"; Chrome:
    // "    at draw (blob:http://localhost:5173/uuid:12:5)".
    const match = /((?:[a-z][a-z0-9+.-]*:)[^\s()@]*?):(\d+):(\d+)\)?\s*$/i.exec(text);
    if (!match) continue;
    const [, url = "", row = "0", column = "0"] = match;
    const position = { url, line: Number(row), column: Number(column) };
    // Engines differ on keeping a URL's #fragment in stacks.
    const bare = (u: string) => u.split("#")[0];
    if (bare(url) === bare(entry.url)) return { ...position, file: entry.name };
    if (base && url.startsWith(base))
      return { ...position, file: decodeURIComponent(url.slice(base.length)) };
    if (shared && url.startsWith(shared))
      return { ...position, file: `../shared/${decodeURIComponent(url.slice(shared.length))}` };
  }
  return null;
}

/** The first frame in the sketch's files, as `file:line:column`. */
export function locate(stack: string | undefined, base: string, entry: Entry): string | null {
  const frame = locateFrame(stack, base, entry);
  return frame ? `${frame.file}:${frame.line}:${frame.column}` : null;
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** "TypeError: x is not a function" (plain errors without the name). */
function message(err: Error): string {
  return `${err.name === "Error" ? "" : `${err.name}: `}${err.message}`;
}

/** `message` with the sketch location in front, when there is one. */
export function describeError(error: unknown, base: string, entry: Entry): string {
  const err = asError(error);
  // A TypeScript file that did not compile: the core already says where.
  if (err.name === "SketchCompileError") return err.message;
  const where = locate(err.stack, base, entry);
  return where ? `${where}: ${message(err)}` : message(err);
}

const isTypeScript = (file: string) => /\.m?ts$/i.test(file) && !/\.d\.ts$/i.test(file);

/**
 * [`describeError`], with a TypeScript file's position mapped back to its
 * source. `load` fetches a module's served code (to read its source map).
 */
export async function describeErrorMapped(
  error: unknown,
  base: string,
  entry: Entry,
  load: (url: string) => Promise<string>,
): Promise<string> {
  const err = asError(error);
  const frame = err.name === "SketchCompileError" ? null : locateFrame(err.stack, base, entry);
  if (frame && isTypeScript(frame.file)) {
    try {
      const map = inlineSourceMap(await load(frame.url));
      const original = map && originalPosition(map, frame.line, frame.column);
      if (original) return `${frame.file}:${original.line}:${original.column}: ${message(err)}`;
    } catch {
      // Fall back to the generated position.
    }
  }
  return describeError(err, base, entry);
}
