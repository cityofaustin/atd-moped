import React, { useState } from "react";
import {
  Box,
  Fade,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
} from "@mui/material";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { LinkOff } from "@mui/icons-material";
import { useMutation, type DocumentNode } from "@apollo/client";
import { useParams } from "react-router";
import ProjectFileLink from "src/views/projects/projectView/ProjectFiles/ProjectFileLink";
import DeleteConfirmationModal from "src/views/projects/projectView/DeleteConfirmationModal";
import MopedDataGridRowLink from "src/components/MopedDataGridRowLink";
import { PROJECT_FILE_HIGHLIGHT_PARAM } from "src/views/projects/projectView/ProjectFiles/ProjectFiles";
import type { HandleSnackbar } from "src/components/useFeedbackSnackbar";
import type { AttachedFilesType } from "src/views/projects/projectView/ProjectFunding/helpers";

interface AttachedFileType {
  /** File information object to pass into ProjectFileLink */
  file: AttachedFilesType["moped_project_file"];
  /** Provides a manual callback to update the Apollo cache */
  refetch: () => void;
  /** files_project_funding id /  ecapris_subproject_funding id  / files_project_work_activities id for record */
  fileRecordId: number;
  /** The function to handle feedback snackbar messages */
  handleSnackbar: HandleSnackbar;
  /** function to detach file from parent record */
  detachFileMutation: DocumentNode;
  /** type of file, either funding or work activity. Used in delete confirmation message */
  confirmationFileType: "funding" | "work activity";
}

const AttachedFile = ({
  file,
  refetch,
  fileRecordId,
  handleSnackbar,
  detachFileMutation,
  confirmationFileType,
}: AttachedFileType) => {
  const { projectId } = useParams();
  const [anchorElement, setAnchorElement] = useState<null | HTMLElement>(null);
  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] =
    useState(false);
  const menuOpen = Boolean(anchorElement);
  const menuId = `funding-file-action-menu-${fileRecordId}`;

  const handleMenuOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorElement(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorElement(null);
  };

  const [detachFundingFileAttachment, { loading: mutationPending }] =
    useMutation(detachFileMutation);

  const handleUnlinkFileAttachment = (id: number) => {
    detachFundingFileAttachment({
      variables: {
        id,
      },
    })
      .then(() => {
        setIsDeleteConfirmationOpen(false);
        handleSnackbar(true, "File attachment detached", "success");
      })
      .catch((error) => {
        setIsDeleteConfirmationOpen(false);
        handleSnackbar(true, "Error detaching file attachment", "error", error);
      })
      .finally(() => {
        refetch();
      });
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "row",
        justifyContent: "space-between",
      }}
    >
      <ProjectFileLink
        fileKey={file.file_key}
        fileUrl={file.file_url}
        fileName={file.file_name}
        condensed
        showNetworkPathStyles={false}
      />
      <IconButton
        onClick={handleMenuOpen}
        aria-label={`Actions for ${file.file_name}`}
        aria-haspopup="true"
        aria-controls={menuOpen ? menuId : undefined}
        aria-expanded={menuOpen ? "true" : undefined}
      >
        <MoreHorizIcon />
      </IconButton>
      <Menu
        id={menuId}
        anchorEl={anchorElement}
        keepMounted
        open={menuOpen}
        onClose={handleMenuClose}
        slots={{ transition: Fade }}
        slotProps={{
          transition: {
            timeout: 300,
          },
        }}
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "center",
        }}
        transformOrigin={{
          vertical: "top",
          horizontal: "center",
        }}
      >
        <MenuItem
          component={MopedDataGridRowLink}
          projectId={Number(projectId)}
          tab="files"
          highlightedRowParam={PROJECT_FILE_HIGHLIGHT_PARAM}
          paramId={file.project_file_id}
          onClick={handleMenuClose}
        >
          <ListItemIcon>
            <EditOutlinedIcon />
          </ListItemIcon>
          <ListItemText primary="Edit" />
        </MenuItem>
        <MenuItem
          onClick={() => setIsDeleteConfirmationOpen(true)}
          selected={false}
        >
          <ListItemIcon>
            <LinkOff />
          </ListItemIcon>
          <ListItemText primary="Detach" />
        </MenuItem>
      </Menu>
      {isDeleteConfirmationOpen && (
        <DeleteConfirmationModal
          type="file attachment"
          actionButtonText="Detach"
          additionalConfirmationText={`This will not delete the file, only detach it from this ${confirmationFileType} record.`}
          actionButtonIcon={<LinkOff />}
          submitDelete={() => handleUnlinkFileAttachment(fileRecordId)}
          isDeleteConfirmationOpen={isDeleteConfirmationOpen}
          setIsDeleteConfirmationOpen={setIsDeleteConfirmationOpen}
          mutationPending={mutationPending}
        />
      )}
    </Box>
  );
};

export default AttachedFile;
