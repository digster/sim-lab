// End-to-end flows in a real browser against the mocked core (src/core/mock.ts).
// The mock records every call on window.__simlabMock, so tests can check what
// the interface asked the core to do.

import { expect, test } from "@playwright/test";
import { callsNamed, openAlgorithm, paneMismatch, paneRect } from "./support";

test.describe("gallery", () => {
  test("lists experiments and filters by tag and search", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
    const cards = page.getByRole("button", { name: /^Open / });
    // The Cars folder, then the two experiments in no folder.
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toHaveAccessibleName("Open folder Cars");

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

  test("folds a long tag list to two rows and keeps the chosen tag in sight", async ({ page }) => {
    // The mock library has two tags; an experiment with sixty more makes the
    // list long enough to fold, as a real library does.
    const many = Array.from({ length: 60 }, (_, i) => `topic ${String(i + 1).padStart(2, "0")}`);
    await page.goto("/");
    await page.getByRole("button", { name: "New experiment" }).click();
    const dialog = page.getByRole("dialog", { name: "New experiment" });
    await dialog.getByRole("textbox", { name: "Title" }).fill("Many Tags");
    await dialog.getByRole("textbox", { name: "Tags" }).fill(many.join(", "));
    await dialog.getByRole("button", { name: "Create experiment" }).click();
    await expect(page.getByRole("heading", { name: "Many Tags" })).toBeVisible();
    await page.getByRole("button", { name: "Experiments" }).click();

    const filter = page.getByRole("group", { name: "Filter by tag" });
    // Found by its state rather than its name, which changes on each click.
    const toggle = filter.locator("button[aria-expanded]");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveText(/^Show \d+ more$/);
    // Two rows of 40px chips with an 8px gap: the fold is at most 88px tall.
    expect((await filter.boundingBox())?.height).toBeLessThanOrEqual(88);
    await expect(filter.getByRole("button", { name: "All" })).toBeVisible();
    await expect(filter.getByRole("button", { name: "topic 60" })).toBeHidden();

    // The hidden count matches what is actually out of sight.
    const shown = await filter.locator("button[aria-pressed]:not([inert])").count();
    await expect(toggle).toHaveText(`Show ${many.length + 3 - shown} more`);

    await toggle.click();
    await expect(toggle).toHaveText("Show less");
    await filter.getByRole("button", { name: "topic 60" }).click();
    await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(1);

    // Folding again keeps the active filter visible, right after "All".
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const chosen = filter.getByRole("button", { name: "topic 60" });
    await expect(chosen).toBeVisible();
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
    await expect(filter.locator("button[aria-pressed]").nth(1)).toHaveText("topic 60");

    // A narrower window fits fewer chips, so more are folded away.
    const before = await filter.locator("button[aria-pressed]:not([inert])").count();
    await page.setViewportSize({ width: 800, height: 900 });
    await expect.poll(() => filter.locator("button[aria-pressed]:not([inert])").count()).toBeLessThan(before);
    await expect(chosen).toBeVisible();

    // Chips that grow inside a box of the same size (a web font arriving
    // late) also fold more away, though the list itself never resized.
    const narrow = await filter.locator("button[aria-pressed]:not([inert])").count();
    await page.addStyleTag({ content: "fieldset button[aria-pressed] { font-size: 20px; }" });
    await expect.poll(() => filter.locator("button[aria-pressed]:not([inert])").count()).toBeLessThan(narrow);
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
    // Compared until they agree, not once: the layout settles after the
    // pane appears (the rail beside the code arrives with the experiment's
    // data and moves the pane 133 px), and a box measured before that is
    // stale, which made this test flaky under load.
    await expect.poll(() => paneMismatch(page)).toBeLessThan(1);
    const rect = (await paneRect(page)) as { scale: number };
    expect(rect.scale).toBeGreaterThan(0);
  });

  test("reports the pane rectangle when the pane moves without resizing", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await expect.poll(() => paneMismatch(page)).toBeLessThan(1);
    // A transform moves the pane but changes no size, so no ResizeObserver
    // fires: the report has to notice the move itself.
    const wrapper = page.getByRole("region", { name: "Output", exact: true }).locator("..");
    await wrapper.evaluate((el) => {
      (el as HTMLElement).style.transform = "translate(37px, 23px)";
    });
    await expect.poll(() => paneMismatch(page)).toBeLessThan(1);
    // And back.
    await wrapper.evaluate((el) => {
      (el as HTMLElement).style.transform = "";
    });
    await expect.poll(() => paneMismatch(page)).toBeLessThan(1);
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
