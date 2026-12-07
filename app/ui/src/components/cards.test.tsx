import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CoreContext } from "../core";
import type { CoreApi } from "../core/api";
import type { FolderCover } from "../core/bindings/FolderCover";
import { FolderMosaic, folderCount } from "./cards";

// Only thumbnailUrl is used by the mosaic.
const core = {
  thumbnailUrl: (experiment: string, thumbnail: { algorithmId: string }) =>
    `lab://thumb/${experiment}/${thumbnail.algorithmId}`,
} as unknown as CoreApi;

const covers = (n: number): FolderCover[] =>
  Array.from({ length: n }, (_, i) => ({
    experimentId: `e${i + 1}`,
    thumbnail: { algorithmId: "a", version: "1" },
  }));

function mosaic(n: number) {
  const { container } = render(
    <CoreContext.Provider value={core}>
      <FolderMosaic covers={covers(n)} />
    </CoreContext.Provider>,
  );
  const grid = container.firstElementChild as HTMLElement;
  return { grid, images: Array.from(grid.querySelectorAll("img")).map((img) => img.getAttribute("src")) };
}

describe("FolderMosaic", () => {
  it("shows the first four covers in a 2 × 2 grid, in order", () => {
    const { grid, images } = mosaic(6);
    expect(grid.dataset.tiles).toBe("4");
    expect(images).toEqual(["lab://thumb/e1/a", "lab://thumb/e2/a", "lab://thumb/e3/a", "lab://thumb/e4/a"]);
    expect(grid.className).toContain("grid-cols-2 grid-rows-2");
  });

  it("lays out three, two and one cover to fill the frame", () => {
    const three = mosaic(3);
    expect(three.images).toHaveLength(3);
    // The first spans both rows on the left.
    expect(three.grid.className).toContain("[&>*:first-child]:row-span-2");

    const two = mosaic(2);
    expect(two.images).toHaveLength(2);
    expect(two.grid.className).toContain("grid-cols-2");
    expect(two.grid.className).not.toContain("grid-rows-2");

    const one = mosaic(1);
    expect(one.images).toHaveLength(1);
    expect(one.grid.className).not.toContain("grid-cols-2");
  });

  it("shows a folder glyph when no experiment has a cover", () => {
    const { grid, images } = mosaic(0);
    expect(images).toHaveLength(0);
    expect(grid.dataset.tiles).toBe("0");
    expect(grid.querySelector("svg")).not.toBeNull();
  });
});

describe("folderCount", () => {
  it("says what a folder holds", () => {
    expect(folderCount(12, 45)).toBe("12 experiments · 45 algorithms");
    expect(folderCount(1, 1)).toBe("1 experiment · 1 algorithm");
    expect(folderCount(0, 0)).toBe("Empty");
  });
});
