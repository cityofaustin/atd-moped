import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { adminGql, createProject, insertOne, uniqueName } from "../support/hasura";
import { stubMapbox } from "../support/stubs";
import { testUsers } from "../support/testUsers";
import {
  applyFilters,
  fillFilter,
  openAdvancedSearch,
  projectSearchBox,
} from "../support/ui";

const projectRow = (page: Page, name: string) =>
  page.getByRole("row", { name: new RegExp(name) });

const filterByName = async (page: Page, name: string) => {
  await page.goto("/moped/projects");
  await openAdvancedSearch(page);
  await fillFilter(page, 0, "Full name", "contains", name);
  await applyFilters(page);
  // A new project is already at the top of the unfiltered list (sorted by
  // updated_at), so its row being visible doesn't mean the filter applied.
  // Wait for the URL: row links copy location.search into the state that
  // drives the project page's "Filtered projects" breadcrumb.
  await expect(page).toHaveURL(/[?&]filters=/);
  await expect(projectRow(page, name).first()).toBeVisible();
};

/* QA sheet rows 131, 134, 135 and 136, and the Full name part of 130 */
test("advanced search: filters, chips, any/all and removing a filter", async ({
  page,
}) => {
  const { projectName } = await createProject("E2E search");
  const other = await createProject("E2E search other");

  await page.goto("/moped/projects");
  await openAdvancedSearch(page);
  await fillFilter(page, 0, "Full name", "contains", projectName);

  await test.step("a filter narrows the list and shows a chip", async () => {
    await applyFilters(page);
    await expect(projectRow(page, projectName)).toBeVisible();
    await expect(projectRow(page, other.projectName)).toHaveCount(0);
    await expect(page.getByText(/Full name.*contains/i)).toBeVisible();
  });

  await test.step("a second filter with any logic shows more results", async () => {
    await openAdvancedSearch(page);
    await page.getByRole("button", { name: "Add Filter" }).click();
    await fillFilter(page, 1, "Full name", "contains", other.projectName);
    await page.getByRole("radio", { name: /any/ }).check();
    await applyFilters(page);
    await expect(projectRow(page, projectName)).toBeVisible();
    await expect(projectRow(page, other.projectName)).toBeVisible();
    await expect(page.getByText("Matching any filter")).toBeVisible();
  });

  await test.step("the any/all chip switches to all", async () => {
    await page.getByText("Matching any filter").click();
    await expect(page.getByText("Matching all filters")).toBeVisible();
    await expect(page.getByText(/No (rows|results|projects)/i).first()).toBeVisible();
  });

  await test.step("removing a chip removes the filter", async () => {
    await page
      .locator(".MuiChip-root", { hasText: other.projectName })
      .locator("svg")
      .click();
    await expect(projectRow(page, projectName)).toBeVisible();
    await expect(projectRow(page, other.projectName)).toHaveCount(0);
  });
});

/* QA sheet rows 132 and 133 */
test("save a view, rename it, restore it from the dashboard and delete it", async ({
  page,
}) => {
  const { projectName } = await createProject("E2E saved view");
  const viewName = uniqueName("E2E view");
  const renamed = uniqueName("E2E view renamed");

  await filterByName(page, projectName);

  await page.getByRole("button", { name: "Save these filters to the dashboard" }).click();
  const dialog = page.getByRole("dialog", { name: "Save view" });
  await dialog.getByLabel("Description").fill(viewName);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("tab", { name: "Dashboard" }).click();
  await page.getByRole("tab", { name: "Saved views" }).click();
  const row = page.getByRole("row", { name: new RegExp(viewName) });
  await expect(row).toBeVisible();

  await row.getByRole("menuitem", { name: "Edit" }).click();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("menuitem", { name: "Save" }) })
    .getByRole("textbox")
    .first()
    .fill(renamed);
  await page.getByRole("menuitem", { name: "Save" }).click();
  const renamedRow = page.getByRole("row", { name: new RegExp(renamed) });
  await expect(renamedRow).toBeVisible();

  const href = await renamedRow.getByRole("link").first().getAttribute("href");
  await page.goto(href!);
  await expect(projectRow(page, projectName)).toBeVisible();
  await expect(page.getByText(/Full name.*contains/i)).toBeVisible();

  await page.goto("/moped/dashboard");
  await page.getByRole("tab", { name: "Saved views" }).click();
  await renamedRow.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(renamedRow).toHaveCount(0);
});

