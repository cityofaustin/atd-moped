import { type ProjectWorkActivityQuery } from "src/gql/graphql";

export type WorkActivityFileConnectionData = {
  addFileConnection: {
    files_project_work_activities: {
      data: {
        entity_id: string;
      };
    };
  };
  entityId: string;
};

export type WorkActivityRecordType =
  ProjectWorkActivityQuery["moped_proj_work_activity"][number];

export const createWorkActivityFileConnectionData = (
  workActivityRecord: WorkActivityRecordType
): WorkActivityFileConnectionData => {
  const entityId = String(workActivityRecord?.id);
  const addFileConnection = {
    files_project_work_activities: {
      data: {
        entity_id: entityId,
      },
    },
  };
  return {
    addFileConnection,
    entityId,
  };
};
