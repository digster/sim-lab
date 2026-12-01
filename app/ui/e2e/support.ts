// Helpers shared by the end-to-end specs. The mocked core (src/core/mock.ts)
// records every call on window.__simlabMock.

import { expect, type Page } from "@playwright/test";

export type Call = { name: string; args: unknown[] };

export const calls = (page: Page) => page.evaluate(() => window.__simlabMock?.calls ?? []) as Promise<Call[]>;
export const callsNamed = async (page: Page, name: string) =>
  (await calls(page)).filter((c) => c.name === name);
export const paneRect = (page: Page) => page.evaluate(() => window.__simlabMock?.paneRect ?? null);

export async function openAlgorithm(page: Page, experiment: string, algorithm: string) {
  await page.goto("/");
  await page.getByRole("button", { name: `Open ${experiment}` }).click();
  await page.getByRole("button", { name: `Open ${algorithm}` }).click();
  await expect(page.getByRole("region", { name: "Output", exact: true })).toBeVisible();
}
