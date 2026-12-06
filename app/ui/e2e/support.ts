// Helpers shared by the end-to-end specs. The mocked core (src/core/mock.ts)
// records every call on window.__simlabMock.

import { expect, type Page } from "@playwright/test";

export type Call = { name: string; args: unknown[] };

export const calls = (page: Page) => page.evaluate(() => window.__simlabMock?.calls ?? []) as Promise<Call[]>;
export const callsNamed = async (page: Page, name: string) =>
  (await calls(page)).filter((c) => c.name === name);
export const paneRect = (page: Page) => page.evaluate(() => window.__simlabMock?.paneRect ?? null);

/**
 * How far (CSS pixels, the largest of x, y, width, height) the rectangle the
 * pane last reported is from where the pane is now; Infinity until both
 * exist. For `expect.poll`, so the comparison waits for the layout to settle.
 */
export async function paneMismatch(page: Page, name = "Output"): Promise<number> {
  const box = await page.getByRole("region", { name, exact: true }).boundingBox();
  const rect = (await paneRect(page)) as { x: number; y: number; width: number; height: number } | null;
  if (!box || !rect) return Number.POSITIVE_INFINITY;
  return Math.max(
    Math.abs(rect.x - box.x),
    Math.abs(rect.y - box.y),
    Math.abs(rect.width - box.width),
    Math.abs(rect.height - box.height),
  );
}

export async function openAlgorithm(page: Page, experiment: string, algorithm: string) {
  await page.goto("/");
  await page.getByRole("button", { name: `Open ${experiment}` }).click();
  await page.getByRole("button", { name: `Open ${algorithm}` }).click();
  await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
}
