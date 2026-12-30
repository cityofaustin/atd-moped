import { useMemo } from "react";
import { type FetchResult, type MutationTuple } from "@apollo/client";
// @ts-expect-error yup 0.29 does not ship type declarations; upgrade captured in #30538
import * as yup from "yup";
import {
  removeDecimalsAndTrailingNumbers,
  removeNonIntegers,
  INT_4_MAX,
  outOfRangeErrorMessage,
} from "src/utils/numberFormatters";
import { getExternalLinkText } from "src/utils/urls";
import {
  type AddWorkActivityMutation,
  type AddWorkActivityMutationVariables,
  type UpdateWorkActivityMutation,
  type UpdateWorkActivityMutationVariables,
} from "src/gql/graphql";
import { type HandleSnackbar } from "src/components/useFeedbackSnackbar";
import {
  type EditableWorkActivity,
  type TaskOrder,
  type WorkActivityRecordType,
} from "src/views/projects/projectView/ProjectWorkActivity/helpers";

/** Form values; optional fields are undefined until they are filled out for a new activity */
export type WorkActivityFormValues = Pick<
  WorkActivityRecordType,
  "project_id" | "status_id" | "task_orders"
> &
  Partial<
    Pick<
      WorkActivityRecordType,
      | "id"
      | "workgroup_contractor"
      | "contract_number"
      | "description"
      | "work_assignment_id"
      | "contract_amount"
      | "status_note"
    >
  > & {
    /** Not a work activity column in use; creates a file attachment on save */
    work_order_url?: string | null;
  };

export type TaskOrderOption = {
  label: string;
  value: TaskOrder;
};

/** The part of the react-hook-form field object that our change handlers use */
type FormField = { onChange: (value: unknown) => void };

/** Result of either the add or update mutation */
type WorkActivityMutationResult = FetchResult<
  Partial<AddWorkActivityMutation & UpdateWorkActivityMutation>
>;

export type OnSubmitCallback = ({
  mutation,
}: {
  mutation: WorkActivityMutationResult;
}) => void;

export const IMPLEMENTATION_WORKGROUP_OPTIONS = [
  "Arterial Management",
  "Markings",
  "Signs",
  "Sidewalks and Urban Trails",
  "General contractor",
  "Other",
];

const DEFAULT_ACTIVITY_VALUES: Pick<
  WorkActivityFormValues,
  "status_id" | "task_orders"
> = {
  status_id: 1, // "planned"
  task_orders: [],
};

export const activityValidationSchema = yup.object().shape({
  workgroup_contractor: yup
    .string()
    .max(500, "Must be less than 500 characters")
    .nullable(),
  contract_number: yup
    .string()
    .max(500, "Must be less than 500 characters")
    .nullable(),
  description: yup
    .string()
    .max(5000, "Must be less than 5,000 characters")
    .nullable(),
  work_assignment_id: yup
    .string()
    .max(500, "Must be less than 500 characters")
    .nullable(),
  contract_amount: yup
    .number()
    .max(INT_4_MAX, outOfRangeErrorMessage)
    .nullable(),
  status_id: yup.number().required(),
  status_note: yup
    .string()
    .max(5000, "Must be less than 5,000 characters")
    .nullable(),
  task_orders: yup.array().nullable(),
  id: yup.number().optional(),
  project_id: yup.number().required(),
  work_order_url: yup.string().url("Must be a valid link").nullable(),
});

/**
 * Parses an input string and saves an integer string or null. The validation schema
 * casts the string to a number on submit.
 * @param value - from form input
 * @param field - react-hook-form field object
 */
export const amountOnChangeHandler = (value: string, field: FormField) => {
  const integerValue = value
    ? removeNonIntegers(removeDecimalsAndTrailingNumbers(value))
    : null;
  // if after removing non integers, we are only left we an empty string, handle as null
  const handledValue = integerValue ? integerValue : null;
  field.onChange(handledValue);
};

