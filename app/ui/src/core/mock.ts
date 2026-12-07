// An in-memory core for running the interface in a plain browser (`pnpm dev`)
// and for the Playwright tests. It mirrors the real core's behaviour at the
// level the interface can see: the same data shapes, console lines and
// status events, and errors for broken manifests. It records every call on
// `window.__simlabMock` so tests can check what the interface sent, and
// lets tests change a file "on disk" (`touch`) the way another editor would.
//
// A shader whose code contains `#error` fails to compile, which is how tests
// exercise compile errors.
//
// The library has two experiments on their own (Water Rendering, Particle
// Systems) and a "Cars" folder of five, one more than a folder card's mosaic
// shows, so the gallery always mixes folder cards and experiment cards.

import { slugify } from "../lib/format";
import type { CoreApi, ParamValues, Slot } from "./api";
import type { AlgorithmDetail } from "./bindings/AlgorithmDetail";
import type { AlgorithmSummary } from "./bindings/AlgorithmSummary";
import type { ConsoleLine } from "./bindings/ConsoleLine";
import type { ExperimentSummary } from "./bindings/ExperimentSummary";
import type { FolderSummary } from "./bindings/FolderSummary";
import type { LibraryChanged } from "./bindings/LibraryChanged";
import type { OutputStatus } from "./bindings/OutputStatus";
import type { ParamSpec } from "./bindings/ParamSpec";
import type { Preset } from "./bindings/Preset";
import type { RecordingEvent } from "./bindings/RecordingEvent";
import type { SourceFile } from "./bindings/SourceFile";
import type { Template } from "./bindings/Template";
import type { TemplateInfo } from "./bindings/TemplateInfo";

interface MockAlgorithm {
  summary: Omit<AlgorithmSummary, "experimentId">;
  files: SourceFile[];
  params: ParamSpec[];
  presets?: Preset[];
  /** A native build that fails with these lines. */
  buildErrors?: string[];
  /** The README as the core renders it (HTML). */
  readme?: string;
}

interface MockExperiment {
  summary: ExperimentSummary;
  algorithms: MockAlgorithm[];
  /** The README as the core renders it (HTML). */
  readme?: string;
}

export interface MockRecord {
  calls: { name: string; args: unknown[] }[];
  /** The main pane's rectangle (slot 0). */
  paneRect: unknown;
  /** Every slot's rectangle. */
  paneRects: unknown[];
  /**
   * Changes a file as another editor would; the watcher reports it.
   * `README.md` takes rendered HTML and, as in the core, affects nothing.
   */
  touch?: (experiment: string, algorithm: string, file: string, content: string) => void;
}

/** The core's templates (`simlab_core::scaffold::Template`). */
export const TEMPLATES: TemplateInfo[] = [
  {
    id: "glsl-fullscreen",
    label: "GLSL fragment shader",
    language: "glsl",
    description: "A full-screen shader, ShaderToy style. Runs on the app's GPU surface.",
  },
  {
    id: "wgsl-fullscreen",
    label: "WGSL fragment shader",
    language: "wgsl",
    description: "A full-screen WGSL shader. Runs on the app's GPU surface.",
  },
  {
    id: "glsl-mesh",
    label: "GLSL mesh (vertex + fragment)",
    language: "glsl",
    description: "A grid mesh displaced in a vertex shader, seen through an orbit camera.",
  },
  {
    id: "glsl-buffers",
    label: "GLSL stateful shader (buffers)",
    language: "glsl",
    description: "A full-screen shader that keeps state between frames in a buffer: simulations on the GPU.",
  },
  {
    id: "rust-native",
    label: "Rust program (GPU)",
    language: "rust",
    description: "Its own process with its own wgpu device, drawing into a surface shared with the app.",
  },
  {
    id: "python-frames",
    label: "Python program (CPU frames)",
    language: "python",
    description: "Its own process (uv), sending NumPy frames to the app.",
  },
  {
    id: "python-video",
    label: "Python program (video clip)",
    language: "python",
    description:
      "Renders a clip offline (uv, NumPy) that the app plays on a loop: for simulations too slow to watch live.",
  },
  {
    id: "ts-canvas",
    label: "TypeScript canvas sketch",
    language: "typescript",
    description: "The canvas sketch in TypeScript: types are stripped when it runs, and editors check them.",
  },
  {
    id: "js-canvas",
    label: "JavaScript canvas sketch",
    language: "javascript",
    description: "A quick 2D sketch on a canvas, run in the web view (in a worker).",
  },
];

