import { describe, expect, it } from "vitest";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { matches } from "./GalleryScreen";

const water: ExperimentSummary = {
  id: "water",
  title: "Water Rendering",
  description: "Ways to shade a water surface.",
  tags: ["graphics"],
  algorithmCount: 2,
  issues: [],
};

describe("gallery matching", () => {
  it("matches title, description and tags, case-insensitively", () => {
    expect(matches(water, "", null)).toBe(true);
    expect(matches(water, "WATER", null)).toBe(true);
    expect(matches(water, "shade", null)).toBe(true);
    expect(matches(water, "graph", null)).toBe(true);
    expect(matches(water, "smoke", null)).toBe(false);
  });

  it("requires the selected tag", () => {
    expect(matches(water, "", "graphics")).toBe(true);
    expect(matches(water, "", "simulation")).toBe(false);
  });
});
