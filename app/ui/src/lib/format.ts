import type { ParamSpec } from "../core/bindings/ParamSpec";
import type { ParamValue } from "../core/bindings/ParamValue";
import type { Runtime } from "../core/bindings/Runtime";

const LANGUAGE_NAMES: Record<string, string> = {
  glsl: "GLSL",
  wgsl: "WGSL",
  rust: "Rust",
  python: "Python",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  javascript: "JavaScript",
  typescript: "TypeScript",
};

/** "glsl" → "GLSL", unknown names are shown as written. */
export function languageName(language: string): string {
  return LANGUAGE_NAMES[language.toLowerCase()] ?? language;
}

/** Where an algorithm's code runs, as shown on its card. */
export function runtimeLabel(runtime: Runtime | undefined): string {
  switch (runtime) {
    case "shader":
      return "Runs on the GPU";
    case "native":
      return "Runs natively";
    case "web":
      return "Runs in the web view";
    default:
      return "Not runnable";
  }
}

/** A parameter's value as its readout shows it. */
export function formatParam(spec: ParamSpec, value: ParamValue | undefined): string {
  const v = value ?? spec.default;
  switch (spec.type) {
    case "float": {
      const step = spec.step ?? (spec.max - spec.min) / 100;
      const decimals = Math.min(4, Math.max(0, Math.ceil(-Math.log10(step))));
      return Number(v).toFixed(decimals);
    }
    case "int":
      return String(Math.round(Number(v)));
    case "bool":
      return v ? "On" : "Off";
    case "color":
      return String(v);
  }
}

/** Default values for every parameter. */
export function defaultParams(specs: ParamSpec[]): Record<string, ParamValue> {
  return Object.fromEntries(specs.map((s) => [s.name, s.default]));
}