/**
 * Extract task order data from select options or `null` if
 * no options are selected
 * @param optionArray - array of task order options
 * @param field - react-hook-form field object
 */
export const taskOrderOnChangeHandler = (
  optionArray: TaskOrderOption[] | null,
  field: FormField
) => {
  const taskOrders = optionArray?.map((o) => o.value) ?? [];
  field.onChange(taskOrders.length > 0 ? taskOrders : null);
};

export const isTaskOrderOptionEqualToValue = (
  option: TaskOrderOption,
  selectedOption: TaskOrderOption
) => {
  return option.value.task_order === selectedOption.value.task_order;
};

/**
 * Create task order select options by assigning the tk object as the `value`
 * and the tk display name as the `label`
 */
export const useTaskOrderOptions = (
  taskOrderData: TaskOrder[] | null
): TaskOrderOption[] =>
  useMemo(() => {
    if (!taskOrderData) return [];
    return taskOrderData.map((tk) => ({ label: tk.display_name, value: tk }));
  }, [taskOrderData]);

/**
 * Only these fields will be included in the form submit payload
 */
const createActivityPayload = (data: WorkActivityFormValues) => ({
  workgroup_contractor: data.workgroup_contractor,
  contract_number: data.contract_number,
  description: data.description,
  work_assignment_id: data.work_assignment_id,
  contract_amount: data.contract_amount,
  status_id: data.status_id,
  status_note: data.status_note,
  task_orders: data.task_orders,
});

const createFileDetails = (workOrderUrl: string, projectId: number) => ({
  project_id: projectId,
  file_name: getExternalLinkText(workOrderUrl) ?? "Work order link",
  file_type: 5,
  file_size: 0,
  file_url: workOrderUrl,
});

interface OnSubmitActivityArgs {
  /** Validated form values */
  data: WorkActivityFormValues;
  /** Mutation used when the form values have no id */
  addWorkActivity: MutationTuple<
    AddWorkActivityMutation,
    AddWorkActivityMutationVariables
  >[0];
  /** Mutation used when the form values have an id */
  updateWorkActivity: MutationTuple<
    UpdateWorkActivityMutation,
    UpdateWorkActivityMutationVariables
  >[0];
  /** Fires after the mutation succeeds */
  onSubmitCallback: OnSubmitCallback;
  /** Function to handle snackbar notifications for user feedback */
  handleSnackbar: HandleSnackbar;
}

export const onSubmitActivity = ({
  data,
  addWorkActivity,
  updateWorkActivity,
  onSubmitCallback,
  handleSnackbar,
}: OnSubmitActivityArgs) => {
  const { id, project_id, work_order_url: workOrderUrl } = data;

  const payload = createActivityPayload(data);
  const fileDetails = workOrderUrl
    ? createFileDetails(workOrderUrl, project_id)
    : null;

  // if there is an id, this is an update mutation, otherwise its an add mutation
  const request: Promise<WorkActivityMutationResult> = id
    ? updateWorkActivity({
        variables: {
          id,
          object: payload,
          fileObjects: fileDetails
            ? [
                {
                  ...fileDetails,
                  files_project_work_activities: { data: [{ entity_id: id }] },
                },
              ]
            : [],
        },
      })
    : addWorkActivity({
        variables: {
          object: {
            ...payload,
            project_id,
            ...(fileDetails && {
              work_activity_files: {
                data: [{ moped_project_file: { data: fileDetails } }],
              },
            }),
          },
        },
      });

  request
    .then((mutation) => onSubmitCallback({ mutation }))
    .catch((error) => {
      handleSnackbar(
        true,
        id ? "Error updating work activity" : "Error adding work activity",
        "error",
        error
      );
    });
};

export const useDefaultValues = (
  activity: EditableWorkActivity
): WorkActivityFormValues =>
  useMemo(() => {
    if (activity.id) {
      return activity;
    } else return { ...activity, ...DEFAULT_ACTIVITY_VALUES };
  }, [activity]);
