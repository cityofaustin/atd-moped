import { expect, type Page } from "@playwright/test";

/**
 * Open a project and wait for its data. Project tabs re-render when their
 * queries finish, which can undo a click made while they're still loading.
 */
export const openProject = async (
  page: Page,
  projectId: number,
  tab?: string
) => {
  const query = tab ? `?tab=${tab}` : "";
  await page.goto(`/moped/projects/${projectId}${query}`);
  await page.waitForLoadState("networkidle");
};

export const openTab = async (page: Page, name: string) => {
  await page
    .getByRole("tablist", { name: "Project Details Tabs" })
    .getByRole("tab", { name })
    .click();
};

/** Confirm the shared delete dialog */
export const confirmDelete = async (page: Page) => {
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
};

/**
 * Activity entries arrive asynchronously, one event at a time, and the tab
 * only loads them once. Reload until this entry appears.
 */
export const expectActivity = async (page: Page, text: string | RegExp) => {
  await expect(async () => {
    await page.reload();
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
};
