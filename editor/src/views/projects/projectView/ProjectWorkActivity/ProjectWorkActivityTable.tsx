import { useMemo, useState, useCallback } from "react";
import { type ApolloQueryResult, useQuery, useMutation } from "@apollo/client";
import CircularProgress from "@mui/material/CircularProgress";
import { Button, Divider, Stack, IconButton } from "@mui/material";
import {
  type GridColDef,
  type GridColumnVisibilityModel,
  type GridEventListener,
} from "@mui/x-data-grid-pro";
import AddCircleIcon from "@mui/icons-material/AddCircle";
import AttachFileOutlinedIcon from "@mui/icons-material/AttachFileOutlined";
import MopedDataGrid from "src/components/DataGridPro/MopedDataGrid";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DataGridToolbar from "src/components/DataGridPro/DataGridToolbar";
import ProjectWorkActivitiesDialog from "./ProjectWorkActivityDialog";
import { getUserFullName } from "src/utils/userNames";
import { WORK_ACTIVITY_QUERY, DELETE_WORK_ACTIVITY } from "src/queries/funding";
import {
  CREATE_FILE_WORK_ACTIVITY_ATTACHMENT,
  ATTACH_EXISTING_FILE_TO_WORK_ACTIVITY,
  DETACH_FILE_WORK_ACTIVITY_ATTACHMENT,
  FILE_TYPES_LOOKUP,
} from "src/queries/project";
import { currencyFormatter } from "src/utils/numberFormatters";
import { useHiddenColumnsSettings } from "src/utils/localStorageHelpers";
import DeleteConfirmationModal from "src/views/projects/projectView/DeleteConfirmationModal";
import ProjectFilesAttachmentDialog from "src/components/ProjectFilesAttachmentDialog";
import AttachedFile from "src/components/AttachedFile";
import FormattedDateString from "src/utils/FormattedDateString";
import {
  createWorkActivityFileConnectionData,
  type EditableWorkActivity,
  type WorkActivityRecordType,
} from "src/views/projects/projectView/ProjectWorkActivity/helpers";
import { type OnSubmitCallback } from "src/views/projects/projectView/ProjectWorkActivity/utils/form";
import { type HandleSnackbar } from "src/components/useFeedbackSnackbar";
import { type ProjectWorkActivityQuery } from "src/gql/graphql";

type WorkActivityColumn = GridColDef<WorkActivityRecordType> & {
  /** Whether the column shows before a user saves their own column settings */
  defaultVisible: boolean;
};

interface UseColumnsProps {
  deleteInProgress: boolean;
  onDeleteActivity: (id: number) => void;
  setEditActivity: (activity: EditableWorkActivity) => void;
  handleFileAttachmentClick: (id: number) => () => void;
  refetch: () => Promise<ApolloQueryResult<ProjectWorkActivityQuery>>;
  handleSnackbar: HandleSnackbar;
}

