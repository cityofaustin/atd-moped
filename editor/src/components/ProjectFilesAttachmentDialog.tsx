import React, { useState } from "react";
import { useMutation, type DocumentNode } from "@apollo/client";
import { Box, Tabs, Tab, type TabsProps } from "@mui/material";
import {
  type GridRowId,
  type GridRowSelectionModel,
} from "@mui/x-data-grid-pro";

import FileUploadSingle from "src/components/FileUpload/FileUploadSingle";
import FormDialog from "src/components/FormDialog";
import {
  useFileUploadForm,
  type FileDataBundleType,
} from "src/components/FileUpload/useFileUploadForm";
import AttachExistingFileTable from "src/views/projects/projectView/ProjectFunding/AttachExistingFileTable";
import type { HandleSnackbar } from "src/components/useFeedbackSnackbar";
import { type GetFundingLookupsQuery } from "src/gql/graphql";
import {
  type FileConnectionData,
  type SavedFundingRow,
  type AttachedFilesType,
} from "src/views/projects/projectView/ProjectFunding/helpers";
import {
  type WorkActivityFileConnectionData,
  type WorkActivityRecordType,
} from "src/views/projects/projectView/ProjectWorkActivity/helpers";

type FundingFilesType = "moped_funding_files" | "ecapris_funding_files";
type WorkActivityFilesType = "work_activity_files";
type FilesType = FundingFilesType | WorkActivityFilesType;

/** Dialog for attaching files to records in data grid table, used in funding and work activities */
interface ProjectFilesAttachmentDialogProps {
  /** ID of the project to which the record (and thus file attachment) belongs */
  projectId: number;
  /** Snackbar handler function for user feedback on success/failure of attaching/detaching files */
  handleSnackbar: HandleSnackbar;
  /** Boolean state for whether the dialog is open */
  isFileAttachmentDialogOpen: boolean;
  /** Fires when closing this dialog */
  onClose: () => void;
  /** Refetch project data after attaching/detaching files */
  refetch: () => void;
  /** Lookup data for file types */
  dataLookups: Pick<GetFundingLookupsQuery, "moped_file_types"> | undefined;
  /** the graphql mutation used to add a new file */
  addFileMutation: DocumentNode;
  /** the graphql mutation used to associate an existing file with the record */
  existingFileMutation: DocumentNode;
  /** file type relationship name */
  filesType: FilesType;
  /** additional file specific information needed in mutation */
  fileConnectionData:
    FileConnectionData | WorkActivityFileConnectionData | null;
  /**  */
  fileAttachmentParentRecord: SavedFundingRow | WorkActivityRecordType;
}

interface AttachmentTabPanelProps {
  children: React.ReactNode;
  /** tabValue in state, which tab is actively selected and rendered */
  value: number;
  /** tab index  */
  index: number;
}

function AttachmentTabPanel({
  children,
  value,
  index,
}: AttachmentTabPanelProps) {
  return (
    <div
      role="tabpanel"
      aria-hidden={value !== index}
      id={`attachment-tabpanel-${index}`}
      aria-labelledby={`attachment-tab-${index}`}
      // Keep inactive tab content mounted but hidden with CSS rather than the
      // `hidden` attribute to avoid UI shift on tab selection
      // TODO: fix parent DOM element of the Data Grid has an empty width. issue 29378
      style={{
        position: value === index ? "static" : "absolute",
        visibility: value === index ? "visible" : "hidden",
        display: value === index ? "inherit" : "none",
        width: "100%",
      }}
    >
      {<Box sx={{ p: 0 }}>{children}</Box>}
    </div>
  );
}

function a11yProps(index: number) {
  return {
    id: `attachment-tab-${index}`,
    "aria-controls": `attachment-tabpanel-${index}`,
  };
}

const getFilesAttached = (
  parentRecord: SavedFundingRow | WorkActivityRecordType,
  filesType: FilesType
): AttachedFilesType[] => {
  if (
    filesType === "work_activity_files" &&
    "work_activity_files" in parentRecord
  ) {
    return parentRecord.work_activity_files;
  } else if (
    filesType === "moped_funding_files" &&
    "moped_funding_files" in parentRecord
  ) {
    return parentRecord.moped_funding_files;
  } else if (
    filesType === "ecapris_funding_files" &&
    "ecapris_funding_files" in parentRecord
  ) {
    return parentRecord.ecapris_funding_files;
  }
  return [];
};

