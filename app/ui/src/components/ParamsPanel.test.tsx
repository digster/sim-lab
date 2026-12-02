import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ParamSpec } from "../core/bindings/ParamSpec";
import type { Preset } from "../core/bindings/Preset";
import { ParamsPanel } from "./ParamsPanel";

const specs: ParamSpec[] = [
  { type: "float", name: "steepness", label: "Steepness", min: 0, max: 1, default: 0.5 },
  { type: "int", name: "waves", min: 1, max: 8, default: 4 },
  { type: "bool", name: "foam", label: "Foam", default: true },
  { type: "color", name: "deep", label: "Deep colour", default: "#0b3d66" },
  { type: "choice", name: "sky", label: "Sky", options: ["Day", "Dusk"], default: "Day" },
];

describe("ParamsPanel", () => {
  it("renders a control per parameter, labelled, with readouts", () => {
    render(<ParamsPanel specs={specs} values={{ steepness: 0.25 }} onChange={() => {}} onReset={() => {}} />);
    expect(screen.getByRole("slider", { name: "Steepness" })).toHaveProperty("value", "0.25");
    // Unlabelled params fall back to their name; ints step by 1.
    expect(screen.getByRole("slider", { name: "waves" }).getAttribute("step")).toBe("1");
    expect(screen.getByRole("checkbox", { name: "Foam" })).toHaveProperty("checked", true);
    expect(screen.getByLabelText("Deep colour")).toHaveProperty("value", "#0b3d66");
    expect(screen.getByText("0.25")).toBeTruthy();
  });

  it("reports changes with typed values and resets", () => {
    const onChange = vi.fn();
    const onReset = vi.fn();
    render(<ParamsPanel specs={specs} values={{}} onChange={onChange} onReset={onReset} />);
    fireEvent.change(screen.getByRole("slider", { name: "waves" }), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Foam" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(onChange).toHaveBeenCalledWith("waves", 6);
    expect(onChange).toHaveBeenCalledWith("foam", false);
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("offers choices as a dropdown", () => {
    const onChange = vi.fn();
    render(<ParamsPanel specs={specs} values={{ sky: "Dusk" }} onChange={onChange} onReset={() => {}} />);
    const sky = screen.getByRole("combobox", { name: "Sky" });
    expect(sky).toHaveProperty("value", "Dusk");
    fireEvent.change(sky, { target: { value: "Day" } });
    expect(onChange).toHaveBeenCalledWith("sky", "Day");
    // No presets, no preset picker.
    expect(screen.queryByRole("combobox", { name: "Preset" })).toBeNull();
  });

  it("applies presets and shows which one the values match", () => {
    const onPreset = vi.fn();
    const presets: Preset[] = [
      { name: "Gentle", values: { steepness: 0.2, foam: false } },
      { name: "Dusk", values: { sky: "Dusk" } },
    ];
    const { rerender } = render(
      <ParamsPanel
        specs={specs}
        values={{ steepness: 0.5 }}
        presets={presets}
        onChange={() => {}}
        onPreset={onPreset}
        onReset={() => {}}
      />,
    );
    const picker = screen.getByRole("combobox", { name: "Preset" });
    expect(picker).toHaveProperty("value", "");
    expect(screen.getByRole("option", { name: "Custom" })).toBeTruthy();
    fireEvent.change(picker, { target: { value: "Gentle" } });
    expect(onPreset).toHaveBeenCalledWith({ steepness: 0.2, foam: false });
    rerender(
      <ParamsPanel
        specs={specs}
        values={{ steepness: 0.2, foam: false, sky: "Day" }}
        presets={presets}
        onChange={() => {}}
        onPreset={onPreset}
        onReset={() => {}}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Preset" })).toHaveProperty("value", "Gentle");
    expect(screen.queryByRole("option", { name: "Custom" })).toBeNull();
  });

  it("renders nothing without parameters", () => {
    const { container } = render(
      <ParamsPanel specs={[]} values={{}} onChange={() => {}} onReset={() => {}} />,
    );
    expect(container.innerHTML).toBe("");
  });
});
