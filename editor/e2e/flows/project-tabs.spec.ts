import { expect, test, type Page } from "@playwright/test";
import { createProject } from "../support/hasura";
import { stubMapbox } from "../support/stubs";
import { openProject, openTab } from "../support/ui";

/**
 * Every project tab renders its own content, by click and by URL.
 *
 * Guards the TabPanel and ProjectView TypeScript migrations (#2031, #2032,
 * #2034, #2035): a broken panel index or param shows the wrong tab or a blank
 * page without any type error. Each check is something only that tab shows.
 */
const tabs: { label: string; param: string; marker: (page: Page) => ReturnType<Page["getByText"]> }[] = [
  { label: "Summary", param: "summary", marker: (page) => page.getByText("Description", { exact: true }) },
  { label: "Timeline", param: "timeline", marker: (page) => page.getByRole("button", { name: "Add phase" }) },
  { label: "Team", param: "team", marker: (page) => page.getByRole("button", { name: "Add team member" }) },
  { label: "Funding", param: "funding", marker: (page) => page.getByText("Funding sources", { exact: true }) },
  { label: "Notes", param: "notes", marker: (page) => page.getByRole("radio", { name: "Status Update" }) },
  { label: "Files", param: "files", marker: (page) => page.getByRole("button", { name: "Add File" }) },
  { label: "Activity", param: "activity_log", marker: (page) => page.getByText(/Created project as/) },
];

/** The Map tab opens full screen and hides the tab bar until it's closed */
const expectMapOpen = async (page: Page) => {
  await expect(page.getByRole("button", { name: "New Component" })).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Project Details Tabs" })).toBeHidden();
};

test("each project tab opens by click and updates the URL", async ({ page }) => {
  await stubMapbox(page);
  const { projectId } = await createProject("E2E tabs");
  // Start on another tab, since Summary is the default and has no tab param
  await openProject(page, projectId, "team");

  await test.step("Map", async () => {
    await openTab(page, "Map");
    await expect(page).toHaveURL(/[?&]tab=map\b/);
    await expectMapOpen(page);
    await page.getByRole("button", { name: /close map/i }).click();
  });

  for (const { label, param, marker } of tabs) {
    await test.step(label, async () => {
      await openTab(page, label);
      await expect(page).toHaveURL(new RegExp(`[?&]tab=${param}\\b`));
      await expect(marker(page).first()).toBeVisible();
    });
  }
});

test("each project tab opens straight from its URL", async ({ page }) => {
  await stubMapbox(page);
  const { projectId } = await createProject("E2E tab URLs");

  await test.step("Map", async () => {
    await page.goto(`/moped/projects/${projectId}?tab=map`);
    await expectMapOpen(page);
  });

  for (const { label, param, marker } of tabs) {
    await test.step(label, async () => {
      await openProject(page, projectId, param);
      await expect(
        page
          .getByRole("tablist", { name: "Project Details Tabs" })
          .getByRole("tab", { name: label })
      ).toHaveAttribute("aria-selected", "true");
      await expect(marker(page).first()).toBeVisible();
    });
  }
});