/* QA sheet row 137 */
test("the Filtered projects breadcrumb returns to the search", async ({
  page,
}) => {
  const { projectName, projectId } = await createProject("E2E breadcrumb");
  await filterByName(page, projectName);

  await page.getByRole("link", { name: projectName }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}`));
  await page.getByRole("tab", { name: "Team" }).click();
  await page.getByRole("tab", { name: "Timeline" }).click();

  await page.getByRole("link", { name: "Filtered projects" }).click();
  await expect(page).toHaveURL(/\/moped\/projects\?.*filters=/);
  await expect(projectRow(page, projectName)).toBeVisible();
  await expect(page.getByText(/Full name.*contains/i)).toBeVisible();
});

/* QA sheet rows 141 and 142 */
test("search state lives in the URL, and invalid URLs show an error", async ({
  page,
  context,
}) => {
  const { projectName } = await createProject("E2E url search");
  await filterByName(page, projectName);
  const url = page.url();
  expect(url).toContain("filters=");

  const secondTab = await context.newPage();
  await secondTab.goto(url);
  await expect(projectRow(secondTab, projectName)).toBeVisible();
  await expect(secondTab.getByText(/Full name.*contains/i)).toBeVisible();

  const filters = JSON.parse(new URL(url).searchParams.get("filters")!);
  const withFilter = (filter: Record<string, unknown>) =>
    `/moped/projects?filters=${encodeURIComponent(JSON.stringify([filter]))}`;

  await secondTab.goto(withFilter({ ...filters[0], field: "not_a_field" }));
  await expect(
    secondTab.getByText("Field not_a_field in this URL no longer exists in the project list.")
  ).toBeVisible();

  await secondTab.goto(withFilter({ ...filters[0], operator: "not_an_operator" }));
  await expect(
    secondTab.getByText("Operator not_an_operator in this URL no longer exists in the project list.")
  ).toBeVisible();
});

/* QA sheet rows 143, 145 and 146 */
test("simple search refines results, trims spaces and can be saved", async ({
  page,
}) => {
  const prefix = uniqueName("E2E refine");
  const match = await createProject(`${prefix} alpha`);
  const noMatch = await createProject(`${prefix} beta`);

  await filterByName(page, prefix);
  await expect(projectRow(page, noMatch.projectName)).toBeVisible();

  await projectSearchBox(page).fill(`alpha`);
  await projectSearchBox(page).press("Enter");
  await expect(projectRow(page, match.projectName)).toBeVisible();
  await expect(projectRow(page, noMatch.projectName)).toHaveCount(0);

  await page.goto("/moped/projects");
  await projectSearchBox(page).fill(`   ${match.projectName}   `);
  await projectSearchBox(page).press("Enter");
  await expect(projectRow(page, match.projectName)).toBeVisible();
  await expect(projectSearchBox(page)).toHaveValue(match.projectName);
  expect(decodeURIComponent(page.url())).not.toMatch(/search=(\+|%20|\s)/);
  await expect(page.getByRole("button", { name: "Save these filters to the dashboard" })).toBeVisible();
});

/* QA sheet row 147 */
test("column choices persist after leaving the list", async ({ page }) => {
  await page.goto("/moped/projects");
  await expect(page.getByRole("columnheader", { name: "Lead" })).toBeVisible();

  await page.getByRole("button", { name: "Select columns" }).click();
  await page.getByRole("checkbox", { name: "Lead", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "Designer", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("columnheader", { name: "Lead" })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Designer" })).toBeVisible();

  await page.getByRole("tab", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.getByRole("tab", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Designer" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Lead" })).toHaveCount(0);
});

/* QA sheet row 149 */
test("sort columns and see header tooltips", async ({ page }) => {
  await page.goto("/moped/projects");
  const firstId = () =>
    page.getByRole("rowgroup").nth(1).getByRole("row").first().getByRole("gridcell").first();
  const id = page.locator('[role="columnheader"][data-field="project_id"]');

  await expect(firstId()).not.toBeEmpty();
  await id.click();
  await expect(id).toHaveAttribute("aria-sort", "ascending");
  const ascending = await firstId().innerText();
  await id.click();
  await expect(id).toHaveAttribute("aria-sort", "descending");
  await expect.poll(async () => Number(await firstId().innerText())).toBeGreaterThan(Number(ascending));

  for (const header of ["Modified", "Substantial completion date"]) {
    await page.getByRole("columnheader", { name: header }).getByText(header).hover();
    await expect(page.getByRole("tooltip").last()).toBeVisible();
    await page.mouse.move(0, 0);
  }
});

/* QA sheet row 151 */
test("status updates show in the list", async ({ page }) => {
  const { projectId, projectName } = await createProject("E2E list status");
  const text = uniqueName("Listed status");
  await adminGql(
    `mutation Note($object: moped_proj_notes_insert_input!) {
      insert_moped_proj_notes_one(object: $object) { project_note_id }
    }`,
    {
      object: {
        project_id: projectId,
        project_note: `<p>${text}</p>`,
        project_note_type: 2,
        created_by_user_id: testUsers.editor.userId,
      },
    }
  );

  await filterByName(page, projectName);
  await page.getByRole("button", { name: "Select columns" }).click();
  await page.getByRole("checkbox", { name: "Status update", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(projectRow(page, projectName).getByText(text)).toBeVisible();
});

/* QA sheet rows 152 and 153 */
test("download all columns, then only visible columns", async ({ page }) => {
  const { projectName } = await createProject("E2E csv");
  await filterByName(page, projectName);

  const download = async (option: string) => {
    await page.getByRole("button", { name: "Download" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: option }).check();
    const downloadStarted = page.waitForEvent("download");
    await dialog.getByRole("button", { name: /Continue|Download/ }).click();
    const file = await downloadStarted;
    return readFile(await file.path(), "utf8");
  };

  const all = await download("Download all columns");
  expect(all).toContain(projectName);
  expect(all.split("\n")).toHaveLength(2);
  const allHeader = all.split("\n")[0];
  expect(allHeader).toContain("Parent project name");

  await page.getByRole("button", { name: "Select columns" }).click();
  await page.getByRole("checkbox", { name: "Lead", exact: true }).uncheck();
  await page.keyboard.press("Escape");

  const visible = await download("Download visible columns");
  const visibleHeader = visible.split("\n")[0];
  expect(visible).toContain(projectName);
  expect(visibleHeader).not.toContain("Lead");
  expect(visibleHeader.split(",").length).toBeLessThan(allHeader.split(",").length);
});

/* QA sheet row 154 */
test("existing projects open from the list", async ({ page }) => {
  for (const name of ["Demo Project #1", "Demo Project #2"]) {
    await page.goto("/moped/projects");
    await projectSearchBox(page).fill(name);
    await projectSearchBox(page).press("Enter");
    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  }
});

/* QA sheet row 156. Row 162 needs a click on a map feature, so it stays manual. */
test("map view loads and keeps its filters in the URL", async ({
  page,
}) => {
  const { projectName } = await createProject("E2E map view");
  await stubMapbox(page);
  await filterByName(page, projectName);

  await page.getByRole("button", { name: "map view", exact: true }).click();
  await expect(page.getByRole("button", { name: "map view", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Map" })).toBeVisible();
  await expect(page).toHaveURL(/map=true/);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("region", { name: "Map" })).toBeVisible();
  await expect(page.getByText(/Full name.*contains/i)).toBeVisible();
});

/* QA sheet row 138, the Status half */
test("advanced search on Status", async ({ page }) => {
  const { projectName } = await createProject("E2E status search");
  await page.goto("/moped/projects");
  await openAdvancedSearch(page);
  await fillFilter(page, 0, "Status", "is", "Potential");
  await page.getByRole("button", { name: "Add Filter" }).click();
  await fillFilter(page, 1, "Full name", "contains", projectName);
  await applyFilters(page);
  await expect(projectRow(page, projectName)).toBeVisible();

  await page.goto("/moped/projects");
  await openAdvancedSearch(page);
  await fillFilter(page, 0, "Status", "is", "Complete");
  await page.getByRole("button", { name: "Add Filter" }).click();
  await fillFilter(page, 1, "Full name", "contains", projectName);
  await applyFilters(page);
  await expect(projectRow(page, projectName)).toHaveCount(0);
});

/* QA sheet row 139 */
test("is blank and is not blank", async ({ page }) => {
  const { projectName } = await createProject("E2E blank search");
  for (const [field, operator, shown] of [
    ["Status update", "is blank", true],
    ["Status update", "is not blank", false],
    ["Contract numbers", "is blank", true],
    ["Contract numbers", "is not blank", false],
    ["Construction start", "is blank", true],
  ] as const) {
    await page.goto("/moped/projects");
    await openAdvancedSearch(page);
    await fillFilter(page, 0, "Full name", "contains", projectName);
    await page.getByRole("button", { name: "Add Filter" }).click();
    await fillFilter(page, 1, field, operator);
    await applyFilters(page);
    await expect(projectRow(page, projectName)).toHaveCount(shown ? 1 : 0);
  }
});

/* QA sheet row 140, the autocomplete part */
test("tag and team filters are autocompletes", async ({ page }) => {
  await page.goto("/moped/projects");
  await openAdvancedSearch(page);
  await fillFilter(page, 0, "Project tags", "contains", "MAP Signals 2023");
  await page.getByRole("button", { name: "Add Filter" }).click();
  await fillFilter(page, 1, "Team", "contains", "Michael Chernus");
  await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
});

/**
 * QA sheet row 140, the contains and does-not-contain split. Comparing totals
 * races with other tests adding projects, so check known projects instead.
 */
test("contains and does not contain split projects by tag", async ({ page }) => {
  const tagged = await createProject("E2E tagged");
  const untagged = await createProject("E2E untagged");
  const { moped_tags: [tag] } = await adminGql<{ moped_tags: { id: number; name: string }[] }>(
    `query Tag { moped_tags(where: { is_deleted: { _eq: false } }, limit: 1, order_by: { id: asc }) { id name } }`
  );
  await insertOne(
    "moped_proj_tags",
    { project_id: tagged.projectId, tag_id: tag.id },
    "id"
  );

  const search = async (operator: string, projectName: string) => {
    await page.goto("/moped/projects");
    await openAdvancedSearch(page);
    await fillFilter(page, 0, "Full name", "contains", projectName);
    await page.getByRole("button", { name: "Add Filter" }).click();
    await fillFilter(page, 1, "Project tags", operator, tag.name);
    await applyFilters(page);
    await expect(
      page.getByRole("button", { name: "Save these filters to the dashboard" })
    ).toBeVisible();
  };

  await search("contains", tagged.projectName);
  await expect(projectRow(page, tagged.projectName)).toBeVisible();

  await search("contains", untagged.projectName);
  await expect(projectRow(page, untagged.projectName)).toHaveCount(0);

  await search("does not contain", tagged.projectName);
  await expect(projectRow(page, tagged.projectName)).toHaveCount(0);

  await search("does not contain", untagged.projectName);
  await expect(projectRow(page, untagged.projectName)).toBeVisible();
});

/* QA sheet row 144 */
test("Apply updates the search term in the query and URL", async ({ page }) => {
  const { projectName } = await createProject("E2E term update");
  await page.goto("/moped/projects");
  await projectSearchBox(page).fill("nothing matches this");
  await projectSearchBox(page).press("Enter");
  await expect(projectRow(page, projectName)).toHaveCount(0);

  await openAdvancedSearch(page);
  await projectSearchBox(page).fill(projectName);
  await fillFilter(page, 0, "Full name", "contains", projectName);
  await applyFilters(page);
  await expect(projectRow(page, projectName)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("search")).toBe(projectName);
});
