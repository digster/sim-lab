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
    case "choice":
      // The dropdown shows the option already.
      return "";
  }
}

/** Whether a value equals what a preset sets (floats within rounding of their step). */
function sameValue(spec: ParamSpec | undefined, a: ParamValue | undefined, b: ParamValue): boolean {
  if (a === undefined) return false;
  if (spec?.type === "float" && typeof a === "number" && typeof b === "number") {
    const step = spec.step ?? (spec.max - spec.min) / 200;
    return Math.abs(a - b) <= step / 2;
  }
  return a === b;
}

/** The first preset every one of whose values the current `values` hold; null for none. */
export function activePreset(
  specs: ParamSpec[],
  presets: { name: string; values: { [key: string]: ParamValue | undefined } }[],
  values: Record<string, ParamValue>,
): string | null {
  const match = presets.find((p) =>
    Object.entries(p.values).every(
      ([name, v]) =>
        v !== undefined &&
        sameValue(
          specs.find((s) => s.name === name),
          values[name],
          v,
        ),
    ),
  );
  return match?.name ?? null;
}

/** Default values for every parameter. */
export function defaultParams(specs: ParamSpec[]): Record<string, ParamValue> {
  return Object.fromEntries(specs.map((s) => [s.name, s.default]));
}

/**
 * Values for `specs` after the algorithm's manifest changed: what was set
 * before stays (same name, same kind of value), new parameters get their
 * defaults, removed ones are dropped.
 */
export function keepParams(
  specs: ParamSpec[],
  previous: Record<string, ParamValue>,
): Record<string, ParamValue> {
  return Object.fromEntries(
    specs.map((s) => {
      const old = previous[s.name];
      const same = old !== undefined && typeof old === typeof s.default;
      // A choice keeps its option only while the manifest still offers it.
      const offered = s.type !== "choice" || s.options.includes(String(old));
      return [s.name, same && offered ? old : s.default];
    }),
  );
}

/** Seconds as `m:ss`, for the recording timer. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Folder-name ids, as the core's scaffold makes them from titles. */
export function slugify(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
