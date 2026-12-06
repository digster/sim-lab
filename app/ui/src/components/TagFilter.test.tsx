import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chipsInRows, FOLDED_ROWS, TagFilter } from "./TagFilter";

describe("chipsInRows", () => {
  it("counts the chips before the first row past the limit", () => {
    // Rows start where the top moves down: 3 chips, then 2, then 2.
    const tops = [0, 0, 0, 48, 48, 96, 96];
    expect(chipsInRows(tops, 1)).toBe(3);
    expect(chipsInRows(tops, 2)).toBe(5);
    expect(chipsInRows(tops, 3)).toBe(7);
  });

  it("treats a pixel of rounding as the same row", () => {
    expect(chipsInRows([0, 1, 0, 49, 48], 1)).toBe(3);
  });

  it("handles empty and single-row lists", () => {
    expect(chipsInRows([], 2)).toBe(0);
    expect(chipsInRows([4, 4, 4], 2)).toBe(3);
  });
});

// jsdom does no layout, so every offsetTop is 0. Fake a flex-wrap list with
// PER_ROW chips a row: a chip's top follows from its place among its siblings.
const PER_ROW = 4;
const ROW = 48;
let restore: PropertyDescriptor | undefined;
beforeAll(() => {
  restore = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetTop");
  Object.defineProperty(HTMLElement.prototype, "offsetTop", {
    configurable: true,
    get(this: HTMLElement) {
      const siblings = this.parentElement ? Array.from(this.parentElement.children) : [this];
      return Math.floor(siblings.indexOf(this) / PER_ROW) * ROW;
    },
  });
});
afterAll(() => {
  if (restore) Object.defineProperty(HTMLElement.prototype, "offsetTop", restore);
});

const many = Array.from({ length: 20 }, (_, i) => `tag ${String(i).padStart(2, "0")}`);
const chip = (name: string) => screen.getByText(name, { selector: "button" });

describe("TagFilter", () => {
  it("shows every tag and no toggle when they fit", () => {
    render(<TagFilter tags={["graphics", "simulation"]} selected={null} onSelect={() => {}} />);
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "graphics" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /more|less/ })).toBeNull();
  });

  it("folds to its first rows and unfolds on the toggle", () => {
    render(<TagFilter tags={many} selected={null} onSelect={() => {}} />);
    // "All" plus 20 tags is 21 chips; FOLDED_ROWS rows of PER_ROW fit.
    const fit = FOLDED_ROWS * PER_ROW;
    const toggle = screen.getByRole("button", { name: `Show ${21 - fit} more` });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // The toggle names the list it controls.
    expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")?.children).toHaveLength(21);

    // Chips past the fold are inert: unreachable by Tab and by assistive tech.
    expect(chip(many[fit - 2] as string).hasAttribute("inert")).toBe(false);
    expect(chip(many[fit - 1] as string).hasAttribute("inert")).toBe(true);
    expect(chip(many[19] as string).hasAttribute("inert")).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Show less");
    expect(chip(many[19] as string).hasAttribute("inert")).toBe(false);

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe(`Show ${21 - fit} more`);
    expect(chip(many[19] as string).hasAttribute("inert")).toBe(true);
  });

  it("reports the chosen tag, and null for All", () => {
    const onSelect = vi.fn();
    render(<TagFilter tags={many} selected={null} onSelect={onSelect} />);
    fireEvent.click(chip("tag 01"));
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onSelect.mock.calls).toEqual([["tag 01"], [null]]);
  });

  it("keeps a selected tag in sight when folding: it moves up next to All", () => {
    const { rerender } = render(<TagFilter tags={many} selected={null} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /more/ }));
    // Picked while expanded, from the last row.
    rerender(<TagFilter tags={many} selected="tag 19" onSelect={() => {}} />);
    const list = () => Array.from(chip("All").parentElement?.children ?? [], (el) => el.textContent);
    expect(list()[20]).toBe("tag 19");

    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(list().slice(0, 3)).toEqual(["All", "tag 19", "tag 00"]);
    expect(chip("tag 19").hasAttribute("inert")).toBe(false);
    expect(chip("tag 19").getAttribute("aria-pressed")).toBe("true");

    // Expanded again, the list is back in alphabetical order.
    fireEvent.click(screen.getByRole("button", { name: /more/ }));
    expect(list()[20]).toBe("tag 19");
  });

  it("leaves a selected tag that is already in sight where it is", () => {
    render(<TagFilter tags={many} selected="tag 02" onSelect={() => {}} />);
    const list = Array.from(chip("All").parentElement?.children ?? [], (el) => el.textContent);
    expect(list.slice(0, 4)).toEqual(["All", "tag 00", "tag 01", "tag 02"]);
  });
});
