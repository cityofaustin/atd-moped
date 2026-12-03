import { expect, test, type Page } from "@playwright/test";
import {
  createProject,
  projectFiles,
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

const addLink = async (page: Page, name: string, url: string) => {
  await page.getByRole("button", { name: "Add File" }).click();
  const dialog = page.getByRole("dialog", { name: "Add file" });
  await dialog.getByLabel("File name").fill(name);
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("switch", { name: "Link to file" }).check();
  /* This input shares its id with File name, so its label can't find it */
  await dialog.locator("input#file-name-input").last().fill(url);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
};

/* QA sheet row 121, and row 122 except for a real S3 upload */
test("add, edit and delete a link file, and see the activity", async ({
  page,
}) => {
  const { projectId } = await createProject("E2E files");
  await openProject(page, projectId, "files");
  const name = uniqueName("Link file");
  const url = "https://austintexas.gov/moped-e2e";

  await addLink(page, name, url);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row.getByRole("link")).toHaveAttribute("href", url);

  const renamed = `${name} renamed`;
  await row.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("row").filter({ has: page.getByRole("menuitem", { name: "Save" }) });
  await edit.getByRole("textbox").first().fill(renamed);
  await edit.getByRole("menuitem", { name: "Save" }).click();
  const renamedRow = page.getByRole("row", { name: new RegExp(renamed) });
  await expect(renamedRow).toBeVisible();

  await renamedRow.getByRole("menuitem", { name: "Delete" }).click();
  await confirmDelete(page);
  await expect(page.getByText("No files to display")).toBeVisible();

  await waitForActivity({
    projectId,
    recordType: "moped_project_files",
    matches: (entry) => entry.record_data.event.data.new?.is_deleted === true,
  });
  await openTab(page, "Activity");
  await expectActivity(page, /as a new file/);
  await expectActivity(page, /Edited the file/);
  await expectActivity(page, /Removed the file/);
});

/**
 * QA sheet row 122, with the API signature and S3 upload stubbed. This covers
 * FilePond and its image preview plugin; a real S3 upload stays manual.
 */
test("upload an image through FilePond and see it in the files list", async ({
  page,
}) => {
  const uploads = await stubFileUpload(page, testUsers.editor.userId);
  const { projectId } = await createProject("E2E upload");
  await openProject(page, projectId, "files");
  const name = uniqueName("Uploaded file");
  const file = sampleFiles.png;

  await page.getByRole("button", { name: "Add File" }).click();
  const dialog = page.getByRole("dialog", { name: "Add file" });
  await dialog.getByLabel("File name").fill(name);
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option").first().click();
  const upload = dialog.getByRole("button", { name: "Upload" });
  await expect(upload).toBeDisabled();

  await test.step("FilePond previews the image and uploads it", async () => {
    await dialog.locator("input.filepond--browser").setInputFiles(file);
    await expect(dialog.locator(".filepond--image-preview")).toBeVisible();
    await expect(
      dialog.locator('[data-filepond-item-state="processing-complete"]')
    ).toBeVisible();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toContain('name="key"');
    expect(uploads[0]).toContain(`filename="private/project/${projectId}/`);
  });

  await test.step("saving adds the file to the list", async () => {
    await upload.click();
    await expect(dialog).toBeHidden();
    const row = page.getByRole("row", { name: new RegExp(name) });
    /* An uploaded file's link has no href, so it isn't a "link" role */
    await expect(row.getByTitle(file.name)).toBeVisible();
  });

  await test.step("the key and size FilePond reported are saved", async () => {
    const [saved] = await projectFiles(projectId);
    expect(saved.file_name).toBe(name);
    expect(saved.file_key).toMatch(new RegExp(`_${file.name}$`));
    expect(saved.file_size).toBe(file.buffer.length);
  });
});
