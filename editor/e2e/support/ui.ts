import { expect, type Locator, type Page } from "@playwright/test";

/** The label + value block for a field on the project Summary tab */
export const summaryField = (page: Page, label: string): Locator =>
  page.getByText(label, { exact: true }).locator("..");

/** Summary fields, names and dialogs save with an unnamed "check" icon button */
export const checkButton = (scope: Page | Locator): Locator =>
  scope.getByRole("button").filter({ hasText: /^check$/ });

export const snackbar = (page: Page, text: string | RegExp): Locator =>
  page.getByRole("alert").filter({ hasText: text });

export const expectSaved = async (page: Page, text: string | RegExp) => {
  await expect(snackbar(page, text).first()).toBeVisible();
};

/** Autocompletes with openOnFocus close on click, so filter by typing instead */
export const typeAndChoose = async (
  page: Page,
  combobox: Locator,
  text: string
) => {
  await combobox.fill(text);
  await page.getByRole("option", { name: text, exact: true }).click();
};

/** MUI selects can miss a click while their dialog animates, so retry opening them */
export const chooseFromSelect = async (
  page: Page,
  combobox: Locator,
  option: string
) => {
  const choice = page.getByRole("option", { name: option, exact: true });
  await expect(async () => {
    if (!(await choice.isVisible())) await combobox.click();
    await choice.click({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
};

/** A rich text note editor (Lexical) */
export const typeInEditor = async (scope: Page | Locator, text: string) => {
  const editor = scope.locator('[contenteditable="true"]').first();
  await editor.click();
  await editor.pressSequentially(text);
};

/**
 * Open a project and wait for its data. Project tabs re-render when their
 * queries finish, which can undo a click made while they're still loading.
 * The project id shows in the header once the project query has finished.
 */
export const openProject = async (
  page: Page,
  projectId: number,
  tab?: string
) => {
  const query = tab ? `?tab=${tab}` : "";
  await page.goto(`/moped/projects/${projectId}${query}`);
  await expect(page.getByText(`Project #${projectId}`)).toBeVisible();
};

export const openTab = async (page: Page, name: string) => {
  await page
    .getByRole("tablist", { name: "Project Details Tabs" })
    .getByRole("tab", { name })
    .click();
};

/** Confirm the shared delete dialog */
export const confirmDelete = async (page: Page) => {
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete" })
    .click();
};

/**
 * Activity entries arrive asynchronously, one event at a time, and the tab
 * only loads them once. The tab is in the URL, so a reload stays on it. Reload
 * until every entry appears, rather than once per entry.
 */
export const expectActivity = async (
  page: Page,
  ...entries: (string | RegExp)[]
) => {
  await expect(async () => {
    await page.reload();
    for (const text of entries) {
      await expect(page.getByText(text).first()).toBeVisible({
        timeout: 3_000,
      });
    }
  }).toPass({ timeout: 30_000 });
};

export const projectSearchBox = (page: Page) =>
  page.getByRole("textbox", { name: /Search by ID/ });

export const openAdvancedSearch = async (page: Page) => {
  await projectSearchBox(page)
    .locator("xpath=ancestor::div[contains(@class,'MuiInputBase-root')]")
    .getByRole("button")
    .last()
    .click();
};

/** Fill the advanced search filter row at index. Field and operator are autocompletes. */
export const fillFilter = async (
  page: Page,
  index: number,
  field: string,
  operator: string,
  value?: string
) => {
  const fieldInput = page.getByRole("combobox", { name: "Field" }).nth(index);
  await fieldInput.fill(field);
  await page.getByRole("option", { name: field, exact: true }).click();
  const operatorInput = page
    .getByRole("combobox", { name: "Operator" })
    .nth(index);
  await operatorInput.click();
  await page.getByRole("option", { name: operator, exact: true }).click();
  if (value === undefined) return;
  const row = fieldInput.locator(
    "xpath=ancestor::div[contains(@class,'MuiGrid-container')][1]"
  );
  const option = row.getByRole("combobox", { name: "Option" });
  if (await option.count()) {
    await option.fill(value);
    await page.getByRole("option", { name: value, exact: true }).click();
  } else {
    await row.getByRole("textbox").last().fill(value);
  }
};

export const applyFilters = async (page: Page) => {
  await page.getByRole("button", { name: "Apply", exact: true }).click();
};
