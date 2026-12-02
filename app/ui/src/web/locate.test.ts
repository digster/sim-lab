// @vitest-environment node
import { describe, expect, it } from "vitest";
import { describeError, describeErrorMapped, locate, sharedBase } from "./locate";
import { SERVED } from "./sourcemap.test-data";

const base = "lab://localhost/web/water/ripples/";
const entry = { url: `${base}main.js`, name: "main.js" };

describe("sketch error locations", () => {
  it("reads WebKit stacks, relative to the sketch folder", () => {
    const stack = `step@${base}src/sim.js:12:5\ndraw@${base}main.js:40:3\nframe@http://localhost:5173/src/web/sketch-worker.ts:90:7`;
    expect(locate(stack, base, entry)).toBe("src/sim.js:12:5");
  });

  it("reads Chrome stacks, and blob entries by name", () => {
    const blob = { url: "blob:http://localhost:5173/1234-abcd#main.js", name: "main.js" };
    const stack =
      "Error: boom\n    at draw (blob:http://localhost:5173/1234-abcd:7:11)\n    at frame (http://x/y.ts:1:1)";
    expect(locate(stack, "", blob)).toBe("main.js:7:11");
  });

  it("names errors in the experiment's shared files as the manifest lists them", () => {
    const shared = "lab://localhost/web/water/shared/";
    const stack = `step@${shared}grid.js:8:3\ndraw@${base}main.js:40:3`;
    expect(locate(stack, base, entry)).toBe("../shared/grid.js:8:3");
    expect(sharedBase(base)).toBe(shared);
    expect(sharedBase("")).toBe("");
  });

  it("finds nothing outside the sketch", () => {
    expect(locate("frame@http://localhost:5173/src/web/sketch-worker.ts:90:7", base, entry)).toBeNull();
    expect(locate(undefined, base, entry)).toBeNull();
  });

  it("puts the location in front of the message", () => {
    const error = new TypeError("x is not a function");
    error.stack = `draw@${base}main.js:3:9`;
    expect(describeError(error, base, entry)).toBe("main.js:3:9: TypeError: x is not a function");
    expect(describeError("plain", base, entry)).toBe("plain");
  });
});

describe("TypeScript errors", () => {
  it("passes compile errors through as they are", () => {
    const error = new SyntaxError("src/sim.ts:2:17: Unexpected token");
    error.name = "SketchCompileError";
    error.stack = `@${base}src/sim.ts:3:7`;
    expect(describeError(error, base, entry)).toBe("src/sim.ts:2:17: Unexpected token");
  });

  it("maps runtime positions in .ts files through their source map", async () => {
    const tsEntry = { url: `${base}main.ts`, name: "main.ts" };
    const error = new TypeError("lab.boom is not a function");
    error.stack = `draw@${base}main.ts:4:6`;
    // A file whose generated line 4 is line 6 of the TypeScript.
    const message = await describeErrorMapped(error, base, tsEntry, async () => SERVED);
    expect(message).toBe("main.ts:6:16: TypeError: lab.boom is not a function");
    // Without a map, the generated position.
    const plain = await describeErrorMapped(error, base, tsEntry, async () => "no map");
    expect(plain).toBe("main.ts:4:6: TypeError: lab.boom is not a function");
  });
});
