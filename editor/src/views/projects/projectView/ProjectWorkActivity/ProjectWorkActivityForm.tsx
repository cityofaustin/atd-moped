import { useCallback } from "react";
import { useQuery, useMutation } from "@apollo/client";
import { useForm } from "react-hook-form";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import CheckCircle from "@mui/icons-material/CheckCircle";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControl from "@mui/material/FormControl";
import FormHelperText from "@mui/material/FormHelperText";
import Grid from "@mui/material/Grid";
import InputLabel from "@mui/material/InputLabel";
import TextField from "@mui/material/TextField";
import { yupResolver } from "@hookform/resolvers/yup";
import { useSocrataJson } from "src/utils/socrataHelpers";
import { SOCRATA_ENDPOINT } from "src/utils/taskOrderComponentHelpers";
import { filterOptions } from "src/utils/autocompleteHelpers";
import ControlledAutocomplete from "src/components/forms/ControlledAutocomplete";
import ControlledSelect from "src/components/forms/ControlledSelect";
import ControlledTextInput from "src/components/forms/ControlledTextInput";
import {
  WORK_ACTIVITY_STATUSES_QUERY,
  ADD_WORK_ACTIVITY,
  UPDATE_WORK_ACTIVITY,
} from "src/queries/funding";
import {
  amountOnChangeHandler,
  taskOrderOnChangeHandler,
  isTaskOrderOptionEqualToValue,
  useTaskOrderOptions,
  onSubmitActivity,
  useDefaultValues,
  activityValidationSchema,
  IMPLEMENTATION_WORKGROUP_OPTIONS,
  type OnSubmitCallback,
  type TaskOrderOption,
  type WorkActivityFormValues,
} from "src/views/projects/projectView/ProjectWorkActivity/utils/form";
import {
  type EditableWorkActivity,
  type TaskOrder,
} from "src/views/projects/projectView/ProjectWorkActivity/helpers";
import { type HandleSnackbar } from "src/components/useFeedbackSnackbar";
import theme from "src/theme";

/** Return type of useSocrataJson when fetching task orders */
type TaskOrdersResponse = {
  data: TaskOrder[] | null;
  loading: boolean;
  error: string | null;
};

interface ProjectWorkActivitiesFormProps {
  /** The work activity to edit, or the starting values for a new one */
  activity: EditableWorkActivity;
  /** Fires after the work activity saves successfully */
  onSubmitCallback: OnSubmitCallback;
  /** Function to handle snackbar notifications for user feedback */
  handleSnackbar: HandleSnackbar;
}

