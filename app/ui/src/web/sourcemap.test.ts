// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeMappings, inlineSourceMap, originalPosition } from "./sourcemap";
import { SERVED } from "./sourcemap.test-data";

describe("source maps for TypeScript sketches", () => {
  it("finds the inline map", () => {
    expect(inlineSourceMap(SERVED)?.sources).toEqual(["main.ts"]);
    expect(inlineSourceMap("export const a = 1;\n")).toBeNull();
  });

  it("maps generated positions back to the TypeScript lines", () => {
    const map = inlineSourceMap(SERVED);
    if (!map) throw new Error("no map");
    expect(originalPosition(map, 1, 1)).toMatchObject({ source: "main.ts", line: 3 });
    expect(originalPosition(map, 2, 2)).toMatchObject({ line: 4 });
    // The failing call: `lab.boom(p.x)` on generated line 4 is line 6.
    expect(originalPosition(map, 4, 6)?.line).toBe(6);
    expect(originalPosition(map, 40, 1)).toBeNull();
  });

  it("decodes VLQ segments", () => {
    // "AAAA" is all zeros; "AACA" moves one original line down; "gBAAgB" adds 16 to columns.
    expect(decodeMappings("AAAA,EAAE;AACA")).toEqual([
      [
        [0, 0, 0, 0],
        [2, 0, 0, 2],
      ],
      [[0, 0, 1, 2]],
    ]);
    expect(decodeMappings("gBAAgB")).toEqual([[[16, 0, 0, 16]]]);
  });
});