/** What a new algorithm from each template looks like in the mock. */
function fromTemplate(id: string, title: string, template: Template): MockAlgorithm {
  const speed: ParamSpec = {
    type: "float",
    name: "speed",
    label: "Speed",
    min: 0,
    max: 4,
    default: 1,
    step: 0.05,
  };
  switch (template) {
    case "glsl-fullscreen":
      return alg(id, title, "glsl", "shader", "surface", [file("main.frag", "glsl", SINES_FRAG)], [speed]);
    case "wgsl-fullscreen":
      return alg(
        id,
        title,
        "wgsl",
        "shader",
        "surface",
        [file("main.wgsl", "wgsl", "@fragment fn fs_main() {}\n")],
        [speed],
      );
    case "glsl-buffers":
      return alg(
        id,
        title,
        "glsl",
        "shader",
        "surface",
        [file("state.frag", "glsl", SINES_FRAG), file("image.frag", "glsl", SINES_FRAG)],
        [speed],
      );
    case "glsl-mesh":
      return alg(
        id,
        title,
        "glsl",
        "shader",
        "surface",
        [file("surface.vert", "glsl", GERSTNER_VERT), file("surface.frag", "glsl", GERSTNER_FRAG)],
        [speed],
      );
    case "rust-native":
      return alg(
        id,
        title,
        "rust",
        "native",
        "surface",
        [file("src/main.rs", "rust", "fn main() {}\n"), file("Cargo.toml", "toml", "[package]\n")],
        [speed],
      );
    case "python-frames":
      return alg(
        id,
        title,
        "python",
        "native",
        "frames",
        [file("main.py", "python", FFT_MAIN), file("pyproject.toml", "toml", "[project]\n")],
        [speed],
      );
    case "python-video":
      return alg(id, title, "python", "native", "video", [file("main.py", "python", FFT_MAIN)], []);
    case "ts-canvas":
      // The mock serves files as they are, so its TypeScript sketch is plain JavaScript.
      return alg(
        id,
        title,
        "typescript",
        "web",
        "canvas",
        [file("main.ts", "typescript", RIPPLES_MAIN)],
        [speed],
      );
    case "js-canvas":
      return alg(
        id,
        title,
        "javascript",
        "web",
        "canvas",
        [file("main.js", "javascript", RIPPLES_MAIN)],
        [speed],
      );
  }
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

// A small deterministic sketch for the interface tests: rings where the
// pointer goes down, logged as they are dropped.
const RIPPLES_MAIN = `// Ripples (mock).
const drops = [];

export function setup(lab) {
  console.log(\`sketch ready \${lab.width}x\${lab.height}\`);
}

export function key(event, lab) {
  console.log(\`key \${event.kind} \${event.code} (held: \${[...lab.keys].join(",")})\`);
}

export function pointer(event, lab) {
  if (event.kind === "down") {
    drops.push({ x: event.x, y: event.y, t: lab.time });
    console.log(\`drop at \${Math.round(event.x)},\${Math.round(event.y)}\`);
  }
}

export function draw(lab) {
  const { ctx, width, height, time, params } = lab;
  ctx.fillStyle = "#0b3d66";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#7cc4ff";
  ctx.lineWidth = 2 * lab.pixelRatio;
  for (const d of drops) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, (time - d.t) * 120 * params.speed, 0, Math.PI * 2);
    ctx.stroke();
  }
}
`;

const toml = (body: string) => body.trim();

// READMEs, as the core renders them (simlab_core::readme): links the way
// the real ones write them (relative, between folders), so the interface
// resolves them as it would in the app.
const WATER_README = `<h1>Water Rendering</h1>
<p>Ways to simulate and shade a water surface.</p>
<h2>The algorithms</h2>
<table>
<thead><tr><th>Algorithm</th><th>Runtime</th><th>Good at</th></tr></thead>
<tbody>
<tr><td><a href="sum-of-sines/README.md">Sum of Sines</a></td><td>GLSL shader</td><td>The simplest model</td></tr>
<tr><td><a href="gerstner-waves/README.md">Gerstner Waves</a></td><td>GLSL shader (mesh)</td><td>Sharp crests</td></tr>
<tr><td><a href="ocean-spectra/README.md">Ocean Spectra</a></td><td>Not written yet</td><td></td></tr>
</tbody>
</table>
<p><img src="diagram.png" alt="Wave diagram" /></p>
<h2>Further reading</h2>
<ul>
<li><a href="https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models">GPU Gems, chapter 1</a></li>
</ul>
`;

const SINES_README = `<h1>Sum of Sines</h1>
<p>The simplest wave model: the water's height at any point is a sum of sine waves.</p>
<h2>How it works</h2>
<p>Everything is in <a href="sines.frag"><code>sines.frag</code></a>; the parameters are in <a href="./algorithm.toml">the manifest</a>.</p>
<pre><code class="language-glsl">h(p, t) = A * sin(k * (dot(d, p) - c * t))
</code></pre>
<h2>What to look for</h2>
<ul>
<li>The crests are as round as the troughs. Compare with <a href="../gerstner-waves/README.md">Gerstner Waves</a>, whose crests pinch.</li>
<li>Back to <a href="../README.md">the experiment</a>.</li>
<li>Further: <a href="https://example.com/sines">an article</a>.</li>
</ul>
`;

const GERSTNER_README = `<h1>Gerstner Waves</h1>
<p>Trochoidal waves move grid points in circles, so crests pinch and troughs flatten.</p>
<p>The displacement is in <a href="water.vert"><code>water.vert</code></a>, the shading in <a href="water.frag"><code>water.frag</code></a>.</p>
`;

const FFT_README = `<h1>FFT Ocean</h1>
<p>A Phillips spectrum, evolved in time and inverse-transformed each frame (<a href="main.py"><code>main.py</code></a>).</p>
`;

function svgThumb(a: string, b: string, c: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><path d="M0 120 C 60 96, 100 140, 160 118 S 260 96, 320 116 V200 H0 Z" fill="${c}" opacity="0.7"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const THUMBS: Record<string, string> = {
  "sum-of-sines": svgThumb("#0b1220", "#17365a", "#2b6aa3"),
  "gerstner-waves": svgThumb("#0b1220", "#1f4e7d", "#7cc4ff"),
  "fft-ocean": svgThumb("#10294a", "#143050", "#4c93d1"),
  boids: svgThumb("#12141a", "#1b2638", "#ffb86b"),
  // The Cars folder's experiments, one colour each so the mosaic reads.
  brush: svgThumb("#1a1410", "#4a2c14", "#ffb86b"),
  "two-track": svgThumb("#101a14", "#1d4a30", "#7cf0b0"),
  abs: svgThumb("#1a1018", "#4a1d40", "#ff8fd8"),
  "gear-pair": svgThumb("#14141a", "#2c2c4a", "#b0b0ff"),
  "quarter-car": svgThumb("#1a1a10", "#4a4a1d", "#f0f07c"),
};

/** The most covers a folder card shows (`simlab_core::folders::MAX_COVERS`). */
const MAX_COVERS = 4;

/** A folder as `folders.toml` holds it. */
interface MockFolder {
  id: string;
  title: string;
  description: string;
  experiments: string[];
}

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
  { type: "choice", name: "sky", label: "Sky", options: ["Day", "Dusk"], default: "Day" },
];

const gerstnerPresets: Preset[] = [
  { name: "Calm", values: { steepness: 0.2, wavelength: 40 } },
  { name: "Storm", values: { steepness: 0.9, wavelength: 18, sky: "Dusk" } },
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
  presets: Preset[] = [],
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
    presets,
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
      gerstnerPresets,
    ),
    alg("fft-ocean", "FFT Ocean", "python", "native", "frames", [file("main.py", "python", FFT_MAIN)], [], {
      description: "A Phillips spectrum evolved with inverse FFTs.",
    }),
    alg(
      "ripples",
      "Ripples",
      "javascript",
      "web",
      "canvas",
      [file("main.js", "javascript", RIPPLES_MAIN)],
      [{ type: "float", name: "speed", label: "Speed", min: 0, max: 4, default: 1 }],
      { description: "Rings on a canvas, drawn by a web sketch." },
    ),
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
  // Ripples and the rest have no README (no About tab).
  const readmes: Record<string, string> = {
    "sum-of-sines": SINES_README,
    "gerstner-waves": GERSTNER_README,
    "fft-ocean": FFT_README,
  };
  for (const a of water) a.readme = readmes[a.summary.id];
  const particles: MockAlgorithm[] = [
    alg("boids", "Boids", "rust", "native", "surface", [file("src/main.rs", "rust", "fn main() {}\n")]),
    alg(
      "swarm-clip",
      "Swarm Clip",
      "rust",
      "native",
      "video",
      [file("src/main.rs", "rust", "fn main() {}\n")],
      [],
      {
        description: "Rendered offline and played on a loop.",
      },
    ),
    {
      ...alg("swarm-fix", "Swarm (needs fixing)", "rust", "native", "surface", [
        file("src/main.rs", "rust", "fn main() {\n    let v = speed * 2.0;\n}\n"),
      ]),
      buildErrors: [
        "   Compiling swarm v0.1.0",
        "error[E0425]: cannot find value `speed` in this scope",
        " --> src/main.rs:2:13",
      ],
    },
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
  const waterExperiment = summary(
    "water-rendering",
    "Water Rendering",
    "Ways to simulate and shade a water surface.",
    ["graphics"],
    water,
  );
  // The Cars folder: one small sketch each (tagged like the rest, so the
  // tag list stays as it was).
  const car = (id: string, title: string, algorithm: string, algorithmTitle: string) =>
    summary(
      id,
      title,
      `${title}, step by step.`,
      ["simulation"],
      [
        alg(algorithm, algorithmTitle, "typescript", "web", "canvas", [
          file("main.ts", "typescript", RIPPLES_MAIN),
        ]),
      ],
    );
  return [
    summary("particle-systems", "Particle Systems", "Flocks, swarms and sprays.", ["simulation"], particles),
    { ...waterExperiment, readme: WATER_README },
    car("tyres", "Tyre Models", "brush", "Brush Model"),
    car("handling", "Vehicle Handling", "two-track", "Two-Track"),
    car("braking", "Braking and ABS", "abs", "Rule-Based ABS"),
    car("gears", "Gears", "gear-pair", "Gear Pair"),
    car("suspension", "Suspension", "quarter-car", "Quarter Car"),
  ];
}

function folderFixtures(): MockFolder[] {
  return [
    {
      id: "cars",
      title: "Cars",
      description: "How a car grips, turns, stops and rides.",
      experiments: ["tyres", "handling", "braking", "gears", "suspension"],
    },
  ];
}

export function createMockCore(): CoreApi {
  const experiments = fixtures();
  const folders = folderFixtures();
  const record: MockRecord = { calls: [], paneRect: null, paneRects: [null, null] };
  if (typeof window !== "undefined") window.__simlabMock = record;
  const consoleHandlers = new Set<(line: ConsoleLine) => void>();
  const statusHandlers = new Set<(status: OutputStatus) => void>();
  const libraryHandlers = new Set<(change: LibraryChanged) => void>();
  const recordingHandlers = new Set<(event: RecordingEvent) => void>();
  // Per output slot (0: the main pane, 1: a comparison's second pane).
  const outputs: { open?: MockAlgorithm; timer?: ReturnType<typeof setInterval> }[] = [{}, {}];
  const output = (slot: Slot = 0) => outputs[slot] ?? (outputs[0] as (typeof outputs)[0]);
  let recordingSince: number | undefined;
  const modules = new Map<string, string>();
  /** What tests need to know about a PNG sent with a capture. */
  const pngInfo = (png?: Uint8Array) =>
    png
      ? { bytes: png.length, signature: Array.from(png.slice(1, 4), (b) => String.fromCharCode(b)).join("") }
      : undefined;

  const call = (name: string, ...args: unknown[]) => record.calls.push({ name, args });
  const log = (level: ConsoleLine["level"], source: string, text: string, slot: Slot = 0) => {
    const line: ConsoleLine = { level, source, text, time: Date.now(), slot };
    for (const h of consoleHandlers) h(line);
  };
  const status = (state: OutputStatus["state"], fps = 0, slot: Slot = 0) => {
    const s: OutputStatus = {
      state,
      fps,
      frameMs: fps ? 0.4 : 0,
      width: 1280,
      height: 800,
      message: undefined,
      slot,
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
  // Like the core: an experiment's summary names its folder, and a folder's
  // covers are those of its first experiments that have one.
  const folderOf = (experiment: string) => folders.find((f) => f.experiments.includes(experiment));
  const experimentSummary = (e: MockExperiment): ExperimentSummary => {
    const folder = folderOf(e.summary.id);
    return {
      ...e.summary,
      algorithmCount: e.algorithms.length,
      folder: folder && { id: folder.id, title: folder.title },
    };
  };
  const folderSummary = (f: MockFolder): FolderSummary => ({
    ...f,
    experiments: [...f.experiments],
    covers: f.experiments
      .flatMap((id) => {
        const cover = experiments.find((e) => e.summary.id === id)?.summary.cover;
        return cover ? [{ experimentId: id, thumbnail: cover }] : [];
      })
      .slice(0, MAX_COVERS),
    issues: [],
  });
  const overview = () => ({
    root: "~/sim-lab/experiments (mock)",
    experiments: experiments
      .map(experimentSummary)
      .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" })),
    folders: folders.map(folderSummary),
    folderIssues: [],
    algorithms: experiments.flatMap((e) =>
      e.algorithms.map((a) => ({ ...a.summary, experimentId: e.summary.id })),
    ),
  });
  /** Like `simlab_core::folders::checked`: every id known, each once. */
  const checkedExperiments = (ids: string[]) => {
    for (const id of ids) findExperiment(id);
    return [...new Set(ids)];
  };
  /** An experiment is in at most one folder: placing it takes it out of the rest. */
  const takeOut = (ids: string[]) => {
    for (const f of folders) f.experiments = f.experiments.filter((e) => !ids.includes(e));
  };
  /** The core rescans after an edit; the watcher reports the file a moment later. */
  const foldersChanged = () =>
    setTimeout(() => {
      for (const h of libraryHandlers) h({ paths: ["folders.toml"], affected: [] });
    }, 250);
  const running = (fps: number, slot: Slot = 0) => {
    status("running", fps, slot);
    output(slot).timer = setInterval(() => status("running", fps, slot), 500);
  };
  /** Writes a file and reports it after the watcher's quiet period. */
  const writeFile = (experiment: string, algorithm: string, name: string, content: string) => {
    const a = findAlgorithm(experiment, algorithm);
    // The README is no source file: it changes what is shown, runs nothing.
    const readme = name === "README.md";
    if (readme) a.readme = content;
    else {
      const f = a.files.find((x) => x.name === name);
      if (!f) throw `${name} is not one of the algorithm's files`;
      f.content = content;
    }
    setTimeout(() => {
      const change: LibraryChanged = {
        paths: [`${experiment}/${algorithm}/${name}`],
        affected: readme ? [] : [{ experiment, algorithm }],
      };
      for (const h of libraryHandlers) h(change);
    }, 250);
  };
  record.touch = writeFile;
  const capturePath = (extension: string) =>
    `/Users/you/Pictures/Sim Lab/${output(0).open?.summary.title ?? "Sim Lab"} 2026-12-01 at 10.00.00.${extension}`;

  return {
    native: false,
    listExperiments: async () => overview(),
    rescan: async () => overview(),
    getExperiment: async (id) => {
      const e = findExperiment(id);
      return {
        summary: experimentSummary(e),
        algorithms: e.algorithms.map((a) => ({ ...a.summary, experimentId: id })),
        readme: e.readme,
      };
    },
    getAlgorithm: async (experiment, algorithm): Promise<AlgorithmDetail> => {
      const a = findAlgorithm(experiment, algorithm);
      // Copies, so a later edit is a new object (as a real reload would be).
      return {
        summary: { ...a.summary, experimentId: experiment },
        files: a.files.map((f) => ({ ...f })),
        params: a.params,
        presets: a.presets ?? [],
        readme: a.readme,
      };
    },
    thumbnailUrl: (_experiment, thumbnail) => THUMBS[thumbnail.algorithmId] ?? "",
    openAlgorithm: async (experiment, algorithm, options = {}) => {
      call("openAlgorithm", experiment, algorithm, options);
      const slot = options.slot ?? 0;
      const out = output(slot);
      const previous = out.open;
      const open = findAlgorithm(experiment, algorithm);
      out.open = open;
      clearInterval(out.timer);
      const say = (level: ConsoleLine["level"], source: string, text: string) =>
        log(level, source, text, slot);
      if (!open.summary.runnable) {
        const message = "This algorithm's manifest has errors; fix them to run it.";
        say("error", "app", `${open.summary.title}: ${message}`);
        status("idle", 0, slot);
        return { running: false, message, camera: false, pan: false };
      }
      if (open.summary.missingTools.length > 0) {
        const message = `\`${open.summary.missingTools[0]}\` is not installed (or not on your login shell's PATH).`;
        say("error", "app", `${open.summary.title}: ${message}`);
        status("idle", 0, slot);
        return { running: false, message, camera: false, pan: false };
      }
      if (open.summary.runtime === "native") {
        // Like the core: build output streams first, then the program runs.
        status("building", 0, slot);
        say("info", "build", "$ uv sync --quiet");
        await new Promise((resolve) => setTimeout(resolve, 200));
        if (open.buildErrors) {
          for (const line of open.buildErrors)
            say(line.startsWith("error") ? "error" : "info", "build", line);
          const message = "build failed: exited with code 101";
          say("error", "build", message);
          status("error", 0, slot);
          return { running: false, message, camera: false, pan: false };
        }
        say("info", "build", "finished in 0.2 s");
        say("info", "program", "$ uv run --quiet python main.py");
        say("info", "program", `${open.summary.title.toLowerCase()}: running`);
        if (open.summary.output === "video") {
          // Like the core: rendering until the first clip appears.
          status("rendering", 0, slot);
          await new Promise((resolve) => setTimeout(resolve, 400));
          say("info", "app", "playing clip.mp4 (640x360, 30 fps) on a loop");
        }
        running(30, slot);
        return { running: true, camera: false, pan: false };
      }
      if (open.summary.runtime === "web") {
        // Like the core: the interface runs the sketch from its entry module.
        const entry = open.files.find((f) => /\.m?[jt]s$/.test(f.name))?.name;
        say("info", "app", `${open.summary.title}: starting ${entry}`);
        return { running: true, camera: false, pan: false, entry };
      }
      if (open.summary.runtime !== "shader") {
        const message = `the ${open.summary.runtime} runtime is not available yet.`;
        say("warn", "app", `${open.summary.title}: ${message}`);
        status("idle", 0, slot);
        return { running: false, message, camera: false, pan: false };
      }
      const shaders = open.files.filter((f) => f.language === "glsl" || f.language === "wgsl");
      const names = shaders.map((f) => f.name);
      const camera = names.some((n) => n.endsWith(".vert"));
      const broken = shaders.find((f) => f.content?.includes("#error"));
      if (broken) {
        const error = `${broken.name}:1:1: #error directive`;
        // Like the core: a re-run that fails keeps the last good version.
        if (options.rerun && previous === open) {
          say("error", "shader", `${error} (still showing the last version that compiled)`);
          running(60, slot);
          return { running: true, message: `Shader did not compile: ${error}`, camera, pan: false };
        }
        say("error", "shader", error);
        status("error", 0, slot);
        return { running: false, message: `Shader did not compile: ${error}`, camera: false, pan: false };
      }
      say("info", "shader", `${open.summary.title}: compiled ${names.join(", ")} in 12 ms`);
      running(60, slot);
      return { running: true, camera, pan: false };
    },
    closeAlgorithm: async (slot = 0) => {
      call("closeAlgorithm", slot);
      output(slot).open = undefined;
      clearInterval(output(slot).timer);
    },
    setPaneRect: (rect, slot = 0) => {
      call("setPaneRect", rect, slot);
      record.paneRects[slot] = rect;
      if (slot === 0) record.paneRect = rect;
      // Like the core: a recording (of the main pane) ends when it goes away.
      if (slot === 0 && rect === null && recordingSince !== undefined) {
        const seconds = (Date.now() - recordingSince) / 1000;
        recordingSince = undefined;
        for (const h of recordingHandlers) h({ state: "saved", path: capturePath("mp4"), seconds });
      }
    },
    sendPointer: (input, slot = 0) => call("sendPointer", input, slot),
    sendKey: (input, slot = 0) => call("sendKey", input, slot),
    setParams: async (values: ParamValues, slot = 0) => {
      call("setParams", values, slot);
      return values;
    },
    setPaused: async (paused, slot = 0) => {
      call("setPaused", paused, slot);
      clearInterval(output(slot).timer);
      if (paused) status("paused", 0, slot);
      else running(60, slot);
    },
    restart: async (slot = 0) => {
      call("restart", slot);
    },
    captureThumbnail: async (png) => {
      call("captureThumbnail", pngInfo(png));
      const open = output(0).open;
      if (!open) throw "nothing is open";
      log("info", "app", `thumbnail saved for ${open.summary.title}`);
      return { algorithmId: open.summary.id, version: String(Date.now()) };
    },
    saveSource: async (experiment, algorithm, name, content) => {
      call("saveSource", experiment, algorithm, name, content);
      writeFile(experiment, algorithm, name, content);
    },
    listTemplates: async () => TEMPLATES,
    createExperiment: async (title, description, tags, folder) => {
      call("createExperiment", title, description, tags, folder ?? null);
      const id = slugify(title);
      if (!id) throw "a title is required";
      if (experiments.some((e) => e.summary.id === id)) throw `"${id}" already exists`;
      const into = folder === undefined ? undefined : folders.find((f) => f.id === folder);
      if (folder !== undefined && !into) throw `no folder "${folder}"`;
      experiments.push({
        summary: { id, title: title.trim(), description, tags, algorithmCount: 0, issues: [] },
        algorithms: [],
      });
      into?.experiments.push(id);
      return id;
    },
    createAlgorithm: async (experiment, title, template) => {
      call("createAlgorithm", experiment, title, template);
      const e = findExperiment(experiment);
      const id = slugify(title);
      if (!id) throw "a title is required";
      if (e.algorithms.some((a) => a.summary.id === id)) throw `"${id}" already exists`;
      e.algorithms.push(fromTemplate(id, title.trim(), template));
      return id;
    },
    createFolder: async (title, description, list) => {
      call("createFolder", title, description, list);
      const id = slugify(title);
      if (!id) throw "a folder needs a title";
      if (folders.some((f) => f.id === id)) throw `there is already a folder "${id}"`;
      const chosen = checkedExperiments(list);
      takeOut(chosen);
      folders.push({ id, title: title.trim(), description: description.trim(), experiments: chosen });
      foldersChanged();
      return id;
    },
    updateFolder: async (id, title, description, list) => {
      call("updateFolder", id, title, description, list);
      if (!title.trim()) throw "a folder needs a title";
      const folder = folders.find((f) => f.id === id);
      if (!folder) throw `no folder "${id}"`;
      const chosen = checkedExperiments(list);
      takeOut(chosen);
      Object.assign(folder, { title: title.trim(), description: description.trim(), experiments: chosen });
      foldersChanged();
    },
    deleteFolder: async (id) => {
      call("deleteFolder", id);
      const index = folders.findIndex((f) => f.id === id);
      if (index < 0) throw `no folder "${id}"`;
      folders.splice(index, 1);
      foldersChanged();
    },
    saveSnapshot: async (png) => {
      call("saveSnapshot", pngInfo(png));
      if (!output(0).open) throw "no frame to capture; is the output running?";
      const path = capturePath("png");
      log("info", "app", `snapshot saved to ${path}`);
      return path;
    },
    startRecording: async () => {
      call("startRecording");
      if (!output(0).open) throw "nothing to record; is the output running?";
      if (recordingSince !== undefined) throw "already recording";
      recordingSince = Date.now();
      log("info", "app", "recording at 1280x800, 60 fps");
      for (const h of recordingHandlers) h({ state: "started", width: 1280, height: 800 });
    },
    stopRecording: async () => {
      call("stopRecording");
      if (recordingSince === undefined) throw "not recording";
      const seconds = (Date.now() - recordingSince) / 1000;
      recordingSince = undefined;
      const path = capturePath("mp4");
      log("info", "app", `recording saved to ${path} (${seconds.toFixed(1)} s)`);
      for (const h of recordingHandlers) h({ state: "saved", path, seconds });
      return path;
    },
    revealCapture: async (path) => {
      call("revealCapture", path);
    },
    openExternal: async (url) => {
      call("openExternal", url);
    },
    // Any README image is a stand-in picture; the fragment keeps where the
    // interface asked for, for tests.
    docsUrl: (experiment, path) => `${svgThumb("#0b1220", "#17365a", "#2b6aa3")}#${experiment}/${path}`,
    webModuleUrl: (experiment, algorithm, name) => {
      const content = findAlgorithm(experiment, algorithm).files.find((f) => f.name === name)?.content ?? "";
      // One blob per content, so a re-run after an edit imports the new code.
      let url = modules.get(content);
      if (!url) {
        url = URL.createObjectURL(new Blob([content], { type: "text/javascript" }));
        modules.set(content, url);
      }
      return `${url}#${name}`;
    },
    webStatus: (s) => {
      for (const h of statusHandlers) h(s);
    },
    webConsole: (level, text, slot = 0) => log(level, "sketch", text, slot),
    onConsole: (handler) => {
      consoleHandlers.add(handler);
      return () => consoleHandlers.delete(handler);
    },
    onStatus: (handler) => {
      statusHandlers.add(handler);
      return () => statusHandlers.delete(handler);
    },
    onLibraryChanged: (handler) => {
      libraryHandlers.add(handler);
      return () => libraryHandlers.delete(handler);
    },
    onRecording: (handler) => {
      recordingHandlers.add(handler);
      return () => recordingHandlers.delete(handler);
    },
  };
}
