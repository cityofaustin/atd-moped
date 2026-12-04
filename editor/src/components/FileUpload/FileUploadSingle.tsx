import React from "react";
import {
  Grid,
  TextField,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  Select,
  MenuItem,
  Switch,
} from "@mui/material";
import FileUpload from "src/components/FileUpload/FileUpload";
import { type GetFundingLookupsQuery } from "src/gql/graphql";
import type { FilePondFile, FilePondErrorDescription } from "filepond";

interface FileUploadSingleProps {
  /** integer representing the project id. This is used to generate the S3 presigned URL for file upload */
  projectId?: number;
  /** array of file types lookup options */
  fileTypesLookup: GetFundingLookupsQuery["moped_file_types"];
  /** Contains an integer representing file type (see moped_file_types DB table) */
  fileType: GetFundingLookupsQuery["moped_file_types"][number]["id"] | "";
  /** True if user toggled external file switch */
  externalFile: boolean;
  /** onChange handler for file name text field */
  handleFileNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** onChange handler for file description text field */
  handleFileDescriptionChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** onChange handler for file type select */
  handleFileTypeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** onChange handler for external file link text field */
  handleExternalLinkChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** onChange handler for external file toggle switch */
  handleToggleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** callback for when a file has been processed */
  handleOnFileProcessed: (fileKey: string) => void;
  /** callback for when a file has been added */
  handleOnFileAdded: (
    error: FilePondErrorDescription,
    file: FilePondFile
  ) => void;
}

// Form for uploading a single file to S3 and saving the file metadata to the database
const FileUploadSingle = ({
  projectId,
  fileTypesLookup,
  fileType,
  externalFile,
  handleFileNameChange,
  handleFileDescriptionChange,
  handleFileTypeChange,
  handleExternalLinkChange,
  handleToggleChange,
  handleOnFileProcessed,
  handleOnFileAdded,
}: FileUploadSingleProps) => {
  return (
    <Grid container style={{ marginTop: "5px" }}>
      <Grid
        size={{
          xs: 12,
          md: 12,
        }}
      >
        <TextField
          autoFocus
          sx={(theme) => ({
            marginTop: theme.spacing(2),
            marginBottom: theme.spacing(2),
          })}
          id="file-name-input"
          multiline={false}
          label={"File name"}
          value={undefined}
          onChange={handleFileNameChange}
          fullWidth
          helperText={"Required"}
        />

        <FormControl>
          <InputLabel id="select-dropdown-filetype">Type</InputLabel>
          <Select
            labelId="select-dropdown-filetype"
            sx={(theme) => ({ width: theme.spacing(25) })}
            value={String(fileType)}
            label="Type"
            onChange={handleFileTypeChange}
          >
            {fileTypesLookup.map((type) => (
              <MenuItem key={type.id} value={type.id}>
                {type.name}
              </MenuItem>
            ))}
          </Select>
          <FormHelperText>Required</FormHelperText>
        </FormControl>

        <TextField
          sx={(theme) => ({
            marginTop: theme.spacing(2),
            marginBottom: theme.spacing(2),
          })}
          id="standard-multiline-static"
          label={"Description"}
          multiline
          rows={4}
          defaultValue={null}
          onChange={handleFileDescriptionChange}
          fullWidth
        />

        <FormControl>
          <FormControlLabel
            value="external"
            control={
              <Switch
                color="primary"
                checked={externalFile}
                onChange={handleToggleChange}
              />
            }
            label="Link to file"
            labelPlacement="start"
          />
        </FormControl>
      </Grid>
      <Grid
        sx={(theme) => ({ marginTop: theme.spacing(2) })}
        size={{
          xs: 12,
          md: 12,
        }}
      >
        {externalFile ? (
          <TextField
            autoFocus
            id="file-name-input"
            multiline={false}
            label={"Link"}
            value={undefined}
            onChange={handleExternalLinkChange}
            fullWidth
            helperText={"Required. Enter URL or network location"}
          />
        ) : (
          <FileUpload
            limit={1}
            sizeLimit={"1024MB"}
            projectId={String(projectId)}
            onFileProcessed={handleOnFileProcessed}
            onFileAdded={handleOnFileAdded}
          />
        )}
      </Grid>
    </Grid>
  );
};

export default FileUploadSingle;
