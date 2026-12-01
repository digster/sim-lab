// An in-memory core for running the interface in a plain browser (`pnpm dev`)
// and for the Playwright tests. It mirrors the real core's behaviour at the
// level the interface can see: the same data shapes, console lines and
// status events, and errors for broken manifests. It records every call on
// `window.__simlabMock` so tests can check what the interface sent.

import type { CoreApi, ParamValues } from "./api";
import type { AlgorithmDetail } from "./bindings/AlgorithmDetail";
import type { AlgorithmSummary } from "./bindings/AlgorithmSummary";
import type { ConsoleLine } from "./bindings/ConsoleLine";
import type { ExperimentSummary } from "./bindings/ExperimentSummary";
import type { OutputStatus } from "./bindings/OutputStatus";
import type { ParamSpec } from "./bindings/ParamSpec";
import type { SourceFile } from "./bindings/SourceFile";

interface MockAlgorithm {
  summary: Omit<AlgorithmSummary, "experimentId">;
  files: SourceFile[];
  params: ParamSpec[];
}

interface MockExperiment {
  summary: ExperimentSummary;
  algorithms: MockAlgorithm[];
}

export interface MockRecord {
  calls: { name: string; args: unknown[] }[];
  paneRect: unknown;
}

declare global {
  interface Window {
    __simlabMock?: MockRecord;
  }
}

const GERSTNER_VERT = `// Gerstner waves: a sum of trochoidal waves.
layout(location = 0) out vec3 vWorld;

const float G = 9.81;

vec3 gerstner(vec2 p, vec2 d, float steep, float len) {
    float k = 6.2831853 / len;      // wave number
    float c = sqrt(G / k);          // phase speed
    float a = steep / k;            // amplitude
    float f = k * (dot(d, p) - c * iTime);
    return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
}

void main() {
    vec2 p = position.xz;
    vec3 o = gerstner(p, vec2(0.96, 0.29), steepness, wavelength);
    vWorld = position + o;
    gl_Position = viewProjection * vec4(vWorld, 1.0);
}
`;

const GERSTNER_FRAG = `layout(location = 0) in vec3 vWorld;

void main() {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float light = clamp(dot(n, normalize(vec3(0.3, 1.0, 0.2))), 0.0, 1.0);
    fragColor = vec4(mix(deep, vec3(0.6, 0.85, 1.0), light), 1.0);
}
`;

const SINES_FRAG = `void main() {
    vec2 uv = fragCoord / iResolution.xy;
    float h = 0.0;
    for (int i = 0; i < waves; i++) {
        float k = float(i + 1);
        h += sin(uv.x * 6.0 * k + iTime * speed * k) / k;
    }
    fragColor = vec4(deep + amplitude * h * 0.2, 1.0);
}
`;

const FFT_MAIN = `"""FFT ocean: a Phillips spectrum, evolved and inverse-transformed each frame."""
import numpy as np
import simlab

lab = simlab.connect()
for frame in lab.frames():
    heights = np.fft.ifft2(spectrum(frame.time)).real
    frame.write(shade(heights))
`;

const toml = (body: string) => body.trim();

