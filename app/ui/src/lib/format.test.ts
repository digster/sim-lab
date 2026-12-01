import { describe, expect, it } from "vitest";
import type { ParamSpec } from "../core/bindings/ParamSpec";
import {
  defaultParams,
  formatDuration,
  formatParam,
  keepParams,
  languageName,
  runtimeLabel,
  slugify,
} from "./format";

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

describe("editing helpers", () => {
  const specs: ParamSpec[] = [
    { type: "float", name: "speed", label: "Speed", min: 0, max: 4, default: 1 },
    { type: "bool", name: "foam", label: "Foam", default: true },
    { type: "color", name: "deep", label: "Deep", default: "#000000" },
  ];

  it("keeps values across manifest changes, by name and kind", () => {
    const kept = keepParams(specs, { speed: 2.5, foam: 3, gone: 1 });
    // speed kept; foam was a number but is now a bool: default; new deep: default; gone dropped.
    expect(kept).toEqual({ speed: 2.5, foam: true, deep: "#000000" });
  });

  it("formats recording time", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(7.9)).toBe("0:07");
    expect(formatDuration(125)).toBe("2:05");
    expect(formatDuration(-3)).toBe("0:00");
  });

  it("makes folder names like the core's scaffold", () => {
    expect(slugify("  Gerstner Waves! ")).toBe("gerstner-waves");
    expect(slugify("FFT/Ocean (CPU)")).toBe("fft-ocean-cpu");
    expect(slugify("???")).toBe("");
  });
});
