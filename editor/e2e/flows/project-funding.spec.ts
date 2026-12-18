import { expect, test, type Locator, type Page } from "@playwright/test";
import { createEcaprisSubproject, linkEcapris } from "../support/ecapris";
import { createProject, uniqueName } from "../support/hasura";
import {
  confirmDelete,
  openProject,
  openTab,
  summaryField,
} from "../support/ui";

const syncSwitch = (page: Page) =>
  page.getByRole("switch", { name: "Sync from eCAPRIS" });

const fundingRow = (page: Page, text: string) =>
  page.getByRole("row", { name: new RegExp(text) });

const editingRow = (page: Page) =>
  page.getByRole("row").filter({ has: page.getByRole("menuitem", { name: "Save" }) });

/* This field's label changes between the eCAPRIS amount and "Funding amount" */
const overrideAmount = (dialog: Locator) =>
  dialog.locator('input[name="funding_amount"]');

const amountInput = (row: Locator) => row.getByRole("textbox").last();

/* QA sheet rows 20, 77, 78, 79 and 80 */
test("choose an eCAPRIS ID, then import one FDU", async ({ page }) => {
  const { projectId } = await createProject("E2E ecapris import");
  const { ecaprisSubprojectId, subprojectName, fdus } = await createEcaprisSubproject();
  await openProject(page, projectId);

  await test.step("the dropdown shows the ID and name, and saves", async () => {
    const field = summaryField(page, "eCAPRIS subproject ID");
    await field.getByText("-").click();
    await field.getByRole("combobox").fill(ecaprisSubprojectId);
    await page
      .getByRole("option", { name: `${ecaprisSubprojectId} - ${subprojectName}` })
      .click();
    await field.getByRole("button").filter({ hasText: /^check$/ }).click();
    await expect(field.getByText(ecaprisSubprojectId)).toBeVisible();
  });

  await openTab(page, "Funding");

  await test.step("import and sync are enabled", async () => {
    await expect(page.getByRole("button", { name: "Import from eCAPRIS" })).toBeEnabled();
    await expect(syncSwitch(page)).toBeEnabled();
    await expect(syncSwitch(page)).toBeChecked();
  });

  await test.step("turn sync off and import one FDU", async () => {
    /* The switch updates after its mutation finishes, so click rather than uncheck */
    await syncSwitch(page).click();
    await expect(syncSwitch(page)).not.toBeChecked();
    await page.getByRole("button", { name: "Import from eCAPRIS" }).click();
    const dialog = page.getByRole("dialog", { name: `Import from eCAPRIS subproject ID ${ecaprisSubprojectId}` });
    for (const header of ["FDU", "Unit name", "Status", "Amount"]) {
      await expect(dialog.getByRole("columnheader", { name: header })).toBeVisible();
    }
    await dialog.getByRole("row", { name: new RegExp(fdus[0].fdu) }).getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Add Funding Source" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("it's listed with its status", async () => {
    const row = fundingRow(page, fdus[0].fdu);
    await expect(row).toBeVisible();
    await expect(row.getByText("Set up")).toBeVisible();
    await expect(row.getByText("$50,000")).toBeVisible();
    await expect(fundingRow(page, fdus[1].fdu)).toHaveCount(0);
  });
});