/** Hook that provides memoized column settings */
const useColumns = ({
  deleteInProgress,
  onDeleteActivity,
  setEditActivity,
  handleFileAttachmentClick,
  refetch,
  handleSnackbar,
}: UseColumnsProps): WorkActivityColumn[] =>
  useMemo(() => {
    return [
      {
        headerName: "ID",
        field: "reference_id",
        width: 125,
        defaultVisible: true,
      },
      {
        headerName: "Workgroup/Contractor",
        field: "workgroup_contractor",
        width: 175,
        defaultVisible: true,
      },
      {
        headerName: "Contract #",
        field: "contract_number",
        width: 150,
        defaultVisible: true,
      },
      {
        headerName: "Description",
        field: "description",
        width: 200,
        defaultVisible: true,
      },
      {
        headerName: "Work Assignment",
        field: "work_assignment_id",
        width: 150,
        defaultVisible: true,
      },
      {
        headerName: "Task Order(s)",
        field: "task_orders",
        defaultVisible: true,
        width: 200,
        valueGetter: (value: WorkActivityRecordType["task_orders"]) =>
          value?.map((tk) => tk.display_name).join(", "),
        renderCell: ({ row }) => (
          <div>
            {row.task_orders?.map((tk) => (
              <div key={tk.task_order}>{tk.display_name}</div>
            ))}
          </div>
        ),
      },
      {
        headerName: "Files",
        field: "file_url",
        defaultVisible: true,
        minWidth: 175,
        flex: 1,
        editable: false,
        sortable: false,
        renderCell: ({ row }) => {
          if (!row?.work_activity_files) {
            return;
          }
          return (
            <Stack
              direction="column"
              spacing={0.5}
              divider={<Divider sx={{ my: 0.5 }} />}
            >
              {row?.work_activity_files.map((file_record) => {
                const file = file_record.moped_project_file;
                if (!file) return null;
                return (
                  <AttachedFile
                    key={file.project_file_id}
                    fileRecordId={file_record.id}
                    file={file}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                    detachFileMutation={DETACH_FILE_WORK_ACTIVITY_ATTACHMENT}
                    confirmationFileType="work activity"
                  />
                );
              })}
            </Stack>
          );
        },
      },
      {
        headerName: "Status",
        field: "moped_work_activity_status",
        defaultVisible: true,
        valueGetter: (
          value: WorkActivityRecordType["moped_work_activity_status"]
        ) => value.name,
        width: 150,
      },
      {
        headerName: "Amount",
        field: "contract_amount",
        width: 150,
        defaultVisible: true,
        valueGetter: (value: WorkActivityRecordType["contract_amount"]) =>
          value === null ? null : currencyFormatter.format(value),
      },
      {
        headerName: "Status update",
        field: "status_note",
        width: 150,
        defaultVisible: true,
      },
      {
        headerName: "Updated by",
        field: "updated_by_user",
        width: 150,
        defaultVisible: true,
        valueGetter: (value: WorkActivityRecordType["updated_by_user"]) =>
          // @ts-expect-error Migrating userNames to TS captured in #31003
          getUserFullName(value),
      },
      {
        headerName: "Updated at",
        field: "updated_at",
        width: 150,
        defaultVisible: true,
        renderCell: ({ row }) => (
          <FormattedDateString
            date={row.updated_at}
            primary="relative"
            secondary="absolute"
          />
        ),
      },
      {
        headerName: "",
        field: "Edit",
        hideable: false,
        filterable: false,
        sortable: false,
        defaultVisible: true,
        width: 110,
        type: "actions",
        renderCell: ({ row }) => {
          // do we want to use data grid actions
          return deleteInProgress ? (
            <CircularProgress color="primary" size={20} />
          ) : (
            <>
              <IconButton
                aria-label="edit"
                sx={{ color: "inherit", padding: "5px" }}
                onClick={() => setEditActivity(row)}
              >
                <EditOutlinedIcon />
              </IconButton>
              <IconButton
                aria-label="attachment"
                sx={{ color: "inherit", padding: "5px" }}
                onClick={handleFileAttachmentClick(row.id)}
              >
                <AttachFileOutlinedIcon />
              </IconButton>
              <IconButton
                aria-label="delete"
                sx={{ color: "inherit", padding: "5px" }}
                onClick={() => onDeleteActivity(row.id)}
              >
                <DeleteOutlinedIcon />
              </IconButton>
            </>
          );
        },
      },
    ];
  }, [
    deleteInProgress,
    onDeleteActivity,
    setEditActivity,
    handleFileAttachmentClick,
    refetch,
    handleSnackbar,
  ]);

interface ProjectWorkActivitiesTableProps {
  /** The project ID for which to display work activities */
  projectId: number;
  /** Function to handle snackbar notifications for user feedback */
  handleSnackbar: HandleSnackbar;
}