const ProjectFilesAttachmentDialog = ({
  projectId,
  handleSnackbar,
  isFileAttachmentDialogOpen,
  onClose,
  refetch,
  dataLookups,
  addFileMutation,
  existingFileMutation,
  filesType,
  fileConnectionData,
  fileAttachmentParentRecord,
}: ProjectFilesAttachmentDialogProps) => {
  const [addFileAttachment, { loading: addFileLoading }] =
    useMutation(addFileMutation);
  const [attachExistingFile, { loading: attachFileLoading }] =
    useMutation(existingFileMutation);

  const isLoading = addFileLoading || attachFileLoading;

  /* Array of files on parent record  */
  const filesAttachedToId = getFilesAttached(
    fileAttachmentParentRecord,
    filesType
  );

  /* File upload form state and handlers */
  const handleClickSaveFile = (fileDataBundle: FileDataBundleType) => {
    addFileAttachment({
      variables: {
        object: {
          project_id: projectId,
          file_name: fileDataBundle?.name,
          file_type: fileDataBundle?.type,
          file_description: fileDataBundle?.description,
          file_key: fileDataBundle?.key,
          file_size: fileDataBundle?.file?.fileSize ?? 0,
          file_url: fileDataBundle?.url,
          ...fileConnectionData?.addFileConnection,
        },
      },
    })
      .then(() => {
        onClose();
        handleSnackbar(true, "File attachment linked", "success");
      })
      .catch((error) => {
        handleSnackbar(true, "Error linking file attachment", "error", error);
      })
      .finally(() => {
        refetch();
      });
  };

  const { fileReady, buildFileBundle, clearState, ...formProps } =
    useFileUploadForm();

  const handleSave = () => {
    const fileBundle = buildFileBundle();
    handleClickSaveFile(fileBundle);
    clearState();
  };

  const handleDialogClose = () => {
    clearState();
    onClose();
  };

  /* Tabs state and handlers */
  const [tabValue, setTabValue] = useState(0);

  const handleChange: TabsProps["onChange"] = (_, newValue: number) => {
    setTabValue(newValue);
  };

  /* Existing file attachment tab state and handlers */
  const [existingFileIdToAttach, setExistingFileIdToAttach] = useState<
    GridRowId | string
  >("");
  const handleRowSelection = (newSelection: GridRowSelectionModel) => {
    setExistingFileIdToAttach([...newSelection.ids][0]);
  };

  const handleAttach = () => {
    attachExistingFile({
      variables: {
        object: {
          file_id: existingFileIdToAttach,
          entity_id: fileConnectionData?.entityId,
          is_deleted: false,
          ...(fileConnectionData?.project_id && {
            project_id: fileConnectionData?.project_id,
          }),
        },
      },
    })
      .then(() => {
        setExistingFileIdToAttach("");
        onClose();
        handleSnackbar(true, "File attached", "success");
      })
      .catch((error) => {
        setExistingFileIdToAttach("");
        handleSnackbar(true, "Error attaching file", "error", error);
      })
      .finally(() => {
        refetch();
      });
  };

  const newFileLabel = formProps.externalFile
    ? "Save and attach"
    : "Upload and attach";
  const isExistingFileTab = tabValue === 1;

  return (
    <FormDialog
      title="Attach files"
      open={isFileAttachmentDialogOpen}
      handleClose={handleDialogClose}
      handleSave={isExistingFileTab ? handleAttach : handleSave}
      saveDisabled={
        isLoading || (isExistingFileTab ? !existingFileIdToAttach : !fileReady)
      }
      saveButtonLabel={isExistingFileTab ? "Attach" : newFileLabel}
      showDialogActions={true}
      dialogProps={{ maxWidth: "md" }}
    >
      <Box sx={{ width: "100%" }}>
        <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
          <Tabs
            value={tabValue}
            onChange={handleChange}
            aria-label="add new or existing file attachment tabs"
          >
            <Tab label="New" {...a11yProps(0)} />
            <Tab label="Existing" {...a11yProps(1)} />
          </Tabs>
        </Box>
        <AttachmentTabPanel value={tabValue} index={0}>
          <FileUploadSingle
            projectId={projectId}
            fileTypesLookup={dataLookups?.moped_file_types ?? []}
            {...formProps}
          />
        </AttachmentTabPanel>
        <AttachmentTabPanel value={tabValue} index={1}>
          <AttachExistingFileTable
            projectId={projectId}
            handleRowSelection={handleRowSelection}
            attachedFiles={filesAttachedToId}
          />
        </AttachmentTabPanel>
      </Box>
    </FormDialog>
  );
};

export default ProjectFilesAttachmentDialog;