/* QA sheet rows 81 and 82 */
test("override an imported amount, revert it and edit other fields", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E override");
  const { ecaprisSubprojectId, fdus } = await createEcaprisSubproject();
  await linkEcapris(projectId, ecaprisSubprojectId, { syncFunding: false });
  await openProject(page, projectId, "funding");

  await page.getByRole("button", { name: "Import from eCAPRIS" }).click();
  const importDialog = page.getByRole("dialog");
  await importDialog.getByRole("row", { name: new RegExp(fdus[0].fdu) }).getByRole("checkbox").check();
  await importDialog.getByRole("button", { name: "Add Funding Source" }).click();
  await expect(importDialog).toBeHidden();

  const row = fundingRow(page, fdus[0].fdu);
  const edit = async () => {
    await row.getByRole("button", { name: "edit" }).click();
    return page.getByRole("dialog", { name: new RegExp(`Override eCAPRIS FDU`) });
  };

  await test.step("the override shows with an asterisk", async () => {
    const dialog = await edit();
    await overrideAmount(dialog).fill("12345");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByText("$12,345*")).toBeVisible();
  });

  await test.step("revert restores the eCAPRIS amount without saving", async () => {
    const dialog = await edit();
    const amount = overrideAmount(dialog);
    await expect(amount).toHaveValue(/12,345/);
    await amount.locator("xpath=ancestor::div[contains(@class,'MuiStack-root')][1]").getByRole("button", { name: "Revert" }).click();
    await expect(amount).not.toHaveValue(/12,345/);
    await dialog.getByRole("heading").getByRole("button").click();
    await expect(row.getByText("$12,345*")).toBeVisible();
  });

  await test.step("other fields save, and a cleared status is Tentative", async () => {
    const dialog = await edit();
    await dialog.getByLabel("Description").fill("Edited description");
    await dialog.getByRole("combobox", { name: "Status" }).fill("");
    await dialog.getByLabel("Description").click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByText("Edited description")).toBeVisible();
    await expect(row.getByText("Tentative")).toBeVisible();
  });
});

/* QA sheet rows 83, 84 and 86 */
test("synced rows: labels, protected delete, override limits, no duplicates", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E synced");
  const { fdus, ecaprisSubprojectId } = await createEcaprisSubproject();
  await linkEcapris(projectId, ecaprisSubprojectId);
  await openProject(page, projectId, "funding");
  const row = fundingRow(page, fdus[0].fdu);

  await test.step("synced rows are labeled and can't be deleted", async () => {
    await expect(row.getByText("eCAPRIS")).toBeVisible();
    await expect(fundingRow(page, fdus[1].fdu).getByText("eCAPRIS")).toBeVisible();
    await expect(row.getByRole("button", { name: "delete" })).toBeDisabled();
  });

  await test.step("the importer disables FDUs already on the project", async () => {
    await page.getByRole("button", { name: "Import from eCAPRIS" }).click();
    const dialog = page.getByRole("dialog", { name: /Import from eCAPRIS/ });
    await expect(
      dialog.getByRole("row", { name: new RegExp(fdus[0].fdu) }).getByRole("checkbox")
    ).toBeDisabled();
    await dialog.getByRole("heading").getByRole("button").click();
  });

  await test.step("an override can't exceed or equal the eCAPRIS amount", async () => {
    await row.getByRole("button", { name: "edit" }).click();
    const dialog = page.getByRole("dialog", { name: /Override eCAPRIS FDU/ });
    const amount = overrideAmount(dialog);
    const save = dialog.getByRole("button", { name: "Save" });

    await amount.fill("50001");
    await expect(dialog.getByText(/cannot exceed/i)).toBeVisible();
    await expect(save).toBeDisabled();

    await amount.fill("40000");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(dialog).toBeHidden();
  });

  await test.step("the overridden row loses its eCAPRIS label", async () => {
    await expect(row.getByText("$40,000")).toBeVisible();
    await expect(row.getByText("eCAPRIS")).toHaveCount(0);
    await expect(fundingRow(page, fdus[1].fdu).getByText("eCAPRIS")).toBeVisible();
    await expect(fundingRow(page, fdus[0].fdu)).toHaveCount(1);
  });
});

