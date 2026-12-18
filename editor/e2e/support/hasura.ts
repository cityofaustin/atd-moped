import { expect } from "@playwright/test";
import { testUsers } from "./testUsers";

const hasuraUrl = process.env.E2E_HASURA_URL ?? "http://localhost:8082";
/* The local stack's admin secret from database/docker-compose.yml, not a real credential */
const adminSecret = process.env.E2E_HASURA_ADMIN_SECRET ?? "hasurapassword";

/** Run a GraphQL request against the local Hasura with the admin secret */
export const adminGql = async <T = Record<string, never>>(
  query: string,
  variables: Record<string, unknown> = {}
): Promise<T> => {
  const response = await fetch(`${hasuraUrl}/v1/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hasura-admin-secret": adminSecret,
    },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(errors)}`);
  }
  return data as T;
};

type GqlError = { message: string; extensions?: { code?: string } };

/**
 * Run a GraphQL request as an app role, so Hasura applies that role's
 * permissions and column presets. The admin secret lets us set the session
 * variables directly instead of logging in. Returns errors instead of throwing,
 * so tests can check that a request is rejected.
 */
export const roleGql = async <T = Record<string, never>>(
  { role, userId }: { role: string; userId: number },
  query: string,
  variables: Record<string, unknown> = {}
): Promise<{ data?: T; errors?: GqlError[] }> => {
  const response = await fetch(`${hasuraUrl}/v1/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hasura-admin-secret": adminSecret,
      "x-hasura-role": role,
      "x-hasura-user-db-id": String(userId),
    },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
};

/** A contract number no other test run has used, without punctuation */
export const uniqueContract = () => uniqueName("C-").replace(/\W/g, "");

/** The user id Hasura saved as a project's creator */
export const addedBy = async (projectId: number) => {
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

/** A name no other test run has used, so tests don't depend on each other */
export const uniqueName = (prefix: string) =>
  `${prefix} ${Date.now()}-${Math.floor(Math.random() * 10_000)}`;

/** Phase IDs from the moped_phases seed data */
export const PHASE_IDS = { potential: 1, construction: 9, complete: 11 };

/**
 * Insert a project in the Potential phase, like the New Project page does.
 * @returns the new project's ID and name
 */
export const createProject = async (prefix = "E2E project") => {
  const projectName = uniqueName(prefix);
  const data = await adminGql<{
    insert_moped_project_one: { project_id: number };
  }>(
    `mutation CreateProject($object: moped_project_insert_input!) {
      insert_moped_project_one(object: $object) { project_id }
    }`,
    {
      object: {
        project_name: projectName,
        project_description: `Description for ${projectName}`,
        added_by: testUsers.editor.userId,
        moped_proj_phases: {
          data: [
            {
              phase_id: PHASE_IDS.potential,
              is_current_phase: true,
              phase_start: new Date().toISOString(),
              is_phase_start_confirmed: true,
            },
          ],
        },
      },
    }
  );
  return {
    projectId: data.insert_moped_project_one.project_id,
    projectName,
  };
};

type ActivityEntry = {
  record_id: number;
  operation_type: string;
  record_data: {
    event: { data: { new: Record<string, unknown> | null } };
  };
};

/**
 * Hasura writes the activity log asynchronously through event triggers, so
 * poll until an entry matches.
 */
export const waitForActivity = async ({
  projectId,
  recordType,
  matches = () => true,
  timeout = 30_000,
}: {
  projectId: number;
  recordType: string;
  matches?: (entry: ActivityEntry) => boolean;
  timeout?: number;
}) => {
  await expect
    .poll(
      async () => {
        const { moped_activity_log } = await adminGql<{
          moped_activity_log: ActivityEntry[];
        }>(
          `query ProjectActivity($projectId: Int!, $recordType: String!) {
            moped_activity_log(
              where: {
                record_project_id: { _eq: $projectId }
                record_type: { _eq: $recordType }
              }
            ) {
              record_id
              operation_type
              record_data
            }
          }`,
          { projectId, recordType }
        );
        return moped_activity_log.some(matches);
      },
      {
        message: `activity log entry for ${recordType} on project ${projectId}`,
        timeout,
      }
    )
    .toBe(true);
};

/** Set up related records directly so a test can start at the step it's about */
export const insertOne = async <T = Record<string, unknown>>(
  table: string,
  object: Record<string, unknown>,
  returning: string
): Promise<T> => {
  const data = await adminGql<Record<string, T>>(
    `mutation InsertOne($object: ${table}_insert_input!) {
      insert_${table}_one(object: $object) { ${returning} }
    }`,
    { object }
  );
  return data[`insert_${table}_one`];
};

/** A project's files, newest first, to check what an upload saved */
export const projectFiles = async (projectId: number) => {
  const { moped_project_files } = await adminGql<{
    moped_project_files: {
      file_name: string;
      file_key: string | null;
      file_size: number | null;
    }[];
  }>(
    `query ProjectFiles($projectId: Int!) {
      moped_project_files(
        where: { project_id: { _eq: $projectId }, is_deleted: { _eq: false } }
        order_by: { project_file_id: desc }
      ) { file_name file_key file_size }
    }`,
    { projectId }
  );
  return moped_project_files;
};
