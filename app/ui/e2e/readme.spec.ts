// READMEs in the app: the About tab of the algorithm screen, the About
// section of the experiment page, and where their links lead. The mocked
// core's READMEs (src/core/mock.ts) link the way real ones do: relative
// paths between folders, and web links.

import { expect, type Page, test } from "@playwright/test";
import { callsNamed, openAlgorithm } from "./support";

const about = (page: Page) => page.getByRole("tabpanel", { name: "About" });
const selectedTab = (page: Page) => page.getByRole("tab", { selected: true });
const rail = (page: Page) => page.getByRole("complementary");

test.describe("algorithm README", () => {
  test("opens first, in the About tab", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await expect(selectedTab(page)).toHaveText("About");
    await expect(about(page).getByRole("heading", { name: "Sum of Sines", level: 1 })).toBeVisible();
    await expect(about(page).locator("pre code.language-glsl")).toContainText("h(p, t)");
    // Nothing to save or copy on a README.
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy code" })).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "README.md" })).toBeVisible();
  });

  test("a link to a source file opens its tab", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await about(page).getByRole("link", { name: "sines.frag" }).click();
    await expect(selectedTab(page)).toHaveText("sines.frag");
    await expect(page.getByTestId("code-editor")).toContainText("void main()");
    // `./algorithm.toml` resolves to the same file name.
    await page.getByRole("tab", { name: "About" }).click();
    await about(page).getByRole("link", { name: "the manifest" }).click();
    await expect(selectedTab(page)).toHaveText("algorithm.toml");
  });

  test("a link to another README opens that algorithm or the experiment", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await about(page).getByRole("link", { name: "Gerstner Waves" }).click();
    await expect(page.getByRole("navigation").getByText("Gerstner Waves")).toBeVisible();
    await expect(about(page).getByRole("heading", { name: "Gerstner Waves", level: 1 })).toBeVisible();
    // The rail replaces, so Back still leads to the experiment.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Water Rendering", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Open Sum of Sines" }).click();
    await about(page).getByRole("link", { name: "the experiment" }).click();
    await expect(page.getByRole("region", { name: "About this experiment" })).toBeVisible();
  });

  test("a web link opens in the browser, not in the app", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    const url = page.url();
    await about(page).getByRole("link", { name: "an article" }).click();
    await expect
      .poll(async () => (await callsNamed(page, "openExternal")).map((c) => c.args[0]))
      .toEqual(["https://example.com/sines"]);
    expect(page.url()).toBe(url);
    await expect(about(page)).toBeVisible();
  });

  test("picking a code tab carries over to the next algorithm, and About brings it back", async ({
    page,
  }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await page.getByRole("tab", { name: "sines.frag" }).click();
    await rail(page)
      .getByRole("button", { name: /Gerstner Waves/ })
      .click();
    await expect(selectedTab(page)).toHaveText("water.vert");

    // No README, no About tab; that is not a choice, so nothing carries over.
    await rail(page)
      .getByRole("button", { name: /Ripples/ })
      .click();
    await expect(page.getByRole("tab", { name: "About" })).toHaveCount(0);
    await expect(selectedTab(page)).toHaveText("main.js");

    await rail(page)
      .getByRole("button", { name: /FFT Ocean/ })
      .click();
    await expect(selectedTab(page)).toHaveText("main.py");
    await page.getByRole("tab", { name: "About" }).click();
    await rail(page)
      .getByRole("button", { name: /Gerstner Waves/ })
      .click();
    await expect(selectedTab(page)).toHaveText("About");
  });

  test("a README edited on disk updates without re-running", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await expect(about(page)).toContainText("The simplest wave model");
    const opens = (await callsNamed(page, "openAlgorithm")).length;
    await page.evaluate(() =>
      window.__simlabMock?.touch?.(
        "water-rendering",
        "sum-of-sines",
        "README.md",
        "<h1>Sum of Sines</h1>\n<p>Rewritten elsewhere.</p>\n",
      ),
    );
    await expect(about(page)).toContainText("Rewritten elsewhere.");
    expect(await callsNamed(page, "openAlgorithm")).toHaveLength(opens);
  });
});

test.describe("experiment README", () => {
  test("appears below the algorithms, without repeating the title", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Water Rendering" }).click();
    const section = page.getByRole("region", { name: "About this experiment" });
    await expect(section.getByRole("heading", { name: "The algorithms" })).toBeVisible();
    await expect(section.getByRole("heading", { name: "Water Rendering" })).toBeHidden();
    // Relative images are served from the experiment's folder.
    await expect(section.getByRole("img", { name: "Wave diagram" })).toHaveAttribute(
      "src",
      /#water-rendering\/diagram\.png$/,
    );

    // An experiment without a README has no such section.
    await page.getByRole("button", { name: "Experiments" }).click();
    await page.getByRole("button", { name: "Open Particle Systems" }).click();
    await expect(page.getByRole("button", { name: "Open Boids" })).toBeVisible();
    await expect(page.getByRole("region", { name: "About this experiment" })).toHaveCount(0);
  });

  test("its links open algorithms; a folder that is not one goes nowhere", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Water Rendering" }).click();
    const section = page.getByRole("region", { name: "About this experiment" });

    await section.getByRole("link", { name: "Ocean Spectra" }).click();
    await expect(section).toBeVisible();

    await section.getByRole("link", { name: "Gerstner Waves" }).click();
    await expect(about(page).getByRole("heading", { name: "Gerstner Waves", level: 1 })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(section).toBeVisible();
  });
});
