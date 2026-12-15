import { expect, test } from "@playwright/test";
import {
  createProject,
  projectFiles,
  uniqueContract,
  uniqueName,
  waitForActivity,
} from "../support/hasura";
import { sampleFiles, stubFileUpload } from "../support/stubs";
import { testUsers } from "../support/testUsers";
import {
  confirmDelete,
  expectActivity,
  openProject,
  openTab,
} from "../support/ui";

/* QA sheet rows 102, 105 and 108, and the Updated by part of 103. Updated at isn't checked. */
test("create, edit and delete a work activity", async ({ page }) => {
  const { projectId } = await createProject("E2E work activity");
  await openProject(page, projectId, "funding");
  const description = uniqueName("Work description");
  const contract = uniqueContract();

  await test.step("create it with every field", async () => {
    await page.getByRole("button", { name: "Add Work Activity" }).click();
    const dialog = page.getByRole("dialog", { name: "Add work activity" });
    await dialog
      .getByRole("combobox", { name: "Workgroup/Contractor" })
      .fill("E2E Contractor");
    await dialog
      .getByRole("combobox", { name: "Workgroup/Contractor" })
      .press("Tab");
    await dialog.getByLabel("Contract #").fill(contract);
    await dialog.getByLabel("Work Assignment ID").fill("WA-1");
    await dialog.getByLabel("Amount").fill("1500");
    await dialog.getByLabel("Description").fill(description);
    await dialog.getByLabel("Status update").fill("Work status");
    await dialog
      .getByLabel("Work Order Link")
      .fill("https://atd.knack.com/amd#home/");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  });

  const row = page.getByRole("row", { name: new RegExp(contract) });

  await test.step("the row, file and Updated by are right", async () => {
    await expect(row.getByText(description)).toBeVisible();
    await expect(row.getByText("$1,500")).toBeVisible();
    await expect(row.getByText("AMD Data Tracker")).toBeVisible();
    await expect(row.getByText(/QA Editor/)).toBeVisible();
  });

  await test.step("double-click to edit", async () => {
    await row.getByText(description).dblclick();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Description").fill(`${description} edited`);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByText(`${description} edited`)).toBeVisible();
  });

  await test.step("column choices persist after a refresh", async () => {
    await page.getByRole("button", { name: "Select columns" }).click();
    await page
      .getByRole("checkbox", { name: "Work Assignment", exact: true })
      .uncheck();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("columnheader", { name: "Work Assignment" })
    ).toHaveCount(0);
    await page.reload();
    await expect(row).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Work Assignment" })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Select columns" }).click();
    await page
      .getByRole("checkbox", { name: "Work Assignment", exact: true })
      .check();
    await page.keyboard.press("Escape");
  });

  await test.step("delete it and see it in the activity log", async () => {
    await row.getByRole("button", { name: "delete" }).click();
    await confirmDelete(page);
    await expect(page.getByText("No work activities")).toBeVisible();
    await waitForActivity({
      projectId,
      recordType: "moped_proj_work_activity",
      matches: (entry) => entry.record_data.event.data.new?.is_deleted === true,
    });
    await openTab(page, "Activity");
    await expectActivity(
      page,
      /as a new work activity/,
      /Edited work activity/,
      /Removed work activity/
    );
  });
});

/* QA sheet row 107, using a link rather than a real upload */
test("attach files to a work activity, but not one already attached", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E activity files");
  await openProject(page, projectId, "funding");
  const contract = uniqueContract();
  const fileName = uniqueName("Activity link");

  await page.getByRole("button", { name: "Add Work Activity" }).click();
  const form = page.getByRole("dialog", { name: "Add work activity" });
  await form.getByLabel("Contract #").fill(contract);
  await form
    .getByLabel("Work Order Link")
    .fill("https://atd.knack.com/amd#home/");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole("row", { name: new RegExp(contract) });
  await expect(row.getByText("AMD Data Tracker")).toBeVisible();

  await row.getByRole("button", { name: "attachment" }).click();
  const dialog = page.getByRole("dialog", { name: "Attach files" });
  await dialog.getByLabel("File name").fill(fileName);
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("switch", { name: "Link to file" }).check();
  await dialog
    .getByRole("textbox", { name: "Link" })
    .fill("https://austintexas.gov/activity-doc");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByRole("link", { name: fileName })).toBeVisible();

  await row.getByRole("button", { name: "attachment" }).click();
  await dialog.getByRole("tab", { name: "Existing" }).click();
  await dialog.getByRole("row", { name: /AMD Data Tracker/ }).hover();
  await expect(
    page.getByRole("tooltip", { name: "File already attached" })
  ).toBeVisible();
});

/**
 * Upload a new file from the Attach files dialog, which funding rows share.
 * The API signature and S3 upload are stubbed; a real S3 upload stays manual.
 */
test("upload a file to a work activity through FilePond", async ({ page }) => {
  const uploads = await stubFileUpload(page, testUsers.editor.userId);
  const { projectId } = await createProject("E2E activity upload");
  await openProject(page, projectId, "funding");
  const contract = uniqueContract();
  const fileName = uniqueName("Activity upload");
  const file = sampleFiles.pdf;

  await page.getByRole("button", { name: "Add Work Activity" }).click();
  const form = page.getByRole("dialog", { name: "Add work activity" });
  await form.getByLabel("Contract #").fill(contract);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const row = page.getByRole("row", { name: new RegExp(contract) });

  await row.getByRole("button", { name: "attachment" }).click();
  const dialog = page.getByRole("dialog", { name: "Attach files" });
  await dialog.getByLabel("File name").fill(fileName);
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option").first().click();
  const save = dialog.getByRole("button", { name: "Upload and attach" });
  await expect(save).toBeDisabled();

  await dialog.locator("input.filepond--browser").setInputFiles(file);
  await expect(
    dialog.locator('[data-filepond-item-state="processing-complete"]')
  ).toBeVisible();
  expect(uploads).toHaveLength(1);

  await save.click();
  await expect(dialog).toBeHidden();
  /* An uploaded file's link has no href, so it isn't a "link" role */
  await expect(row.getByTitle(file.name)).toHaveText(fileName);

  const [saved] = await projectFiles(projectId);
  expect(saved.file_key).toMatch(new RegExp(`_${file.name}$`));
  expect(saved.file_size).toBe(file.buffer.length);
});
