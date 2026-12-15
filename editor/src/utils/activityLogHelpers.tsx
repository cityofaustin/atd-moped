import { formatProjectActivity } from "./activityLogFormatters/mopedProjectActivity";
import { formatTagsActivity } from "./activityLogFormatters/mopedTagsActivity";
import { formatFundingActivity } from "./activityLogFormatters/mopedFundingActivity";
import { formatPhasesActivity } from "./activityLogFormatters/mopedPhasesActivity";
import { formatMilestonesActivity } from "./activityLogFormatters/mopedMilestonesActivity";
import { formatPartnersActivity } from "./activityLogFormatters/mopedPartnersActivity";
import { formatPersonnelActivity } from "./activityLogFormatters/mopedPersonnelActivity";
import { formatNotesActivity } from "./activityLogFormatters/mopedNotesActivity";
import { formatComponentsActivity } from "./activityLogFormatters/mopedComponentsActivity";
import { formatProjectTypesActivity } from "./activityLogFormatters/mopedProjectTypesActivity";
import { formatFilesActivity } from "./activityLogFormatters/mopedFilesActivity";
import { formatContractsActivity } from "./activityLogFormatters/mopedContractsActivity";
import { formatMigratedProjectActivity } from "./activityLogFormatters/mopedProjectMigrationActivity";
import { formatMigratedProjectUpdateActivity } from "./activityLogFormatters/mopedProjectUpdateMigrationActivity";
import { type GetMopedProjectChangesQuery } from "src/gql/graphql";

type GenericActivityLogEntry =
  GetMopedProjectChangesQuery["moped_activity_log"][number];

export type ActivityLogEntry = Omit<
  GenericActivityLogEntry,
  "description" | "record_data"
> & {
  description: {
    fields: string[];
    new: Record<string, string | number | boolean>;
    old: Record<string, string | number | boolean>;
  }[];
  record_data: {
    event: {
      data: {
        new: Record<string, string | number | boolean>;
        old: Record<string, string | number | boolean>;
      };
      op: string;
    };
  };
};

export type LookupDataType = {
  userList: Record<number, string>;
  phaseList: Record<number, string>;
  subphaseList: Record<number, string>;
  tagList: Record<number, string>;
  entityList: Record<number, string>;
  fundingSources: Record<number, string>;
  fundingPrograms: Record<number, string>;
  fundingStatus: Record<number, string>;
  milestoneList: Record<number, string>;
  publicProcessStatusList: Record<number, string>;
  componentList: Record<number, string>;
  projectTypeList: Record<number, string>;
};

export const formatActivityLogEntry = (
  change: ActivityLogEntry,
  lookupData: LookupDataType,
  projectId: number
) => {
  const changeText = [{ text: "Project was updated", style: null }];
  const changeIcon = (
    <span className="material-symbols-outlined">summarize</span>
  );

  switch (change.record_type) {
    case "moped_project":
      // if the user is changing the public process status id field,
      // provide the publicProcessStatusList lookup object
      if (change?.description[0]?.fields.includes("public_process_status_id")) {
        return formatProjectActivity(
          change,
          lookupData.publicProcessStatusList
        );
      }
      // otherwise, provide the entityList lookup object
      else {
        return formatProjectActivity(change, lookupData.entityList);
      }
    case "moped_proj_tags":
      return formatTagsActivity(change, lookupData.tagList);
    case "moped_proj_funding":
      return formatFundingActivity(
        change,
        lookupData.fundingSources,
        lookupData.fundingPrograms
      );
    case "moped_proj_phases":
      return formatPhasesActivity(
        change,
        lookupData.phaseList,
        lookupData.subphaseList
      );
    case "moped_proj_milestones":
      return formatMilestonesActivity(change, lookupData.milestoneList);
    case "moped_proj_partners":
      return formatPartnersActivity(change, lookupData.entityList);
    case "moped_proj_personnel":
      return formatPersonnelActivity(change, lookupData.userList);
    case "moped_proj_notes":
      return formatNotesActivity(change);
    case "moped_proj_components":
      return formatComponentsActivity(
        change,
        lookupData.componentList,
        lookupData.phaseList,
        lookupData.subphaseList,
        projectId
      );
    case "moped_project_types":
      return formatProjectTypesActivity(change, lookupData.projectTypeList);
    case "moped_project_files":
      return formatFilesActivity(change);
    case "moped_proj_work_activity":
      return formatContractsActivity(change);
    case "moped_project_migration":
      return formatMigratedProjectActivity();
    case "moped_project_update_migration":
      return formatMigratedProjectUpdateActivity();
    default:
      return { changeIcon, changeText };
  }
};
