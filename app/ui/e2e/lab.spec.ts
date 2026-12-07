// Lab ergonomics (M3) in a real browser against the mocked core: editing
// and re-running, changes from other editors, search across algorithms,
// creating experiments and algorithms, snapshots and recording.

import { expect, type Page, test } from "@playwright/test";
import { callsNamed, openAlgorithm } from "./support";

const editor = (page: Page) => page.getByTestId("code-editor").locator(".cm-content");

/** Opens an algorithm and brings a source file in front of its README. */
async function openFile(page: Page, experiment: string, algorithm: string, file: string) {
  await openAlgorithm(page, experiment, algorithm);
  await page.getByRole("tab", { name: file }).click();
}

/** Types at the end of the first line of the open file. */
async function typeOnFirstLine(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

test.describe("editing", () => {
  test("saving re-runs the algorithm with the current parameter values", async ({ page }) => {
    await openFile(page, "Water Rendering", "Sum of Sines", "sines.frag");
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
    await openFile(page, "Water Rendering", "Sum of Sines", "sines.frag");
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
    await openFile(page, "Water Rendering", "Gerstner Waves", "water.vert");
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
    // Having picked a code tab, the next algorithms open on their code too.
    await openFile(page, "Water Rendering", "Sum of Sines", "sines.frag");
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
    await openFile(page, "Water Rendering", "Sum of Sines", "sines.frag");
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
      // No gallery folder: on the first page.
      null,
    ]);

    await page.getByRole("button", { name: "New algorithm" }).click();
    const algDialog = page.getByRole("dialog", { name: "New algorithm" });
    await algDialog.getByRole("textbox", { name: "Title" }).fill("Gray-Scott");
    await algDialog.getByRole("radio", { name: /Python program \(CPU frames\)/ }).check();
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

test.describe("web sketches", () => {
  test("run in a worker, take pointer input and report status", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Ripples");
    const consoleLines = page.getByTestId("console-lines");
    await expect(consoleLines).toContainText(/sketch ready \d+x\d+/);
    await expect(page.getByText(/Live · \d+ fps/)).toBeVisible();
    await expect(consoleLines).not.toContainText("[vite]");

    const pane = page.getByTestId("output-pane");
    const box = await pane.boundingBox();
    if (!box) throw new Error("no pane");
    await page.mouse.click(box.x + 50, box.y + 40);
    const ratio = await page.evaluate(() => window.devicePixelRatio);
    await expect(consoleLines).toContainText(`drop at ${50 * ratio},${40 * ratio}`);
    // Pointer input stays in the page; the core is not involved.
    expect(await callsNamed(page, "sendPointer")).toHaveLength(0);

    // Recording is for GPU output.
    await expect(page.getByRole("button", { name: /Record video/ })).toBeDisabled();
  });

  test("snapshots and thumbnails send the sketch's frame as PNG", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Ripples");
    await expect(page.getByText(/Live · \d+ fps/)).toBeVisible();
    await page.getByRole("button", { name: "Save snapshot" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Snapshot saved" })).toBeVisible();
    await page.getByRole("button", { name: "Use current frame as thumbnail" }).click();
    await expect(page.getByRole("button", { name: "Thumbnail saved" })).toBeVisible();
    for (const name of ["saveSnapshot", "captureThumbnail"]) {
      const sent = (await callsNamed(page, name))[0]?.args[0] as { bytes: number; signature: string };
      expect(sent.signature).toBe("PNG");
      expect(sent.bytes).toBeGreaterThan(100);
    }
  });

  test("an error stops the sketch with its location; Restart runs it again", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Ripples");
    await expect(page.getByTestId("console-lines")).toContainText("sketch ready");
    await page.evaluate(() =>
      window.__simlabMock?.touch?.(
        "water-rendering",
        "ripples",
        "main.js",
        "export function draw(lab) {\n  lab.notAFunction();\n}\n",
      ),
    );
    const overlay = page.getByText("This algorithm is not running").locator("..");
    await expect(overlay).toContainText(/main\.js:2:\d+: TypeError/);
    await expect(page.getByText(/Error/).first()).toBeVisible();

    // Fixed on disk: the re-run starts a fresh worker.
    await page.evaluate(() =>
      window.__simlabMock?.touch?.(
        "water-rendering",
        "ripples",
        "main.js",
        "export function setup() { console.log('fixed'); }\nexport function draw() {}\n",
      ),
    );
    await expect(page.getByTestId("console-lines")).toContainText("fixed");
    await expect(overlay).toHaveCount(0);

    await page.getByRole("button", { name: "Restart" }).click();
    await expect(page.getByTestId("console-lines").getByText("fixed")).toHaveCount(2);
  });
});

test.describe("comparison", () => {
  async function compare(page: Page, first: string, second: string) {
    await openAlgorithm(page, "Water Rendering", first);
    await page.getByRole("combobox", { name: "Compare with" }).selectOption({ label: second });
    await expect(page.getByRole("region", { name: `Output: ${second}` })).toBeVisible();
  }

  test("two algorithms run side by side, each in its own slot", async ({ page }) => {
    await compare(page, "Sum of Sines", "Gerstner Waves");
    await expect(page.getByRole("region", { name: "Output: Sum of Sines" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(
      "Sum of Sines vs Gerstner Waves",
    );

    const opens = await callsNamed(page, "openAlgorithm");
    expect(
      opens.some((c) => c.args[1] === "gerstner-waves" && (c.args[2] as { slot?: number }).slot === 1),
    ).toBe(true);
    // The panes are the same size, so linked cameras line up.
    await expect
      .poll(() =>
        page.evaluate(() => window.__simlabMock?.paneRects.map((r) => JSON.stringify(r && { ...r, x: 0 }))),
      )
      .toEqual([expect.any(String), expect.any(String)]);
    const [a, b] = (await page.evaluate(() => window.__simlabMock?.paneRects)) as {
      width: number;
      height: number;
    }[];
    expect(a?.width).toBe(b?.width);
    expect(a?.height).toBe(b?.height);

    // Console lines say which output they came from.
    const consoleLines = page.getByTestId("console-lines");
    await expect(consoleLines).toContainText("Gerstner Waves [shader] Gerstner Waves: compiled");
  });

  test("shared controls: pause, restart, linked cameras", async ({ page }) => {
    await compare(page, "Sum of Sines", "Gerstner Waves");
    await expect(page.getByText(/Live · 60 fps/)).toHaveCount(2);

    await page.getByRole("button", { name: "Pause both" }).click();
    await expect(page.getByText("Paused", { exact: true })).toHaveCount(2);
    const pauses = (await callsNamed(page, "setPaused")).map((c) => c.args);
    expect(pauses).toEqual(
      expect.arrayContaining([
        [true, 0],
        [true, 1],
      ]),
    );
    await page.getByRole("button", { name: "Resume both" }).click();
    await page.getByRole("button", { name: "Restart both" }).click();
    expect((await callsNamed(page, "restart")).map((c) => c.args[0]).sort()).toEqual([0, 1]);

    // Linked (the default): a drag in one pane steers both.
    const pane = page.getByRole("region", { name: "Output: Gerstner Waves" });
    const box = await pane.boundingBox();
    if (!box) throw new Error("no pane");
    await page.mouse.click(box.x + 30, box.y + 30);
    const slotsOf = async () =>
      new Set(
        (await callsNamed(page, "sendPointer"))
          .filter((c) => (c.args[0] as { kind: string }).kind === "down")
          .map((c) => c.args[1]),
      );
    expect(await slotsOf()).toEqual(new Set([0, 1]));

    // Unlinked: only the pane under the pointer.
    await page.getByRole("button", { name: "Unlink cameras" }).click();
    const before = (await callsNamed(page, "sendPointer")).length;
    await page.mouse.click(box.x + 40, box.y + 40);
    const after = (await callsNamed(page, "sendPointer")).slice(before);
    expect(new Set(after.map((c) => c.args[1]))).toEqual(new Set([1]));
  });

  test("leaving the comparison closes the second output; Escape leaves it first", async ({ page }) => {
    await compare(page, "Sum of Sines", "Gerstner Waves");
    await page.getByRole("button", { name: "Exit comparison" }).click();
    await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__simlabMock?.paneRects[1])).toBeNull();
    expect((await callsNamed(page, "closeAlgorithm")).some((c) => c.args[0] === 1)).toBe(true);

    await page.getByRole("combobox", { name: "Compare with" }).selectOption({ label: "Gerstner Waves" });
    await expect(page.getByRole("region", { name: "Output: Gerstner Waves" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Code" })).toBeVisible();
  });

  test("a web sketch next to a shader", async ({ page }) => {
    await compare(page, "Sum of Sines", "Ripples");
    await expect(page.getByTestId("console-lines")).toContainText(/Ripples \[sketch\] sketch ready/);
    await expect(page.getByText(/Live · \d+ fps/)).toHaveCount(2);
  });
});

test.describe("keyboard", () => {
  const keyCalls = async (page: Page) =>
    (await callsNamed(page, "sendKey")).map((c) => {
      const input = c.args[0] as { kind: string; code: string };
      return `${input.kind} ${input.code} @${c.args[1]}`;
    });

  test("keys go to the output while it has focus", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    const pane = page.getByRole("region", { name: "Output", exact: true });
    await pane.click();
    await expect(pane).toBeFocused();
    await page.keyboard.press("a");
    await page.keyboard.down("ArrowLeft");
    expect(await keyCalls(page)).toEqual(["down KeyA @0", "up KeyA @0", "down ArrowLeft @0"]);

    // Losing focus releases what is still held.
    await page.getByRole("tab", { name: /sines\.frag/ }).click();
    expect((await keyCalls(page)).at(-1)).toBe("up ArrowLeft @0");
    await page.keyboard.up("ArrowLeft");

    // Typing elsewhere does not reach the output.
    const before = (await keyCalls(page)).length;
    await page.getByRole("tab", { name: /sines\.frag/ }).press("b");
    expect(await keyCalls(page)).toHaveLength(before);
  });

  test("the app keeps its own keys", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    const pane = page.getByRole("region", { name: "Output", exact: true });
    await pane.click();
    await page.keyboard.press("Meta+s");
    await page.keyboard.press("Tab");
    expect(await keyCalls(page)).toEqual([]);
    await pane.focus();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Water Rendering" })).toBeVisible();
  });

  test("web sketches get keys and lab.keys", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Ripples");
    await expect(page.getByTestId("console-lines")).toContainText("sketch ready");
    await page.getByTestId("output-pane").click();
    await page.keyboard.down("KeyW");
    await page.keyboard.down("Space");
    await page.keyboard.up("KeyW");
    const lines = page.getByTestId("console-lines");
    await expect(lines).toContainText("key down KeyW (held: KeyW)");
    await expect(lines).toContainText("key down Space (held: KeyW,Space)");
    await expect(lines).toContainText("key up KeyW (held: Space)");
    expect(await keyCalls(page)).toEqual([]);
  });

  test("linked comparisons send keys to both outputs", async ({ page }) => {
    await openAlgorithm(page, "Water Rendering", "Sum of Sines");
    await page.getByRole("combobox", { name: "Compare with" }).selectOption({ label: "Gerstner Waves" });
    await page.getByRole("region", { name: "Output: Gerstner Waves" }).click();
    await page.keyboard.press("d");
    expect((await keyCalls(page)).sort()).toEqual([
      "down KeyD @0",
      "down KeyD @1",
      "up KeyD @0",
      "up KeyD @1",
    ]);
  });
});

test.describe("video output", () => {
  test("a clip renders, then plays", async ({ page }) => {
    await openAlgorithm(page, "Particle Systems", "Swarm Clip");
    await expect(page.getByText("Rendering…")).toBeVisible();
    await expect(page.getByText(/Live · 30 fps/)).toBeVisible();
    await expect(page.getByTestId("console-lines")).toContainText("playing clip.mp4");
  });
});

test.describe("build errors", () => {
  test("a failed build says why, in the pane and the console", async ({ page }) => {
    await openAlgorithm(page, "Particle Systems", "Swarm (needs fixing)");
    const overlay = page.getByText("This algorithm is not running").locator("..");
    await expect(overlay).toContainText("build failed: exited with code 101");
    const consoleLines = page.getByTestId("console-lines");
    // (Development builds open twice, so the line can appear twice.)
    const error = consoleLines.getByText("error[E0425]: cannot find value `speed` in this scope").first();
    await expect(error).toBeVisible();
    // Shown as an error, not as ordinary build output.
    await expect(error).toHaveClass(/text-danger/);
    await expect(page.getByText("Error", { exact: false }).first()).toBeVisible();
  });
});