const ProjectWorkActivitiesForm = ({
  activity,
  onSubmitCallback,
  handleSnackbar,
}: ProjectWorkActivitiesFormProps) => {
  /** Status lookup values */
  const {
    loading: loadingStatuses,
    error: errorStatuses,
    data: statusesData,
  } = useQuery(WORK_ACTIVITY_STATUSES_QUERY);

  /** Fetch task order lookup values from Socrata */
  // @ts-expect-error Migrating socrataHelpers to TS captured in #31002
  const taskOrdersResponse: TaskOrdersResponse =
    useSocrataJson(SOCRATA_ENDPOINT);
  const {
    data: taskOrderData,
    loading: loadingTaskOrders,
    error: errorTaskOrders,
  } = taskOrdersResponse;

  /** misc form settings */
  const isNewActivity = !activity.id;
  const statusOptions = statusesData?.moped_proj_work_activity_status || [];
  const taskOrderOptions = useTaskOrderOptions(taskOrderData);
  const defaultValues = useDefaultValues(activity);

  /** initiatlize react hook form with validation */
  const {
    handleSubmit,
    control,
    formState: { isDirty, isValid, errors: formErrors },
  } = useForm<WorkActivityFormValues>({
    defaultValues: {
      ...defaultValues,
    },
    resolver: yupResolver(activityValidationSchema),
    mode: "onChange",
  });

  /** Formats array of task order objects into value prop of multiselect component */
  const taskOrderValueHandler = useCallback(
    (valueArray: TaskOrder[] | null) => {
      if (!valueArray) {
        // handles when saved value is null
        return [];
      }
      const selectedTks = valueArray?.map((tkOption) => tkOption.task_order);
      return (
        taskOrderOptions?.filter((option) =>
          selectedTks.includes(option.value.task_order)
        ) || []
      );
    },
    [taskOrderOptions]
  );

  const [addWorkActivity, addMutationState] = useMutation(ADD_WORK_ACTIVITY);
  const [updateWorkActivity, updateMutationState] =
    useMutation(UPDATE_WORK_ACTIVITY);
  const mutationState = isNewActivity ? addMutationState : updateMutationState;

  if (errorStatuses || errorTaskOrders || mutationState.error) {
    return (
      <Grid container spacing={2}>
        <Grid size={12}>
          <Alert severity="error">
            Something went wrong. Refresh the page to try again.
          </Alert>
        </Grid>
      </Grid>
    );
  } else if (loadingStatuses || loadingTaskOrders) {
    return (
      <Grid container spacing={2}>
        <Grid size={12}>
          <CircularProgress color="primary" size={20} />
        </Grid>
      </Grid>
    );
  }

  return (
    <form
      onSubmit={handleSubmit((data) =>
        onSubmitActivity({
          data,
          addWorkActivity,
          updateWorkActivity,
          onSubmitCallback,
          handleSnackbar,
        })
      )}
      autoComplete="off"
    >
      <Grid container spacing={2} sx={{ pt: 1 }}>
        {!isNewActivity && (
          <Grid size={12}>
            <FormControl fullWidth>
              <TextField
                id="id"
                disabled
                fullWidth
                label="ID"
                size="small"
                value={activity.reference_id}
              />
            </FormControl>
          </Grid>
        )}
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.status_id}>
            <InputLabel id="status-label" required={true}>
              Status
            </InputLabel>
            {/* @ts-expect-error Migrating ControlledSelect to TS captured in #30537 */}
            <ControlledSelect
              control={control}
              id="status"
              labelId="status-label"
              name="status_id"
              label="Status"
              options={statusOptions}
              error={formErrors?.status_id}
              autoFocus={isNewActivity}
              size="small"
              required={true}
            />
            <FormHelperText>Required</FormHelperText>
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.workgroup_contractor}>
            {/* @ts-expect-error Migrating ControlledAutocomplete to TS captured in #30536 */}
            <ControlledAutocomplete
              control={control}
              name="workgroup_contractor"
              label="Workgroup/Contractor"
              options={IMPLEMENTATION_WORKGROUP_OPTIONS}
              freeSolo
              autoSelect
              error={formErrors?.workgroup_contractor}
              valueHandler={(value: string | null) => value || null}
            />
            {formErrors?.workgroup_contractor && (
              <FormHelperText>
                {formErrors.workgroup_contractor.message}
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.contract_number}>
            <ControlledTextInput
              fullWidth
              label="Contract #"
              name="contract_number"
              control={control}
              size="small"
              error={!!formErrors?.contract_number}
            />
            {formErrors?.contract_number && (
              <FormHelperText>
                {formErrors.contract_number.message}
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.work_assignment_id}>
            <ControlledTextInput
              fullWidth
              label="Work Assignment ID"
              name="work_assignment_id"
              control={control}
              size="small"
              error={!!formErrors?.work_assignment_id}
            />
            {formErrors?.work_assignment_id && (
              <FormHelperText>
                {formErrors.work_assignment_id.message}
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.contract_amount}>
            <ControlledTextInput
              fullWidth
              label="Amount"
              name="contract_amount"
              control={control}
              onChangeHandler={amountOnChangeHandler}
              size="small"
              error={!!formErrors?.contract_amount}
            />
            {formErrors?.contract_amount && (
              <FormHelperText>
                {formErrors.contract_amount.message}
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth>
            {/* @ts-expect-error Migrating ControlledAutocomplete to TS captured in #30536 */}
            <ControlledAutocomplete
              control={control}
              name="task_orders"
              label="Task Orders"
              multiple
              options={taskOrderOptions}
              onChangeHandler={taskOrderOnChangeHandler}
              valueHandler={taskOrderValueHandler}
              filterOptions={filterOptions}
              isOptionEqualToValue={isTaskOrderOptionEqualToValue}
              getOptionLabel={(option: TaskOrderOption | null) =>
                option?.label || ""
              }
              error={formErrors?.task_orders}
            />
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.description}>
            <ControlledTextInput
              fullWidth
              label="Description"
              multiline
              rows={3}
              name="description"
              control={control}
              size="small"
              error={!!formErrors.description}
            />
            {formErrors?.description && (
              <FormHelperText>{formErrors.description.message}</FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.status_note}>
            <ControlledTextInput
              fullWidth
              label="Status update"
              multiline
              rows={3}
              name="status_note"
              control={control}
              size="small"
            />
            {formErrors?.status_note && (
              <FormHelperText>{formErrors.status_note.message}</FormHelperText>
            )}
          </FormControl>
        </Grid>
        <Grid sx={{ marginY: theme.spacing(2) }} size={12}>
          <Divider />
        </Grid>
        <Grid size={12}>
          <FormControl fullWidth error={!!formErrors?.work_order_url}>
            <ControlledTextInput
              control={control}
              fullWidth
              error={!!formErrors?.work_order_url}
              label="Work Order Link"
              name="work_order_url"
              size="small"
            />
            {formErrors?.work_order_url ? (
              <FormHelperText>
                {formErrors.work_order_url.message}
              </FormHelperText>
            ) : (
              <FormHelperText>
                Optionally add a new file attachment to this work activity
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
      </Grid>
      <Grid
        container
        sx={{
          display: "flex",
          justifyContent: "flex-end",
        }}
      >
        <Grid sx={{ marginTop: 2 }}>
          <Button
            variant="contained"
            color="primary"
            startIcon={<CheckCircle />}
            type="submit"
            disabled={
              (!isDirty && !isNewActivity) || mutationState.loading || !isValid
            }
          >
            {mutationState.loading ? (
              <CircularProgress color="primary" size={20} />
            ) : (
              "Save"
            )}
          </Button>
        </Grid>
      </Grid>
    </form>
  );
};
export default ProjectWorkActivitiesForm;