/* QA sheet rows 85, 87, 88, 89, 90, 91, 92 and 93 */
test("manual funding rows: amount formatting, FDU fill-in and limits", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E manual funding");
  const { fdus, ecaprisSubprojectId } = await createEcaprisSubproject();
  await linkEcapris(projectId, ecaprisSubprojectId, { syncFunding: false });
  await openProject(page, projectId, "funding");

  const save = () => editingRow(page).getByRole("menuitem", { name: "Save" });

  await test.step("amount formats as you type, and clears to blank", async () => {
    await page.getByRole("button", { name: "Add Manually" }).click();
    const amount = amountInput(editingRow(page));
    await amount.fill("1234567");
    await expect(amount).toHaveValue("$1,234,567");
    await amount.fill("");
    await expect(amount).toHaveValue("");
  });

  await test.step("non-numeric and decimal input is ignored", async () => {
    const amount = amountInput(editingRow(page));
    await amount.pressSequentially("12.5a");
    await expect(amount).toHaveValue("$125");
    await amount.fill("");
  });

  await test.step("very large amounts are rejected", async () => {
    const amount = amountInput(editingRow(page));
    await amount.fill("12345678901");
    await expect(page.getByText("Amount is too large")).toBeVisible();
    await expect(save()).toBeDisabled();
    await amount.fill("100");
  });

  await test.step("an amount-only row saves with status Tentative", async () => {
    await save().click();
    const row = page.getByRole("row", { name: /\$100/ });
    await expect(row).toBeVisible();
    await expect(row.getByText("Tentative")).toBeVisible();
  });

  await test.step("a row without an FDU edits inline, with no override form", async () => {
    await page.getByRole("row", { name: /\$100/ }).getByRole("menuitem", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: /Override eCAPRIS FDU/ })).toHaveCount(0);
    await editingRow(page).getByRole("menuitem", { name: "Cancel" }).click();
  });

  await test.step("choosing an FDU fills in its values and sets a limit", async () => {
    await page.getByRole("button", { name: "Add Manually" }).click();
    const row = editingRow(page);
    await row.getByRole("combobox").first().fill(fdus[0].unit);
    await page.getByRole("option", { name: new RegExp(fdus[0].fdu) }).click();
    await expect(row.getByText(fdus[0].unit).or(row.getByRole("textbox").first())).toBeVisible();

    const amount = amountInput(row);
    await expect(amount).toHaveValue("$50,000");
    await amount.fill("50001");
    await expect(page.getByText(/Amount cannot exceed appropriated amount of \$50,000/)).toBeVisible();
    await expect(save()).toBeDisabled();
    await amount.fill("50000");
    await expect(save()).toBeEnabled();
  });

  await test.step("switching to a smaller FDU re-checks the amount", async () => {
    const row = editingRow(page);
    await row.getByRole("combobox").first().fill(fdus[1].unit);
    await page.getByRole("option", { name: new RegExp(fdus[1].fdu) }).click();
    await amountInput(row).fill("20001");
    await expect(page.getByText(/Amount cannot exceed appropriated amount of \$20,000/)).toBeVisible();
    await expect(save()).toBeDisabled();
    await amountInput(row).fill("20000");
    await save().click();
    await expect(fundingRow(page, fdus[1].fdu).getByText("$20,000")).toBeVisible();
  });

  await test.step("a row with an FDU edits through the override form", async () => {
    await fundingRow(page, fdus[1].fdu).getByRole("button", { name: "edit" }).click();
    await expect(page.getByRole("dialog", { name: /Override eCAPRIS FDU/ })).toBeVisible();
  });
});

