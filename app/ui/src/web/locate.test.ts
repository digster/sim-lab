import { describe, expect, it } from "vitest";
import { describeError, locate } from "./locate";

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
