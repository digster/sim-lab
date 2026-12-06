import { describe, expect, it } from "vitest";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { allTags, experimentMatches, search } from "./search";

const water: ExperimentSummary = {
  id: "water",
  title: "Water Rendering",
  description: "Ways to shade a water surface.",
  tags: ["graphics"],
  algorithmCount: 2,
  issues: [],
};
const particles: ExperimentSummary = {
  id: "particles",
  title: "Particle Systems",
  description: "Flocks.",
  tags: [],
  algorithmCount: 1,
  issues: [],
};

function algorithm(
  experimentId: string,
  id: string,
  title: string,
  language: string,
  tags: string[],
): AlgorithmSummary {
  return {
    id,
    experimentId,
    title,
    description: "",
    language,
    tags,
    runnable: true,
    missingTools: [],
    issues: [],
  };
}

const algorithms = [
  algorithm("water", "fft", "FFT Ocean", "python", ["simulation", "water"]),
  algorithm("water", "gerstner", "Gerstner Waves", "glsl", ["water"]),
  algorithm("particles", "boids", "Boids", "cpp", []),
];

describe("gallery search", () => {
  it("matches an experiment's title, description and tags, case-insensitively", () => {
    expect(experimentMatches(water, [], "", null)).toBe(true);
    expect(experimentMatches(water, [], "WATER", null)).toBe(true);
    expect(experimentMatches(water, [], "shade", null)).toBe(true);
    expect(experimentMatches(water, [], "graph", null)).toBe(true);
    expect(experimentMatches(water, [], "smoke", null)).toBe(false);
  });

  it("finds experiments through their algorithms, and lists those algorithms", () => {
    const results = search([water, particles], algorithms, "gerstner", null);
    expect(results.experiments.map((e) => e.id)).toEqual(["water"]);
    expect(results.algorithms.map((a) => a.id)).toEqual(["gerstner"]);
  });

  it("matches languages by id and by name", () => {
    expect(search([water, particles], algorithms, "c++", null).algorithms.map((a) => a.id)).toEqual([
      "boids",
    ]);
    expect(search([water, particles], algorithms, "Python", null).experiments.map((e) => e.id)).toEqual([
      "water",
    ]);
  });

  it("filters by tags at both levels", () => {
    expect(search([water, particles], algorithms, "", "graphics").experiments.map((e) => e.id)).toEqual([
      "water",
    ]);
    const simulation = search([water, particles], algorithms, "", "simulation");
    expect(simulation.experiments.map((e) => e.id)).toEqual(["water"]);
    expect(simulation.algorithms.map((a) => a.id)).toEqual(["fft"]);
  });

  it("lists algorithms only while searching", () => {
    expect(search([water, particles], algorithms, "", null).algorithms).toEqual([]);
    expect(search([water, particles], algorithms, "  ", null).algorithms).toEqual([]);
  });

  it("collects tags from experiments and algorithms", () => {
    expect(allTags([water, particles], algorithms)).toEqual(["graphics", "simulation", "water"]);
  });

  it("sorts tags alphabetically whatever their case, numbers by value", () => {
    const tagged = (tags: string[]) => [{ ...particles, tags }];
    expect(allTags(tagged(["fluid", "FFT", "2D", "C", "cloth", "10D", "Eller"]), [])).toEqual([
      "2D",
      "10D",
      "C",
      "cloth",
      "Eller",
      "FFT",
      "fluid",
    ]);
  });

  it("treats tags that differ only in case as one, spelled as most of them are", () => {
    const fftOcean = algorithm("water", "fft", "FFT Ocean", "python", ["fft"]);
    const particleMesh = algorithm("particles", "pm", "Particle-Mesh", "python", ["FFT"]);
    const spectral = algorithm("particles", "spectral", "Spectral", "python", ["FFT"]);
    expect(allTags([], [fftOcean, particleMesh, spectral])).toEqual(["FFT"]);

    // The one chip filters all three, at both levels.
    const results = search([water, particles], [fftOcean, particleMesh, spectral], "", "FFT");
    expect(results.algorithms.map((a) => a.id)).toEqual(["fft", "pm", "spectral"]);
    expect(results.experiments.map((e) => e.id)).toEqual(["water", "particles"]);
    expect(experimentMatches(water, [], "", "GRAPHICS")).toBe(true);
  });
});