/* QA sheet rows 94, 95, 96, 97, 98, 99 and 100 */
test("attach links to funding rows and keep them through sync changes", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E attachments");
  const { fdus, ecaprisSubprojectId } = await createEcaprisSubproject();
  await linkEcapris(projectId, ecaprisSubprojectId);
  await openProject(page, projectId, "funding");
  const row = fundingRow(page, fdus[0].fdu);
  const linkName = uniqueName("Funding link");
  const networkName = uniqueName("Network path");

  const attachLink = async (name: string, link: string) => {
    await row.getByRole("button", { name: "attachment" }).click();
    const dialog = page.getByRole("dialog", { name: "Attach files" });
    await dialog.getByLabel("File name").fill(name);
    await dialog.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option").first().click();
    await dialog.getByRole("switch", { name: "Link to file" }).check();
    await dialog.getByRole("textbox", { name: "Link" }).fill(link);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  };

  await test.step("attach a link to a synced row", async () => {
    await attachLink(linkName, "https://austintexas.gov/funding-doc");
    const link = row.getByRole("link", { name: linkName });
    await expect(link).toHaveAttribute("href", "https://austintexas.gov/funding-doc");
    await expect(link).toHaveAttribute("target", "_blank");
  });

  await test.step("it survives turning sync off and on", async () => {
    await syncSwitch(page).click();
    await expect(row).toHaveCount(0);
    await syncSwitch(page).click();
    await expect(row.getByRole("link", { name: linkName })).toBeVisible();
  });

  await test.step("it stays through an override, and after removing it", async () => {
    await row.getByRole("button", { name: "edit" }).click();
    const dialog = page.getByRole("dialog", { name: /Override eCAPRIS FDU/ });
    await overrideAmount(dialog).fill("30000");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByText("eCAPRIS")).toHaveCount(0);
    await expect(row.getByRole("link", { name: linkName })).toBeVisible();

    await row.getByRole("button", { name: "delete" }).click();
    await confirmDelete(page);
    await expect(row.getByText("eCAPRIS")).toBeVisible();
    await expect(row.getByRole("link", { name: linkName })).toBeVisible();
  });

  /* QA sheet row 100 */
  await test.step("a network path shows a copy button instead of a link", async () => {
    await attachLink(networkName, "G:/this/is/my/folder");
    const attachment = row.getByRole("gridcell").filter({ hasText: networkName });
    await expect(attachment.getByText(networkName)).toBeVisible();
    // The same cell also holds the "Funding link" attachment, which is a link
    await expect(attachment.getByRole("link", { name: networkName })).toHaveCount(0);

    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: new URL(page.url()).origin,
    });
    await attachment.getByRole("button", { name: "Copy network location" }).click();
    await expect(attachment.getByRole("button", { name: "Copied!" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "G:/this/is/my/folder"
    );
  });

  await test.step("edit from the attachment menu highlights the Files row", async () => {
    await row.getByRole("button", { name: `Actions for ${linkName}` }).click();
    await page.getByRole("menuitem", { name: /edit/i }).click();
    await expect(page).toHaveURL(/tab=files/);
    const fileRow = page.getByRole("row", { name: new RegExp(linkName) });
    await expect(fileRow).toHaveClass(/Mui-selected|highlight/i);
    await page.getByRole("heading", { name: "Files" }).click();
    await expect(fileRow).not.toHaveClass(/Mui-selected|highlight/i);
  });

  await test.step("deleting a file removes its attachment", async () => {
    const networkFile = page.getByRole("row", { name: new RegExp(networkName) });
    // The Files tab shows the path itself, also with a copy button
    await expect(networkFile.getByText("G:/this/is/my/folder")).toBeVisible();
    await expect(
      networkFile.getByRole("button", { name: "Copy network location" })
    ).toBeVisible();
    await networkFile.getByRole("menuitem", { name: "Delete" }).click();
    await confirmDelete(page);
    await openTab(page, "Funding");
    await expect(row.getByText(networkName)).toHaveCount(0);
  });

  await test.step("detaching keeps the file on the Files tab", async () => {
    await row.getByRole("button", { name: `Actions for ${linkName}` }).click();
    await page.getByRole("menuitem", { name: /detach/i }).click();
    await page.getByRole("dialog").getByRole("button").last().click();
    await expect(row.getByRole("link", { name: linkName })).toHaveCount(0);
    await openTab(page, "Files");
    await expect(page.getByRole("row", { name: new RegExp(linkName) })).toBeVisible();
  });

  await test.step("an existing file can be attached, but not twice", async () => {
    await openTab(page, "Funding");
    await row.getByRole("button", { name: "attachment" }).click();
    const dialog = page.getByRole("dialog", { name: "Attach files" });
    await dialog.getByRole("tab", { name: "Existing" }).click();
    await dialog.getByRole("row", { name: new RegExp(linkName) }).click();
    await dialog.getByRole("button", { name: "Attach" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("link", { name: linkName })).toBeVisible();

    await row.getByRole("button", { name: "attachment" }).click();
    await dialog.getByRole("tab", { name: "Existing" }).click();
    await dialog.getByRole("row", { name: new RegExp(linkName) }).hover();
    await expect(page.getByRole("tooltip", { name: "File already attached" })).toBeVisible();
  });
});
