// Controls generated from the manifest's [[params]], and a picker for its
// [[presets]] (named sets of values).

import type { ParamValues } from "../core/api";
import type { ParamSpec } from "../core/bindings/ParamSpec";
import type { ParamValue } from "../core/bindings/ParamValue";
import type { Preset } from "../core/bindings/Preset";
import { activePreset, formatParam } from "../lib/format";

function Control({
  spec,
  value,
  onChange,
}: {
  spec: ParamSpec;
  value: ParamValue | undefined;
  onChange: (v: ParamValue) => void;
}) {
  const id = `param-${spec.name}`;
  const label = spec.label ?? spec.name;
  const readout = (
    <output htmlFor={id} className="w-16 shrink-0 text-right font-mono text-xs text-muted">
      {formatParam(spec, value)}
    </output>
  );
  let input: React.ReactNode;
  switch (spec.type) {
    case "float":
    case "int":
      input = (
        <input
          id={id}
          type="range"
          min={spec.min}
          max={spec.max}
          step={spec.type === "int" ? 1 : (spec.step ?? (spec.max - spec.min) / 200)}
          value={Number(value ?? spec.default)}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-9 min-w-0 flex-1 accent-accent"
        />
      );
      break;
    case "bool":
      input = (
        <span className="flex flex-1">
          <input
            id={id}
            type="checkbox"
            checked={Boolean(value ?? spec.default)}
            onChange={(e) => onChange(e.target.checked)}
            className="size-4 accent-accent"
          />
        </span>
      );
      break;
    case "color":
      input = (
        <span className="flex flex-1">
          <input
            id={id}
            type="color"
            value={String(value ?? spec.default)}
            onChange={(e) => onChange(e.target.value)}
            className="h-7 w-12 cursor-pointer rounded border border-line bg-transparent"
          />
        </span>
      );
      break;
    case "choice":
      input = (
        <select
          id={id}
          value={String(value ?? spec.default)}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[13px]"
        >
          {spec.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
      break;
  }
  return (
    <div className="flex min-h-9 items-center gap-3">
      <label htmlFor={id} className="w-28 shrink-0 truncate text-[13px]">
        {label}
      </label>
      {input}
      {readout}
    </div>
  );
}

export function ParamsPanel({
  specs,
  values,
  presets = [],
  onChange,
  onPreset,
  onReset,
}: {
  specs: ParamSpec[];
  values: ParamValues;
  presets?: Preset[];
  onChange: (name: string, value: ParamValue) => void;
  /** Applies a preset's values (the others stay). */
  onPreset?: (values: ParamValues) => void;
  onReset: () => void;
}) {
  if (specs.length === 0) return null;
  // The preset the current values match, if any; otherwise "Custom".
  const active = activePreset(specs, presets, values);
  return (
    <section aria-label="Parameters" className="shrink-0 border-t border-line bg-surface px-4 pt-1.5 pb-2.5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">Parameters</h3>
        <div className="flex items-center gap-2">
          {presets.length > 0 && onPreset && (
            <select
              aria-label="Preset"
              value={active ?? ""}
              onChange={(e) => {
                const preset = presets.find((p) => p.name === e.target.value);
                if (preset) onPreset(preset.values as ParamValues);
              }}
              className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px]"
            >
              {active === null && (
                <option value="" disabled>
                  Custom
                </option>
              )}
              {presets.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onReset}
            className="h-8 rounded-lg px-2 text-[13px] font-medium text-accent hover:text-accent-strong"
          >
            Reset
          </button>
        </div>
      </div>
      <div className="grid gap-x-6 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
        {specs.map((spec) => (
          <Control
            key={spec.name}
            spec={spec}
            value={values[spec.name]}
            onChange={(v) => onChange(spec.name, v)}
          />
        ))}
      </div>
    </section>
  );
}