const ProjectWorkActivitiesTable = ({
  projectId,
  handleSnackbar,
}: ProjectWorkActivitiesTableProps) => {
  const [editActivity, setEditActivity] = useState<EditableWorkActivity | null>(
    null
  );

  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] =
    useState(false);
  const [activityToDelete, setActivityToDelete] = useState<number | null>(null);

  /* File attachment state and handlers */
  const [fileAttachmentId, setFileAttachmentId] = useState<number | null>(null);
  const [isFileAttachmentDialogOpen, setIsFileAttachmentDialogOpen] =
    useState(false);

  const { loading, data, refetch } = useQuery(WORK_ACTIVITY_QUERY, {
    variables: {
      projectId: projectId,
    },
    fetchPolicy: "no-cache",
  });

  const { data: fileTypes } = useQuery(FILE_TYPES_LOOKUP);

  const [deleteContract, { loading: deleteInProgress }] =
    useMutation(DELETE_WORK_ACTIVITY);

  // Codegen types the task_orders jsonb column as unknown, so assert the shape that we save in it
  const activities = data?.moped_proj_work_activity as
    WorkActivityRecordType[] | undefined;

  const onClickAddActivity = () => setEditActivity({ project_id: projectId });

  const onDeleteActivity = useCallback((id: number) => {
    setActivityToDelete(id);
    setIsDeleteConfirmationOpen(true);
  }, []);

  const handleDeleteConfirmed = useCallback(() => {
    if (activityToDelete) {
      deleteContract({ variables: { id: activityToDelete } })
        .then(() => refetch())
        .then(() => {
          setActivityToDelete(null);
          setIsDeleteConfirmationOpen(false);
          handleSnackbar(true, "Work activity deleted", "success");
        })
        .catch((error) => {
          handleSnackbar(true, "Error deleting work activity", "error", error);
        });
    }
  }, [activityToDelete, deleteContract, refetch, handleSnackbar]);

  const onSubmitCallback: OnSubmitCallback = ({ mutation }) => {
    refetch().then(() => {
      setEditActivity(null);
      if (mutation.data?.update_moped_proj_work_activity_by_pk) {
        handleSnackbar(true, "Work activity updated", "success");
      }
      if (mutation.data?.insert_moped_proj_work_activity_one) {
        handleSnackbar(true, "Work activity added", "success");
      }
    });
  };

  const handleFileAttachmentClick = useCallback(
    (id: number) => () => {
      setFileAttachmentId(id);
      setIsFileAttachmentDialogOpen(true);
    },
    []
  );

  /**
   * Finds work activity record in table that corresponds to the row id of row interacting with the file attachment dialog
   */
  const fileAttachmentParentRecord = useMemo(
    () => activities?.find((row) => row.id === fileAttachmentId),
    [activities, fileAttachmentId]
  );

  const columns = useColumns({
    deleteInProgress,
    onDeleteActivity,
    setEditActivity,
    handleFileAttachmentClick,
    refetch,
    handleSnackbar,
  });

  // Open activity edit modal when double clicking in a cell
  const doubleClickListener: GridEventListener<"cellDoubleClick"> = (
    params
  ) => {
    setEditActivity(params.row);
  };

  /**
   * Initialize which columns should be visible - must be memoized to safely
   * be used with useHiddenColumnsSettings hook
   */
  const defaultHiddenColumnSettings = useMemo(
    () =>
      columns.reduce<GridColumnVisibilityModel>((settings, column) => {
        settings[column.field] = column.defaultVisible;
        return settings;
      }, {}),
    [columns]
  );

  const { hiddenColumns, setHiddenColumns } = useHiddenColumnsSettings({
    defaultHiddenColumnSettings,
    storageKey: "workActivityTableColumnConfig",
  });

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <MopedDataGrid<WorkActivityRecordType>
          columns={columns}
          // @ts-expect-error Migrating localStorageHelpers to TS captured in #31000
          columnVisibilityModel={hiddenColumns}
          onColumnVisibilityModelChange={(newModel) =>
            setHiddenColumns(newModel)
          }
          localeText={{ noRowsLabel: "No work activities" }}
          initialState={{ pinnedColumns: { right: ["Edit"] } }}
          rows={activities || []}
          loading={loading || !data}
          slots={{
            // @ts-expect-error Replace DataGridToolbar with Toolbar and migrate; captured in issue #29887
            toolbar: DataGridToolbar,
          }}
          slotProps={{
            toolbar: {
              title: "Work activities",
              // @ts-expect-error Replace DataGridToolbar with Toolbar and migrate; captured in issue #29887
              primaryActionButton: (
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={<AddCircleIcon />}
                  onClick={onClickAddActivity}
                >
                  Add Work Activity
                </Button>
              ),
              showColumnsButton: true,
              showFiltersButton: true,
            },
          }}
          onCellDoubleClick={doubleClickListener}
        />
      </div>
      {editActivity && (
        <ProjectWorkActivitiesDialog
          activity={editActivity}
          onClose={() => setEditActivity(null)}
          onSubmitCallback={onSubmitCallback}
          handleSnackbar={handleSnackbar}
        />
      )}
      <DeleteConfirmationModal
        type="work activity"
        submitDelete={handleDeleteConfirmed}
        isDeleteConfirmationOpen={isDeleteConfirmationOpen}
        setIsDeleteConfirmationOpen={setIsDeleteConfirmationOpen}
        mutationPending={deleteInProgress}
      />
      {isFileAttachmentDialogOpen && fileAttachmentParentRecord && (
        <ProjectFilesAttachmentDialog
          projectId={projectId}
          isFileAttachmentDialogOpen={isFileAttachmentDialogOpen}
          handleSnackbar={handleSnackbar}
          onClose={() => {
            setIsFileAttachmentDialogOpen(false);
            setFileAttachmentId(null);
          }}
          dataLookups={fileTypes}
          refetch={refetch}
          fileAttachmentParentRecord={fileAttachmentParentRecord}
          fileConnectionData={createWorkActivityFileConnectionData(
            fileAttachmentParentRecord
          )}
          addFileMutation={CREATE_FILE_WORK_ACTIVITY_ATTACHMENT}
          existingFileMutation={ATTACH_EXISTING_FILE_TO_WORK_ACTIVITY}
          filesType={"work_activity_files"}
        />
      )}
    </>
  );
};

export default ProjectWorkActivitiesTable;
