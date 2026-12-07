import { describe, expect, it } from "vitest";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import type { FolderSummary } from "../core/bindings/FolderSummary";
import { allTags, experimentMatches, folderMatches, search } from "./search";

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

describe("gallery folders", () => {
  const tyres: ExperimentSummary = {
    id: "tyres",
    title: "Tyre Models",
    description: "Grip.",
    tags: ["cars"],
    algorithmCount: 1,
    issues: [],
    folder: { id: "cars", title: "Cars" },
  };
  const cars: FolderSummary = {
    id: "cars",
    title: "Cars",
    description: "How a car grips and turns.",
    experiments: ["tyres"],
    covers: [],
    issues: [],
  };
  const all = [water, particles, tyres];
  const tyreAlgorithms = [...algorithms, algorithm("tyres", "brush", "Brush Model", "typescript", ["cars"])];

  it("browsing shows every folder and only the experiments in none", () => {
    const results = search(all, tyreAlgorithms, "", null, [cars]);
    expect(results.active).toBe(false);
    expect(results.folders).toEqual([cars]);
    expect(results.experiments.map((e) => e.id)).toEqual(["water", "particles"]);
  });

  it("an experiment whose folder is not listed is shown on its own, not lost", () => {
    expect(search(all, tyreAlgorithms, "", null, []).experiments.map((e) => e.id)).toEqual([
      "water",
      "particles",
      "tyres",
    ]);
  });

  it("searching looks inside folders and lists folders that match by their own text", () => {
    const byTitle = search(all, tyreAlgorithms, "car", null, [cars]);
    expect(byTitle.active).toBe(true);
    expect(byTitle.folders).toEqual([cars]);
    expect(byTitle.experiments.map((e) => e.id)).toEqual(["tyres"]);

    // "brush" is inside the folder, not in its title: the experiment and
    // its algorithm are found, the folder is not listed.
    const inside = search(all, tyreAlgorithms, "brush", null, [cars]);
    expect(inside.folders).toEqual([]);
    expect(inside.experiments.map((e) => e.id)).toEqual(["tyres"]);
    expect(inside.algorithms.map((a) => a.id)).toEqual(["brush"]);

    expect(folderMatches(cars, "GRIPS")).toBe(true);
    expect(folderMatches(cars, "  ")).toBe(false);
  });

  it("a tag filter shows matching experiments wherever they are, and no folders", () => {
    const tagged = search(all, tyreAlgorithms, "", "cars", [cars]);
    expect(tagged.active).toBe(true);
    expect(tagged.folders).toEqual([]);
    expect(tagged.experiments.map((e) => e.id)).toEqual(["tyres"]);
    expect(search(all, tyreAlgorithms, "cars", "cars", [cars]).folders).toEqual([]);
  });
});
