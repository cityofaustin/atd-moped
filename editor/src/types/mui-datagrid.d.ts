import "@mui/x-data-grid";
import type { ReactNode } from "react";
import { AttachedFilesType } from "src/views/projects/projectView/ProjectFunding/helpers";

declare module "@mui/x-data-grid" {
  interface RowPropsOverrides {
    existingRecords?: AttachedFilesType[];
  }

  interface ToolbarPropsOverrides {
    title?: ReactNode;
    primaryActionButton?: ReactNode;
    secondaryActionButton?: ReactNode;
    showColumnsButton?: boolean;
    showFiltersButton?: boolean;
    documentationLink?: string | null;
    children?: ReactNode;
  }
}
