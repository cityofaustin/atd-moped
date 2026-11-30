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

type WorkActivityRecord = ProjectWorkActivityQuery["moped_proj_work_activity"] & {
  id: string;
};

export const createWorkActivityFileConnectionData = (
  workActivityRecord: WorkActivityRecord
): WorkActivityFileConnectionData => {
  const entityId = workActivityRecord?.id;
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
