import { adminGql, insertOne } from "./hasura";

const randomId = () => Math.floor(Math.random() * 1_000_000_000) + 1_000_000;

/**
 * Add a made-up eCAPRIS subproject with two FDUs and a status. In production
 * these tables are filled by an ETL, so each test creates its own.
 */
export const createEcaprisSubproject = async () => {
  const seed = randomId();
  const ecaprisSubprojectId = `${seed}.001`;
  const subprojectName = `E2E subproject ${seed}`;
  const fdus = [
    { fdu: `${seed} 2507 A1`, app: 50000, unit: `E2E unit A ${seed}` },
    { fdu: `${seed} 2507 B2`, app: 20000, unit: `E2E unit B ${seed}` },
  ];

  for (const { fdu, app, unit } of fdus) {
    await insertOne(
      "ecapris_subproject_funding",
      {
        id: randomId(),
        ecapris_subproject_id: ecaprisSubprojectId,
        subproject_name: subprojectName,
        fao_id: randomId(),
        fdu,
        app,
        unit_long_name: unit,
        fdu_status: "Set up",
        funding_source_id: 2,
        funding_program_id: 15,
      },
      "id"
    );
  }

  const statusText = `E2E eCAPRIS status ${seed}`;
  await insertOne(
    "ecapris_subproject_statuses",
    {
      id: randomId(),
      ecapris_subproject_id: ecaprisSubprojectId,
      subproject_name: subprojectName,
      subproject_status_id: randomId(),
      current_status_fl: true,
      sub_project_status_desc: statusText,
      /* A minute ahead so it's newer than anything the test adds in Moped */
      review_timestamp: new Date(Date.now() + 60_000).toISOString(),
      reviewed_by_name: "E2E Reviewer",
    },
    "id"
  );

  return { ecaprisSubprojectId, subprojectName, fdus, statusText };
};

/** Connect a project to a subproject, as if the ID had been chosen on the Summary tab */
export const linkEcapris = (
  projectId: number,
  ecaprisSubprojectId: string,
  { syncFunding = true, syncStatuses = true } = {}
) =>
  adminGql(
    `mutation Link($projectId: Int!, $set: moped_project_set_input!) {
      update_moped_project_by_pk(pk_columns: { project_id: $projectId }, _set: $set) { project_id }
    }`,
    {
      projectId,
      set: {
        ecapris_subproject_id: ecaprisSubprojectId,
        should_sync_ecapris_funding: syncFunding,
        should_sync_ecapris_statuses: syncStatuses,
      },
    }
  );
