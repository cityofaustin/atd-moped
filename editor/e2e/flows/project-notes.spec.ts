import { expect, test } from "@playwright/test";
import { createProject, insertOne, uniqueName, waitForActivity } from "../support/hasura";
import { testUsers } from "../support/testUsers";
import {
  confirmDelete,
  expectActivity,
  expectSaved,
  openProject,
  openTab,
  typeInEditor,
} from "../support/ui";

/* QA sheet rows 109 and 110 */
test("write a rich status update, edit it, delete a note, see the activity", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E notes");
  await openProject(page, projectId, "notes");

  await test.step("save a bulleted status update with the phase badge", async () => {
    await page.getByRole("radio", { name: "Status Update" }).check();
    await page.getByRole("button", { name: "Bulleted list" }).click();
    await typeInEditor(page, "Bullet item");
    await page.getByRole("button", { name: "Save" }).click();
    await expectSaved(page, "Note/status added");

    const note = page.getByRole("listitem").filter({ hasText: "Bullet item" }).first();
    await expect(page.locator("li li, ul li", { hasText: "Bullet item" }).first()).toBeVisible();
    await expect(note.getByText("Potential")).toBeVisible();
  });

  await test.step("edit it", async () => {
    const note = page.getByRole("listitem").filter({ hasText: "Bullet item" }).first();
    await note.getByRole("button", { name: "edit" }).click();
    await typeInEditor(page, " edited");
    await page.getByRole("button", { name: "Save" }).click();
    await expectSaved(page, "Note/status updated");
    await expect(page.getByText(/edited/).first()).toBeVisible();
  });

  await test.step("delete it", async () => {
    await page
      .getByRole("listitem")
      .filter({ hasText: "edited" })
      .first()
      .getByRole("button", { name: "delete" })
      .click();
    await confirmDelete(page);
    await expectSaved(page, "Note/status deleted");
    await expect(page.getByText("No notes to display")).toBeVisible();
  });

  await test.step("the activity log shows it", async () => {
    await waitForActivity({ projectId, recordType: "moped_proj_notes" });
    await openTab(page, "Activity");
    await expectActivity(page, /Added a status update/);
    await expectActivity(page, /Edited a status update/);
    await expectActivity(page, /Removed a status update/);
  });
});

/* QA sheet row 111 */
test("note type filters", async ({ page }) => {
  const { projectId } = await createProject("E2E note filters");
  await openProject(page, projectId, "notes");

  await typeInEditor(page, "An internal one");
  await page.getByRole("button", { name: "Save" }).click();
  await expectSaved(page, "Note/status added");
  await expect(page.getByText("An internal one")).toBeVisible();

  await page.getByRole("radio", { name: "Status Update" }).check();
  await typeInEditor(page, "A status one");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("A status one")).toBeVisible();

  await page.getByRole("button", { name: "Internal Note" }).click();
  await expect(page.getByText("An internal one")).toBeVisible();
  await expect(page.getByText("A status one")).toBeHidden();

  await page.getByRole("button", { name: "Status Update" }).click();
  await expect(page.getByText("A status one")).toBeVisible();
  await expect(page.getByText("An internal one")).toBeHidden();

  await page.getByRole("button", { name: "All" }).click();
  await expect(page.getByText("A status one")).toBeVisible();
  await expect(page.getByText("An internal one")).toBeVisible();
});

/* QA sheet row 113 */
test("status updates are limited to 2000 characters, internal notes aren't", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E note length");
  await openProject(page, projectId, "notes");
  const longText = "x".repeat(2001);
  const editor = page.locator('[contenteditable="true"]').first();
  const save = page.getByRole("button", { name: "Save" });

  await editor.click();
  await page.keyboard.insertText(longText);
  await expect(save).toBeEnabled();

  await page.getByRole("radio", { name: "Status Update" }).check();
  await expect(save).toBeDisabled();
});

/* QA sheet row 120 */
test("another user's status update can't be edited or deleted", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E other author");
  const text = uniqueName("Someone else's status");
  await insertOne(
    "moped_proj_notes",
    {
      project_id: projectId,
      project_note: `<p>${text}</p>`,
      project_note_type: 2,
      created_by_user_id: 3,
    },
    "project_note_id"
  );

  await openProject(page, projectId, "notes");
  const note = page.getByRole("listitem").filter({ hasText: text }).first();
  await expect(note.getByRole("button", { name: "edit" })).toBeDisabled();
  await expect(note.getByRole("button", { name: "delete" })).toBeDisabled();
  await note.getByLabel("Only the author can edit this note").or(note.getByRole("button", { name: "edit" }).locator("..")).first().hover();
  await expect(page.getByRole("tooltip", { name: "Only the author can edit this note" })).toBeVisible();
});

/* QA sheet row 112 */
test("links in a note open", async ({ page }) => {
  const { projectId } = await createProject("E2E note links");
  await insertOne(
    "moped_proj_notes",
    {
      project_id: projectId,
      project_note: `<p><a href="https://austintexas.gov/one">First link</a> and <a href="https://austintexas.gov/two">second link</a></p>`,
      project_note_type: 1,
      created_by_user_id: testUsers.editor.userId,
    },
    "project_note_id"
  );
  await openProject(page, projectId, "notes");
  await expect(page.getByRole("link", { name: "First link" })).toHaveAttribute("href", "https://austintexas.gov/one");
  await expect(page.getByRole("link", { name: "second link" })).toHaveAttribute("href", "https://austintexas.gov/two");
});

/*
 * QA sheet row 114 (3.20 numbering). Notes are sanitized with DOMPurify when
 * they're saved, so this goes through the editor rather than inserting HTML
 * like the test above. Guards the DOMPurify 3.5.0 bump (#2026): a link made in
 * the editor must survive sanitizing. Lists through the editor are covered by
 * the rich status update test.
 */
test("a link made in the editor survives saving", async ({ page }) => {
  const { projectId } = await createProject("E2E note sanitize");
  await openProject(page, projectId, "notes");
  const url = "https://www.austintexas.gov/department/transportation";

  await page.getByRole("radio", { name: "Internal Note" }).check();
  await typeInEditor(page, url);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expectSaved(page, "Note/status added");

  await page.reload();
  await expect(page.getByRole("link", { name: url })).toHaveAttribute(
    "href",
    url
  );
});
