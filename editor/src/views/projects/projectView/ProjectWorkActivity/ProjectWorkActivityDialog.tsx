import ProjectWorkActivitiesForm from "./ProjectWorkActivityForm";
import FormDialog from "src/components/FormDialog";
import { type HandleSnackbar } from "src/components/useFeedbackSnackbar";
import { type EditableWorkActivity } from "src/views/projects/projectView/ProjectWorkActivity/helpers";
import { type OnSubmitCallback } from "src/views/projects/projectView/ProjectWorkActivity/utils/form";

interface ProjectWorkActivitiesDialogProps {
  /** Closes the dialog */
  onClose: () => void;
  /** The work activity to edit, or the starting values for a new one */
  activity: EditableWorkActivity;
  /** Fires after the work activity saves successfully */
  onSubmitCallback: OnSubmitCallback;
  /** Function to handle snackbar notifications for user feedback */
  handleSnackbar: HandleSnackbar;
}

const ProjectWorkActivitiesDialog = ({
  onClose,
  activity,
  onSubmitCallback,
  handleSnackbar,
}: ProjectWorkActivitiesDialogProps) => {
  const titleText = activity.id ? "Edit work activity" : "Add work activity";
  return (
    <FormDialog title={titleText} handleClose={onClose} open={true}>
      <ProjectWorkActivitiesForm
        activity={activity}
        onSubmitCallback={onSubmitCallback}
        handleSnackbar={handleSnackbar}
      />
    </FormDialog>
  );
};

export default ProjectWorkActivitiesDialog;
