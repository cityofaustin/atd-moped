import {
  Controller,
  type Control,
  type FieldValues,
  type Path,
} from "react-hook-form";
import TextField, { type TextFieldProps } from "@mui/material/TextField";

/**
 * Coerces empty strings to `null`
 */
const defaultOnChangeHandler = (
  value: string,
  field: { onChange: (value: unknown) => void }
) => field.onChange(value || null);

/**
 * Coerces falsey values to an empty string
 */
const defaultValueHandler = (value: unknown): string =>
  value == null ? "" : String(value);

export type ControlledTextInputProps<T extends FieldValues> = {
  /** Unique field name used in the react-hook-form data object. */
  name: Path<T>;
  /** react-hook-form `control` object from `useForm`. */
  control: Control<T>;
  /**
   * Callback fired when the input value changes. Keeps react-hook-form state
   * in sync with the field input state.
   *
   * @param value - the current input value (raw string from the event)
   * @param field - the react-hook-form field object
   */
  onChangeHandler?: (
    value: string,
    field: { onChange: (value: unknown) => void }
  ) => void;
  /**
   * Optional transform from the value stored in react-hook-form state to the
   * value rendered in the input. The value returned by this
   * function is passed to the `isOptionEqualToValue` test.
   */
  valueHandler?: (value: unknown) => string;
} & Omit<TextFieldProps, "name" | "value" | "onChange" | "control">;

/**
 * A react-hook-form wrapper of the MUI `TextField` component. Enables custom
 * transforms of the value saved in form state, which by default coerces empty
 * strings to `null`.
 */
export default function ControlledTextInput<T extends FieldValues>({
  name,
  control,
  onChangeHandler = defaultOnChangeHandler,
  valueHandler = defaultValueHandler,
  slotProps,
  ...inputProps
}: ControlledTextInputProps<T>) {
  // @ts-expect-error - InputProps was removed from TextFieldProps in MUI v6 but is still passed by legacy callers
  const { InputProps, ...textFieldProps } = inputProps || {};
  // Merge legacy `InputProps` into `slotProps.input` so callers can use either API;
  // `slotProps.input` wins on conflicts and may be an object or an ownerState callback
  const { input: inputSlotProps, ...otherSlotProps } = slotProps ?? {};
  const mergedSlotProps: TextFieldProps["slotProps"] = {
    ...otherSlotProps,
    input:
      typeof inputSlotProps === "function"
        ? (ownerState) => ({ ...InputProps, ...inputSlotProps(ownerState) })
        : { ...InputProps, ...inputSlotProps },
  };

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <TextField
          {...field}
          {...textFieldProps}
          value={valueHandler(field.value)}
          onChange={(e) => onChangeHandler(e.target.value, field)}
          slotProps={mergedSlotProps}
        />
      )}
    />
  );
}
