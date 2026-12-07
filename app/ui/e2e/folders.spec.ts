// Gallery folders (folders.toml) against the mocked core, whose library has a
// "Cars" folder of five experiments beside two experiments in no folder.

import { expect, type Page, test } from "@playwright/test";
import { callsNamed } from "./support";

const CARS = ["Tyre Models", "Vehicle Handling", "Braking and ABS", "Gears", "Suspension"];

/** The experiment cards on the current screen, in order. */
const experimentCards = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: /^Open (?!folder )/ });

test.describe("gallery folders", () => {
  test("the first page shows a folder as a mosaic of its first four covers", async ({ page }) => {
    await page.goto("/");
    const folder = page.getByRole("button", { name: "Open folder Cars" });
    await expect(folder).toContainText("5 experiments · 5 algorithms");
    // Five experiments, four tiles, in the folder's order.
    const tiles = folder.locator("[data-tiles] img");
    await expect(tiles).toHaveCount(4);
    // The mock serves its thumbnails as data URLs, one colour per experiment.
    const sources = await tiles.evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
    expect(new Set(sources).size).toBe(4);
    await expect
      .poll(() => tiles.evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete)))
      .toBe(true);

    // Its experiments are inside it, not on the first page.
    await expect(page.getByRole("button", { name: "Open Tyre Models" })).toHaveCount(0);
    await expect(experimentCards(page)).toHaveText([/Particle Systems/, /Water Rendering/]);
  });

  test("a folder lists its experiments in order, and breadcrumbs lead back through it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open folder Cars" }).click();
    await expect(page.getByRole("heading", { name: "Cars", exact: true })).toBeVisible();
    await expect(page.getByText("How a car grips, turns, stops and rides.")).toBeVisible();
    await expect(experimentCards(page)).toHaveText(CARS.map((t) => new RegExp(t)));

    await page.getByRole("button", { name: "Open Braking and ABS" }).click();
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs).toHaveText(/Experiments.*Cars.*Braking and ABS/);
    await page.getByRole("button", { name: "Open Rule-Based ABS" }).click();
    await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
    await expect(crumbs).toHaveText(/Experiments.*Cars.*Braking and ABS.*Rule-Based ABS/);

    await crumbs.getByRole("button", { name: "Cars" }).click();
    await expect(page.getByRole("heading", { name: "Cars", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Experiments" }).click();
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
  });

  test("search looks inside folders and says where each result is filed", async ({ page }) => {
    await page.goto("/");
    const search = page.getByRole("searchbox", { name: "Search" });
    await search.fill("braking");
    await expect(page.getByRole("button", { name: "Open folder Cars" })).toHaveCount(0);
    const result = page.getByRole("button", { name: "Open Braking and ABS" });
    await expect(result).toBeVisible();
    await expect(result.locator("xpath=..")).toContainText("Cars");

    // A folder whose own title matches is listed first.
    await search.fill("cars");
    await expect(page.getByRole("button", { name: /^Open / }).first()).toHaveAccessibleName(
      "Open folder Cars",
    );

    // A tag looks through every experiment and shows no folders.
    await search.fill("");
    await page.getByRole("button", { name: "simulation" }).click();
    await expect(page.getByRole("button", { name: "Open folder Cars" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open Gears" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open Particle Systems" })).toBeVisible();
  });

  test("New folder: experiments in the order ticked, one moved out of another folder", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New folder" }).click();
    const dialog = page.getByRole("dialog", { name: "New folder" });
    await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
    await dialog.getByRole("button", { name: "Create folder" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Give the folder a title.");

    await dialog.getByRole("textbox", { name: "Title" }).fill("Favourites");
    await dialog.getByRole("searchbox", { name: "Filter experiments" }).fill("ge");
    await expect(dialog.getByRole("checkbox")).toHaveCount(1);
    // Enter filters; it does not submit.
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("checkbox", { name: /Gears/ }).check();
    await expect(dialog.getByText("Moves from Cars")).toBeVisible();
    await dialog.getByRole("searchbox", { name: "Filter experiments" }).fill("");
    await dialog.getByRole("checkbox", { name: /Water Rendering/ }).check();
    await expect(dialog.getByText("2 chosen")).toBeVisible();
    await dialog.getByRole("button", { name: "Create folder" }).click();

    await expect(page.getByRole("heading", { name: "Favourites" })).toBeVisible();
    await expect(experimentCards(page)).toHaveText([/Gears/, /Water Rendering/]);
    expect((await callsNamed(page, "createFolder"))[0]?.args).toEqual([
      "Favourites",
      "",
      ["gears", "water-rendering"],
    ]);

    await page.getByRole("button", { name: "Experiments" }).click();
    await expect(page.getByRole("button", { name: "Open folder Cars" })).toContainText("4 experiments");
    await expect(page.getByRole("button", { name: "Open folder Favourites" })).toBeVisible();
    await expect(experimentCards(page)).toHaveText([/Particle Systems/]);
  });

  test("Edit folder renames and reorders; deleting it keeps the experiments", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open folder Cars" }).click();
    await page.getByRole("button", { name: "Edit folder" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit folder" });
    // Its experiments come first, ticked, in its order.
    await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(5);
    await expect(dialog.getByRole("listitem").first()).toContainText("Tyre Models");
    await dialog.getByRole("textbox", { name: "Title" }).fill("Car Physics");
    // Untick and tick again: Tyre Models moves to the end.
    await dialog.getByRole("checkbox", { name: /Tyre Models/ }).uncheck();
    await dialog.getByRole("checkbox", { name: /Tyre Models/ }).check();
    await dialog.getByRole("checkbox", { name: /Gears/ }).uncheck();
    await dialog.getByRole("button", { name: "Save folder" }).click();
    await expect(dialog).toHaveCount(0);

    await expect(page.getByRole("heading", { name: "Car Physics" })).toBeVisible();
    await expect(experimentCards(page)).toHaveText([
      /Vehicle Handling/,
      /Braking and ABS/,
      /Suspension/,
      /Tyre Models/,
    ]);
    expect((await callsNamed(page, "updateFolder"))[0]?.args).toEqual([
      "cars",
      "Car Physics",
      "How a car grips, turns, stops and rides.",
      ["handling", "braking", "suspension", "tyres"],
    ]);

    await page.getByRole("button", { name: "Edit folder" }).click();
    await dialog.getByRole("button", { name: "Delete folder" }).click();
    // A second press confirms.
    await expect(page.getByRole("heading", { name: "Car Physics" })).toBeVisible();
    await dialog.getByRole("button", { name: "Delete, keep experiments" }).click();
    await expect(page.getByRole("heading", { name: "Experiments" })).toBeVisible();
    expect((await callsNamed(page, "deleteFolder"))[0]?.args).toEqual(["cars"]);
    await expect(page.getByRole("button", { name: /^Open folder / })).toHaveCount(0);
    await expect(experimentCards(page)).toHaveCount(7);
  });

  test("a new experiment made in a folder is filed there", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open folder Cars" }).click();
    await page.getByRole("button", { name: "New experiment" }).click();
    const dialog = page.getByRole("dialog", { name: "New experiment" });
    await expect(dialog.getByRole("combobox", { name: "Folder" })).toHaveValue("cars");
    await dialog.getByRole("textbox", { name: "Title" }).fill("Tyre Wear");
    await dialog.getByRole("button", { name: "Create experiment" }).click();

    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs).toHaveText(/Experiments.*Cars.*Tyre Wear/);
    expect((await callsNamed(page, "createExperiment"))[0]?.args).toEqual(["Tyre Wear", "", [], "cars"]);
    await crumbs.getByRole("button", { name: "Cars" }).click();
    await expect(experimentCards(page).last()).toHaveText(/Tyre Wear/);
  });

  test("Escape closes the folder dialog and changes nothing", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New folder" }).click();
    const dialog = page.getByRole("dialog", { name: "New folder" });
    await dialog.getByRole("textbox", { name: "Title" }).fill("Never Mind");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await callsNamed(page, "createFolder")).toHaveLength(0);
  });
});
