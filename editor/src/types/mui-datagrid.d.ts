import "@mui/x-data-grid";
import { AttachedFilesType } from "src/views/projects/projectView/ProjectFunding/helpers";

declare module "@mui/x-data-grid" {
  interface RowPropsOverrides {
    existingRecords?: AttachedFilesType[];
  }
}
