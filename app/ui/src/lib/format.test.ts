import { describe, expect, it } from "vitest";
import type { ParamSpec } from "../core/bindings/ParamSpec";
import { defaultParams, formatParam, languageName, runtimeLabel } from "./format";

describe("format", () => {
  it("names languages and runtimes", () => {
    expect(languageName("glsl")).toBe("GLSL");
    expect(languageName("cpp")).toBe("C++");
    expect(languageName("zig")).toBe("zig");
    expect(runtimeLabel("shader")).toBe("Runs on the GPU");
    expect(runtimeLabel(undefined)).toBe("Not runnable");
  });

  it("formats params by type and step", () => {
    const f: ParamSpec = { type: "float", name: "s", min: 0, max: 1, default: 0.5 };
    expect(formatParam(f, 0.123)).toBe("0.12");
    expect(formatParam({ ...f, step: 1, max: 60 }, 24)).toBe("24");
    expect(formatParam({ type: "int", name: "n", min: 0, max: 9, default: 3 }, 4.6)).toBe("5");
    expect(formatParam({ type: "bool", name: "b", default: true }, undefined)).toBe("On");
  });

  it("collects defaults", () => {
    const specs: ParamSpec[] = [
      { type: "float", name: "a", min: 0, max: 1, default: 0.25 },
      { type: "color", name: "c", default: "#112233" },
    ];
    expect(defaultParams(specs)).toEqual({ a: 0.25, c: "#112233" });
  });
});
