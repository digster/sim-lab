// End-to-end flows in a real browser against the mocked core (src/core/mock.ts).
// The mock records every call on window.__simlabMock, so tests can check what
// the interface asked the core to do.

import { expect, test } from "@playwright/test";
import { callsNamed, openAlgorithm, paneRect } from "./support";

test.describe("gallery", () => {
  test("lists experiments and filters by tag and search", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
    const cards = page.getByRole("button", { name: /^Open / });
    await expect(cards).toHaveCount(2);

    await page.getByRole("button", { name: "graphics" }).click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Open Water Rendering" })).toBeVisible();
    await page.getByRole("button", { name: "All" }).click();

    await page.getByRole("searchbox", { name: "Search" }).fill("flock");
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Open Particle Systems" })).toBeVisible();

    await page.getByRole("searchbox", { name: "Search" }).fill("nothing like this");
    await expect(page.getByText("Nothing matches")).toBeVisible();
  });
});

test.describe("navigation", () => {
  test("gallery to experiment to algorithm and back", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs).toContainText("Experiments");
    await expect(crumbs).toContainText("Water Rendering");
    await expect(crumbs.getByText("Gerstner Waves")).toHaveAttribute("aria-current", "page");

    // The rail switches algorithms in place...
    await page
      .getByRole("complementary")
      .getByRole("button", { name: /Sum of Sines/ })
      .click();
    await expect(crumbs.getByText("Sum of Sines")).toHaveAttribute("aria-current", "page");
    // ...and Escape still goes back to the experiment.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Water Rendering" })).toBeVisible();

    await page.getByRole("button", { name: "Experiments" }).click();
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
  });

  test("leaving the algorithm screen removes the pane and closes the algorithm", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await expect.poll(() => paneRect(page)).not.toBeNull();
    await page.keyboard.press("Escape");
    await expect.poll(() => paneRect(page)).toBeNull();
    expect((await callsNamed(page, "closeAlgorithm")).length).toBeGreaterThan(0);
  });
});

test.describe("algorithm view", () => {
  test("shows each source file in its tab", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    // The README comes first.
    await expect(page.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "water.vert" }).click();
    const editor = page.getByTestId("code-editor");
    await expect(editor).toContainText("vec3 gerstner(");
    await page.getByRole("tab", { name: "water.frag" }).click();
    await expect(page.getByRole("tab", { name: "water.frag" })).toHaveAttribute("aria-selected", "true");
    await expect(editor).toContainText("fragColor");
  });

  test("reports the pane rectangle in CSS pixels with the pixel ratio", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    const box = await page.getByRole("region", { name: "Output", exact: true }).boundingBox();
    await expect.poll(() => paneRect(page)).not.toBeNull();
    const rect = (await paneRect(page)) as {
      x: number;
      y: number;
      width: number;
      height: number;
      scale: number;
    };
    expect(box).not.toBeNull();
    expect(Math.abs(rect.x - (box?.x ?? 0))).toBeLessThan(1);
    expect(Math.abs(rect.width - (box?.width ?? 0))).toBeLessThan(1);
    expect(rect.scale).toBeGreaterThan(0);
  });

  test("forwards pointer input in drawable pixels", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    const box = await page.getByRole("region", { name: "Output", exact: true }).boundingBox();
    if (!box) throw new Error("no pane");
    await page.mouse.move(box.x + 100, box.y + 50);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 70);
    await page.mouse.up();
    const pointer = (await callsNamed(page, "sendPointer")).map(
      (c) => c.args[0] as { kind: string; x: number; y: number },
    );
    const scale = await page.evaluate(() => window.devicePixelRatio);
    const down = pointer.find((p) => p.kind === "down");
    expect(down?.x).toBeCloseTo(100 * scale, 0);
    expect(down?.y).toBeCloseTo(50 * scale, 0);
    expect(pointer.some((p) => p.kind === "move")).toBe(true);
    expect(pointer.some((p) => p.kind === "up")).toBe(true);
    await expect(page.getByText("Drag to orbit · scroll to zoom")).toBeVisible();
  });

  test("parameter controls send values and reset to defaults", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    const steepness = page.getByRole("slider", { name: "Steepness" });
    await steepness.fill("0.8");
    await expect.poll(async () => (await callsNamed(page, "setParams")).length).toBeGreaterThan(0);
    const last = (await callsNamed(page, "setParams")).at(-1)?.args[0] as Record<string, unknown>;
    expect(last.steepness).toBe(0.8);
    expect(last.wavelength).toBe(24);

    await page.getByRole("checkbox", { name: "Foam" }).uncheck();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(steepness).toHaveValue("0.5");
    await expect(page.getByRole("checkbox", { name: "Foam" })).toBeChecked();
  });

  test("a dropdown sends its option and a preset sets several values", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    const preset = page.getByRole("combobox", { name: "Preset" });
    // The defaults match no preset.
    await expect(preset).toHaveValue("");
    await preset.selectOption("Storm");
    await expect(page.getByRole("slider", { name: "Steepness" })).toHaveValue("0.9");
    await expect(page.getByRole("combobox", { name: "Sky" })).toHaveValue("Dusk");
    await expect(preset).toHaveValue("Storm");
    await expect
      .poll(async () => (await callsNamed(page, "setParams")).at(-1)?.args[0])
      .toMatchObject({
        steepness: 0.9,
        wavelength: 18,
        sky: "Dusk",
        foam: true,
      });

    // Changing a value it sets leaves the preset (Custom again).
    await page.getByRole("combobox", { name: "Sky" }).selectOption("Day");
    await expect(preset).toHaveValue("");
    await expect
      .poll(async () => (await callsNamed(page, "setParams")).at(-1)?.args[0])
      .toMatchObject({ sky: "Day" });
  });

  test("status, pause and thumbnail capture", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await expect(page.getByText(/Live · 60 fps/)).toBeVisible();
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Resume" }).click();
    await page.getByRole("button", { name: "Use current frame as thumbnail" }).click();
    await expect(page.getByTestId("console-lines")).toContainText("thumbnail saved for Sum of Sines");
  });

  test("a broken manifest shows why it is not running, in the pane and the console", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Broken Manifest");
    await expect(page.getByText("This algorithm is not running")).toBeVisible();
    await expect(page.getByText("expected `=`, found newline")).toBeVisible();
    await expect(page.getByTestId("console-lines")).toContainText("manifest has errors");
    await expect(page.getByRole("button", { name: "Pause" })).toBeDisabled();
  });

  test("a native program shows its build, then runs", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "FFT Ocean");
    const console = page.getByTestId("console-lines");
    await expect(console).toContainText("$ uv sync --quiet");
    await expect(console).toContainText("$ uv run --quiet python main.py");
    await expect(page.getByText(/Live · 30 fps/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Restart" })).toBeEnabled();
  });

  test("a missing tool is named on the card and when opened", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Water Rendering" }).click();
    await expect(page.getByRole("button", { name: "Open Caustics" })).toContainText("Needs cmake");
    await page.getByRole("button", { name: "Open Caustics" }).click();
    await expect(page.getByText("This algorithm is not running")).toBeVisible();
    await expect(page.getByTestId("console-lines")).toContainText("`cmake` is not installed");
  });

  test("focus mode hides the rail and code pane", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await page.getByRole("button", { name: "Focus on output" }).click();
    await expect(page.getByRole("region", { name: "Code", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Code", exact: true })).toBeVisible();
  });
});
