import { describe, expect, it } from "vitest";
import { resolvePath, resolveReadmeLink } from "./readmeLinks";

const experiment = ["water-rendering"];
const algorithm = ["water-rendering", "gerstner-waves"];

describe("README links", () => {
  it("opens web links outside the app", () => {
    expect(resolveReadmeLink("https://example.com/a", algorithm)).toEqual({
      kind: "external",
      url: "https://example.com/a",
    });
  });

  it("turns another README into navigation", () => {
    expect(resolveReadmeLink("sum-of-sines/README.md", experiment)).toEqual({
      kind: "algorithm",
      experimentId: "water-rendering",
      algorithmId: "sum-of-sines",
    });
    expect(resolveReadmeLink("../sum-of-sines/README.md", algorithm)).toMatchObject({
      algorithmId: "sum-of-sines",
    });
    expect(resolveReadmeLink("../README.md", algorithm)).toEqual({
      kind: "experiment",
      experimentId: "water-rendering",
    });
    expect(resolveReadmeLink("../", algorithm)).toEqual({
      kind: "experiment",
      experimentId: "water-rendering",
    });
    expect(resolveReadmeLink("../../other/README.md", algorithm)).toEqual({
      kind: "experiment",
      experimentId: "other",
    });
  });

  it("turns a source file into its tab", () => {
    expect(resolveReadmeLink("water.vert", algorithm)).toEqual({
      kind: "algorithm",
      experimentId: "water-rendering",
      algorithmId: "gerstner-waves",
      file: "water.vert",
    });
    expect(resolveReadmeLink("./src/main.rs#L10", algorithm)).toMatchObject({ file: "src/main.rs" });
    expect(resolveReadmeLink("../fft-ocean/main.py", algorithm)).toMatchObject({
      algorithmId: "fft-ocean",
      file: "main.py",
    });
  });

  it("opens a shared file as the algorithm's own tab", () => {
    expect(resolveReadmeLink("../shared/scene.glsl", algorithm)).toEqual({
      kind: "algorithm",
      experimentId: "water-rendering",
      algorithmId: "gerstner-waves",
      file: "../shared/scene.glsl",
    });
    // From the experiment's README there is no algorithm to open it in.
    expect(resolveReadmeLink("shared/scene.glsl", ["water-rendering"])).toEqual({ kind: "none" });
  });

  it("ignores what it cannot follow", () => {
    expect(resolveReadmeLink("../../../docs/web-runtime.md", algorithm)).toEqual({ kind: "none" });
    expect(resolveReadmeLink("/etc/passwd", algorithm)).toEqual({ kind: "none" });
    expect(resolveReadmeLink("mailto:a@b.c", algorithm)).toEqual({ kind: "none" });
    expect(resolveReadmeLink("", algorithm)).toEqual({ kind: "none" });
    expect(resolveReadmeLink("#how-it-works", algorithm)).toEqual({ kind: "none" });
  });

  it("resolves image paths inside the library", () => {
    expect(resolvePath("diagram.png", algorithm)).toEqual([
      "water-rendering",
      "gerstner-waves",
      "diagram.png",
    ]);
    expect(resolvePath("../shared/sky%20map.png", algorithm)).toEqual([
      "water-rendering",
      "shared",
      "sky map.png",
    ]);
    expect(resolvePath("https://x/y.png", algorithm)).toBeNull();
  });
});
