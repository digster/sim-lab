// Lab ergonomics (M3) in a real browser against the mocked core: editing
// and re-running, changes from other editors, search across algorithms,
// creating experiments and algorithms, snapshots and recording.

import { expect, type Page, test } from "@playwright/test";
import { callsNamed, openAlgorithm } from "./support";

const editor = (page: Page) => page.getByTestId("code-editor").locator(".cm-content");

/** Types at the end of the first line of the open file. */
async function typeOnFirstLine(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

test.describe("editing", () => {
  test("saving re-runs the algorithm with the current parameter values", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    // A parameter changed before the edit...
    const speed = page.getByRole("slider", { name: "Speed" });
    await speed.focus();
    await page.keyboard.press("ArrowRight");
    const changed = Number(await speed.inputValue());
    expect(changed).toBeGreaterThan(1);
    await expect(page.getByText("Read-only")).toHaveCount(0);

    await typeOnFirstLine(page, " // faster");
    const tab = page.getByRole("tab", { name: /sines\.frag/ });
    await expect(tab.getByRole("img", { name: "unsaved" })).toBeVisible();
    await expect(page.getByText("Edited · ⌘S saves and runs")).toBeVisible();

    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(tab.getByRole("img", { name: "unsaved" })).toHaveCount(0);
    const saves = await callsNamed(page, "saveSource");
    expect(saves).toHaveLength(1);
    expect(saves[0]?.args.slice(0, 3)).toEqual(["water-rendering", "sum-of-sines", "sines.frag"]);
    expect(String(saves[0]?.args[3])).toContain("// faster");

    // ...survives the re-run the watcher triggers.
    await expect
      .poll(async () => (await callsNamed(page, "openAlgorithm")).at(-1)?.args[2])
      .toMatchObject({ rerun: true, values: { speed: changed } });
    await expect(page.getByTestId("console-lines")).toContainText("compiled sines.frag");
  });

  test("an edit that does not compile keeps the last version running", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await typeOnFirstLine(page, "\n#error broken");
    await page.getByRole("button", { name: "Save", exact: true }).click();

    const banner = page.getByRole("alert");
    await expect(banner).toContainText("showing the last version that did");
    await expect(banner).toContainText("#error directive");
    await expect(page.getByText(/Live · 60 fps/)).toBeVisible();

    // Undo and save: the banner goes.
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(banner).toHaveCount(0);
  });

  test("a change made in another editor shows up and re-runs", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Gerstner Waves");
    await expect(editor(page)).toContainText("Gerstner waves: a sum");
    await page.evaluate(() =>
      window.__simlabMock?.touch?.(
        "water-rendering",
        "gerstner-waves",
        "water.vert",
        "// Rewritten elsewhere\nvoid main() {}\n",
      ),
    );
    await expect(editor(page)).toContainText("Rewritten elsewhere");
    await expect
      .poll(async () => (await callsNamed(page, "openAlgorithm")).at(-1)?.args[2])
      .toMatchObject({ rerun: true });
  });

  test("unsaved edits survive switching algorithms; Revert drops them", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await typeOnFirstLine(page, " // draft");
    const rail = page.getByRole("complementary");
    await rail.getByRole("button", { name: /Gerstner Waves/ }).click();
    await expect(editor(page)).toContainText("Gerstner waves");
    await rail.getByRole("button", { name: /Sum of Sines/ }).click();
    await expect(editor(page)).toContainText("// draft");

    await page.getByRole("button", { name: "Revert" }).click();
    await expect(editor(page)).not.toContainText("// draft");
    expect(await callsNamed(page, "saveSource")).toHaveLength(0);
  });

  test("Escape in the editor does not leave the screen", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await editor(page).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
  });
});

test.describe("search", () => {
  test("finds algorithms across experiments and opens them", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("searchbox", { name: "Search" }).fill("python");
    const results = page.getByRole("region", { name: /Algorithms/ });
    await expect(results.getByRole("button", { name: "Open FFT Ocean" })).toBeVisible();
    // The experiment holding it is listed too.
    await expect(page.getByRole("button", { name: "Open Water Rendering" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open Particle Systems" })).toHaveCount(0);

    await results.getByRole("button", { name: "Open FFT Ocean" }).click();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByText("FFT Ocean")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("no algorithm list without a search", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open Water Rendering" })).toBeVisible();
    await expect(page.getByRole("region", { name: /Algorithms/ })).toHaveCount(0);
  });
});

test.describe("scaffold", () => {
  test("a new experiment, then a new algorithm from a template", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New experiment" }).click();
    const dialog = page.getByRole("dialog", { name: "New experiment" });
    await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();

    // A title is required.
    await dialog.getByRole("button", { name: "Create experiment" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Give the experiment a title.");

    await dialog.getByRole("textbox", { name: "Title" }).fill("Reaction Diffusion");
    await expect(dialog).toContainText("experiments/reaction-diffusion");
    await dialog.getByRole("textbox", { name: "Tags" }).fill("Simulation, patterns");
    await dialog.getByRole("button", { name: "Create experiment" }).click();
    await expect(page.getByRole("heading", { name: "Reaction Diffusion" })).toBeVisible();
    expect((await callsNamed(page, "createExperiment"))[0]?.args).toEqual([
      "Reaction Diffusion",
      "",
      ["simulation", "patterns"],
    ]);

    await page.getByRole("button", { name: "New algorithm" }).click();
    const algDialog = page.getByRole("dialog", { name: "New algorithm" });
    await algDialog.getByRole("textbox", { name: "Title" }).fill("Gray-Scott");
    await algDialog.getByRole("radio", { name: /Python program/ }).check();
    await algDialog.getByRole("button", { name: "Create algorithm" }).click();

    // Straight into the new algorithm, running.
    await expect(page.getByRole("tab", { name: "main.py" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "pyproject.toml" })).toBeVisible();
    expect((await callsNamed(page, "createAlgorithm"))[0]?.args).toEqual([
      "reaction-diffusion",
      "Gray-Scott",
      "python-frames",
    ]);
  });

  test("an existing name is refused; Escape closes the dialog", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New experiment" }).click();
    const dialog = page.getByRole("dialog", { name: "New experiment" });
    await dialog.getByRole("textbox", { name: "Title" }).fill("Water rendering");
    await dialog.getByRole("button", { name: "Create experiment" }).click();
    await expect(dialog.getByRole("alert")).toContainText("already exists");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
  });
});

test.describe("captures", () => {
  test("snapshot, and a recording with a timer", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await page.getByRole("button", { name: "Save snapshot" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Snapshot saved" })).toBeVisible();

    await page.getByRole("button", { name: "Record video" }).click();
    const stop = page.getByRole("button", { name: "Stop recording" });
    await expect(stop).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("0:01")).toBeVisible({ timeout: 3000 });
    await stop.click();
    await expect(page.getByRole("status").filter({ hasText: /Recording saved \(0:0\d\)/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Record video" })).toBeVisible();
  });

  test("leaving the screen ends a recording", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await page.getByRole("button", { name: "Record video" }).click();
    await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open Sum of Sines" }).click();
    await expect(page.getByRole("button", { name: "Record video" })).toBeVisible();
  });
});
