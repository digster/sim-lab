import { describe, expect, it } from "vitest";
import { minimalChange, tabLabel } from "./CodePane";

/** Applies a change the way CodeMirror would. */
function apply(text: string, change: ReturnType<typeof minimalChange>): string {
  return change ? text.slice(0, change.from) + change.insert + text.slice(change.to) : text;
}

describe("minimal changes for outside edits", () => {
  it("replaces only what differs", () => {
    const before = "void main() {\n    a = 1;\n}\n";
    const after = "void main() {\n    a = 2;\n}\n";
    const change = minimalChange(before, after);
    expect(change).toEqual({ from: 22, to: 23, insert: "2" });
    expect(apply(before, change)).toBe(after);
  });

  it("handles insertions, deletions and no change", () => {
    const pairs: [string, string][] = [
      ["abc", "abXc"],
      ["abXc", "abc"],
      ["", "new"],
      ["old", ""],
      ["aaaa", "aa"],
      ["same", "same"],
    ];
    for (const [a, b] of pairs) {
      expect(apply(a, minimalChange(a, b))).toBe(b);
    }
    expect(minimalChange("same", "same")).toBeNull();
  });
});

describe("tab labels", () => {
  it("shows shared files by their folder, not the path up to it", () => {
    expect(tabLabel("../shared/grid.ts")).toBe("shared/grid.ts");
    expect(tabLabel("src/main.rs")).toBe("src/main.rs");
  });
});
