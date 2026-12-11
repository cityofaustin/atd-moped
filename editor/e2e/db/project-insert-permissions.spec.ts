import { expect, test } from "@playwright/test";
import { adminGql, roleGql, uniqueName } from "../support/hasura";
import { testUsers } from "../support/testUsers";

/**
 * Hasura sets moped_project.added_by from the x-hasura-user-db-id session
 * variable, and the app roles can't send it themselves.
 * See cityofaustin/atd-data-tech#21550.
 */
const INSERT_PROJECT = `mutation InsertProject($object: moped_project_insert_input!) {
  insert_moped_project_one(object: $object) { project_id }
}`;

const addedBy = async (projectId: number) => {
  const { moped_project_by_pk } = await adminGql<{
    moped_project_by_pk: { added_by: number | null };
  }>(
    `query AddedBy($projectId: Int!) {
      moped_project_by_pk(project_id: $projectId) { added_by }
    }`,
    { projectId }
  );
  return moped_project_by_pk.added_by;
};

test.describe("moped_project insert permissions", () => {
  for (const user of [testUsers.editor, testUsers.admin]) {
    test(`${user.role} gets added_by from the session`, async () => {
      const { data, errors } = await roleGql<{
        insert_moped_project_one: { project_id: number };
      }>(user, INSERT_PROJECT, {
        object: {
          project_name: uniqueName(`E2E db ${user.role} insert`),
          project_description: "Inserted by the permissions test",
        },
      });

      expect(errors).toBeUndefined();
      expect(await addedBy(data!.insert_moped_project_one.project_id)).toBe(
        user.userId
      );
    });

    test(`${user.role} can't set added_by itself`, async () => {
      const otherUser =
        user.userId === testUsers.editor.userId ? testUsers.admin : testUsers.editor;

      const { data, errors } = await roleGql(user, INSERT_PROJECT, {
        object: {
          project_name: uniqueName(`E2E db ${user.role} spoof`),
          project_description: "Should be rejected",
          added_by: otherUser.userId,
        },
      });

      expect(data).toBeUndefined();
      expect(errors?.[0].extensions?.code).toBe("validation-failed");
      expect(errors?.[0].message).toContain("added_by");
    });
  }
});
