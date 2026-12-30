import { type ProjectWorkActivityQuery } from "src/gql/graphql";

export type WorkActivityFileConnectionData = {
  addFileConnection: {
    files_project_work_activities: {
      data: {
        entity_id: number;
      };
    };
  };
  entityId: number;
  project_id: null;
};

/** Task order record from the Socrata dataset, stored as JSON in `moped_proj_work_activity.task_orders` */
export type TaskOrder = {
  task_order: string;
  display_name: string;
};

type WorkActivityFromQuery =
  ProjectWorkActivityQuery["moped_proj_work_activity"][number];

export type WorkActivityRecordType = Omit<
  WorkActivityFromQuery,
  "task_orders"
> & {
  /** Override task_orders type since codegen types jsonb columns as unknown */
  task_orders: TaskOrder[] | null;
};

/** Starting point for a work activity that has not been saved yet */
export type NewWorkActivity = {
  id?: undefined;
  project_id: number;
};

/** The work activity open in the form dialog; `id` tells saved and new activities apart */
export type EditableWorkActivity = WorkActivityRecordType | NewWorkActivity;

export const createWorkActivityFileConnectionData = (
  workActivityRecord: WorkActivityRecordType
): WorkActivityFileConnectionData => {
  const entityId = workActivityRecord.id;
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
    project_id: null,
  };
};