function svgThumb(a: string, b: string, c: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><path d="M0 120 C 60 96, 100 140, 160 118 S 260 96, 320 116 V200 H0 Z" fill="${c}" opacity="0.7"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const THUMBS: Record<string, string> = {
  "sum-of-sines": svgThumb("#0b1220", "#17365a", "#2b6aa3"),
  "gerstner-waves": svgThumb("#0b1220", "#1f4e7d", "#7cc4ff"),
  "fft-ocean": svgThumb("#10294a", "#143050", "#4c93d1"),
  boids: svgThumb("#12141a", "#1b2638", "#ffb86b"),
};

const sinesParams: ParamSpec[] = [
  { type: "float", name: "amplitude", label: "Amplitude", min: 0, max: 2, default: 1, step: 0.01 },
  { type: "float", name: "speed", label: "Speed", min: 0, max: 4, default: 1 },
  { type: "int", name: "waves", label: "Waves", min: 1, max: 8, default: 4 },
  { type: "color", name: "deep", label: "Deep colour", default: "#0b3d66" },
];

const gerstnerParams: ParamSpec[] = [
  { type: "float", name: "steepness", label: "Steepness", min: 0, max: 1, default: 0.5 },
  { type: "float", name: "wavelength", label: "Wavelength", min: 2, max: 60, default: 24, step: 1 },
  { type: "bool", name: "foam", label: "Foam", default: true },
  { type: "color", name: "deep", label: "Deep colour", default: "#0b3d66" },
];

function alg(
  id: string,
  title: string,
  language: string,
  runtime: AlgorithmSummary["runtime"],
  output: AlgorithmSummary["output"],
  files: SourceFile[],
  params: ParamSpec[] = [],
  extra: Partial<AlgorithmSummary> = {},
): MockAlgorithm {
  // Like the core: no manifest output, no motion badge.
  const motion: AlgorithmSummary["motion"] =
    output === undefined ? undefined : output === "image" ? "still" : output === "video" ? "clip" : "live";
  return {
    summary: {
      id,
      title,
      description: "",
      language,
      runtime,
      output,
      motion,
      tags: [],
      thumbnail: THUMBS[id] ? { algorithmId: id, version: "1" } : undefined,
      runnable: true,
      missingTools: [],
      issues: [],
      ...extra,
    },
    files,
    params,
  };
}

function file(name: string, language: string, content: string): SourceFile {
  return { name, language, content };
}

function fixtures(): MockExperiment[] {
  const water: MockAlgorithm[] = [
    alg(
      "sum-of-sines",
      "Sum of Sines",
      "glsl",
      "shader",
      "surface",
      [
        file("sines.frag", "glsl", SINES_FRAG),
        file(
          "algorithm.toml",
          "toml",
          toml(
            `title = "Sum of Sines"\nlanguage = "glsl"\nruntime = "shader"\noutput = "surface"\nfiles = ["sines.frag"]`,
          ),
        ),
      ],
      sinesParams,
      { description: "Layered sine waves as a height field, shaded per pixel." },
    ),
    alg(
      "gerstner-waves",
      "Gerstner Waves",
      "glsl",
      "shader",
      "surface",
      [file("water.vert", "glsl", GERSTNER_VERT), file("water.frag", "glsl", GERSTNER_FRAG)],
      gerstnerParams,
      { description: "Trochoidal waves displacing a grid mesh." },
    ),
    alg("fft-ocean", "FFT Ocean", "python", "native", "frames", [file("main.py", "python", FFT_MAIN)], [], {
      description: "A Phillips spectrum evolved with inverse FFTs.",
    }),
    alg("caustics", "Caustics", "cpp", "native", "image", [file("main.cpp", "cpp", "int main() {}\n")], [], {
      missingTools: ["cmake"],
    }),
    alg("broken", "Broken Manifest", "", undefined, undefined, [], [], {
      runnable: false,
      issues: [
        { severity: "error", field: "manifest", message: "expected `=`, found newline at line 3 column 8" },
      ],
    }),
  ];
  const particles: MockAlgorithm[] = [
    alg("boids", "Boids", "rust", "native", "surface", [file("src/main.rs", "rust", "fn main() {}\n")]),
  ];
  const summary = (
    id: string,
    title: string,
    description: string,
    tags: string[],
    algorithms: MockAlgorithm[],
  ): MockExperiment => ({
    summary: {
      id,
      title,
      description,
      tags,
      algorithmCount: algorithms.length,
      cover: algorithms.find((a) => a.summary.thumbnail)?.summary.thumbnail,
      issues: [],
    },
    algorithms,
  });
  return [
    summary("particle-systems", "Particle Systems", "Flocks, swarms and sprays.", ["simulation"], particles),
    summary(
      "water-rendering",
      "Water Rendering",
      "Ways to simulate and shade a water surface.",
      ["graphics"],
      water,
    ),
  ];
}

export function createMockCore(): CoreApi {
  const experiments = fixtures();
  const record: MockRecord = { calls: [], paneRect: null };
  if (typeof window !== "undefined") window.__simlabMock = record;
  const consoleHandlers = new Set<(line: ConsoleLine) => void>();
  const statusHandlers = new Set<(status: OutputStatus) => void>();
  let open: MockAlgorithm | undefined;
  let statusTimer: ReturnType<typeof setInterval> | undefined;

  const call = (name: string, ...args: unknown[]) => record.calls.push({ name, args });
  const log = (level: ConsoleLine["level"], source: string, text: string) => {
    const line: ConsoleLine = { level, source, text, time: Date.now() };
    for (const h of consoleHandlers) h(line);
  };
  const status = (state: OutputStatus["state"], fps = 0) => {
    const s: OutputStatus = {
      state,
      fps,
      frameMs: fps ? 0.4 : 0,
      width: 1280,
      height: 800,
      message: undefined,
    };
    for (const h of statusHandlers) h(s);
  };
  const findExperiment = (id: string) => {
    const e = experiments.find((x) => x.summary.id === id);
    if (!e) throw `no experiment "${id}"`;
    return e;
  };
  const findAlgorithm = (experiment: string, algorithm: string) => {
    const a = findExperiment(experiment).algorithms.find((x) => x.summary.id === algorithm);
    if (!a) throw `no algorithm "${algorithm}" in "${experiment}"`;
    return a;
  };
  const overview = () => ({
    root: "~/sim-lab/experiments (mock)",
    experiments: experiments.map((e) => e.summary),
  });

  return {
    native: false,
    listExperiments: async () => overview(),
    rescan: async () => overview(),
    getExperiment: async (id) => {
      const e = findExperiment(id);
      return {
        summary: e.summary,
        algorithms: e.algorithms.map((a) => ({ ...a.summary, experimentId: id })),
      };
    },
    getAlgorithm: async (experiment, algorithm): Promise<AlgorithmDetail> => {
      const a = findAlgorithm(experiment, algorithm);
      return { summary: { ...a.summary, experimentId: experiment }, files: a.files, params: a.params };
    },
    thumbnailUrl: (_experiment, thumbnail) => THUMBS[thumbnail.algorithmId] ?? "",
    openAlgorithm: async (experiment, algorithm) => {
      call("openAlgorithm", experiment, algorithm);
      open = findAlgorithm(experiment, algorithm);
      clearInterval(statusTimer);
      if (!open.summary.runnable) {
        const message = "This algorithm's manifest has errors; fix them to run it.";
        log("error", "app", `${open.summary.title}: ${message}`);
        status("idle");
        return { running: false, message, camera: false };
      }
      if (open.summary.missingTools.length > 0) {
        const message = `\`${open.summary.missingTools[0]}\` is not installed (or not on your login shell's PATH).`;
        log("error", "app", `${open.summary.title}: ${message}`);
        status("idle");
        return { running: false, message, camera: false };
      }
      if (open.summary.runtime === "native") {
        // Like the core: build output streams first, then the program runs.
        status("building");
        log("info", "build", "$ uv sync --quiet");
        await new Promise((resolve) => setTimeout(resolve, 200));
        log("info", "build", "finished in 0.2 s");
        log("info", "program", "$ uv run --quiet python main.py");
        log("info", "program", `${open.summary.title.toLowerCase()}: running`);
        status("running", 30);
        statusTimer = setInterval(() => status("running", 30), 500);
        return { running: true, camera: false };
      }
      if (open.summary.runtime !== "shader") {
        const message = `the ${open.summary.runtime} runtime is not available yet.`;
        log("warn", "app", `${open.summary.title}: ${message}`);
        status("idle");
        return { running: false, message, camera: false };
      }
      const names = open.files.filter((f) => f.language === "glsl").map((f) => f.name);
      log("info", "shader", `${open.summary.title}: compiled ${names.join(", ")} in 12 ms`);
      status("running", 60);
      statusTimer = setInterval(() => status("running", 60), 500);
      return { running: true, camera: names.some((n) => n.endsWith(".vert")) };
    },
    closeAlgorithm: async () => {
      call("closeAlgorithm");
      open = undefined;
      clearInterval(statusTimer);
    },
    setPaneRect: (rect) => {
      call("setPaneRect", rect);
      record.paneRect = rect;
    },
    sendPointer: (input) => call("sendPointer", input),
    setParams: async (values: ParamValues) => {
      call("setParams", values);
      return values;
    },
    setPaused: async (paused) => {
      call("setPaused", paused);
      clearInterval(statusTimer);
      if (paused) status("paused");
      else {
        status("running", 60);
        statusTimer = setInterval(() => status("running", 60), 500);
      }
    },
    restart: async () => {
      call("restart");
    },
    captureThumbnail: async () => {
      call("captureThumbnail");
      if (!open) throw "nothing is open";
      log("info", "app", `thumbnail saved for ${open.summary.title}`);
      return { algorithmId: open.summary.id, version: String(Date.now()) };
    },
    onConsole: (handler) => {
      consoleHandlers.add(handler);
      return () => consoleHandlers.delete(handler);
    },
    onStatus: (handler) => {
      statusHandlers.add(handler);
      return () => statusHandlers.delete(handler);
    },
  };
}
