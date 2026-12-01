// Mapping a position in generated JavaScript back to its TypeScript source.
//
// TypeScript sketches are served as JavaScript with an inline source map
// (the core strips their types, and the output is reformatted). Engines do
// not apply source maps to `Error.stack`, so the sketch worker does it
// itself to report errors at the right line of the `.ts` file.

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** One mapping: generated column, source index, original line and column (0-based). */
export type Segment = [number, number, number, number];

/** Decodes a source map's `mappings` (Base64 VLQ) into segments per generated line. */
export function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = [];
  let source = 0;
  let line = 0;
  let column = 0;
  for (const text of mappings.split(";")) {
    const segments: Segment[] = [];
    let generated = 0;
    for (const part of text.split(",")) {
      if (!part) continue;
      const values: number[] = [];
      let value = 0;
      let shift = 0;
      for (const char of part) {
        const digit = BASE64.indexOf(char);
        if (digit < 0) throw new Error(`bad source map character ${char}`);
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          values.push(value & 1 ? -(value >>> 1) : value >>> 1);
          value = 0;
          shift = 0;
        }
      }
      generated += values[0] ?? 0;
      // Segments without a source position map nothing.
      if (values.length < 4) continue;
      source += values[1] ?? 0;
      line += values[2] ?? 0;
      column += values[3] ?? 0;
      segments.push([generated, source, line, column]);
    }
    lines.push(segments);
  }
  return lines;
}

export interface SourceMap {
  sources: string[];
  mappings: string;
}

/**
 * The original position (1-based line and column) of generated `line` and
 * `column` (1-based, as in stack traces): the last mapping at or before it
 * on that line.
 */
export function originalPosition(
  map: SourceMap,
  line: number,
  column: number,
): { source: string; line: number; column: number } | null {
  const segments = decodeMappings(map.mappings)[line - 1];
  if (!segments?.length) return null;
  let best: Segment | undefined;
  for (const segment of segments) {
    if (segment[0] <= column - 1) best = segment;
    else break;
  }
  best ??= segments[0];
  if (!best) return null;
  return { source: map.sources[best[1]] ?? "", line: best[2] + 1, column: best[3] + 1 };
}

/** The inline source map at the end of `code`, if it has one. */
export function inlineSourceMap(code: string): SourceMap | null {
  const match =
    /\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)\s*$/.exec(
      code,
    );
  if (!match?.[1]) return null;
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0)));
    return JSON.parse(json) as SourceMap;
  } catch {
    return null;
  }
}
