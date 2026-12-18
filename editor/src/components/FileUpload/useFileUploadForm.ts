import React, { useState } from "react";
import { type MopedProjectFilesQuery } from "src/gql/graphql";
import type { FilePondFile, FilePondErrorDescription } from "filepond";

type MopedProjectFileTypes = MopedProjectFilesQuery["moped_file_types"][number];

export type FileDataBundleType = {
  name: string | null;
  type: MopedProjectFileTypes["id"] | "";
  description: string | null;
  key: string | null;
  file: FilePondFile | null;
  url: string | null;
};

// Checks if the field is a string and returns its length or 0 if field is null
const fieldLength = (value: string | null) => {
  if (value !== null) {
    return value.length;
  }
  return 0;
};

// Hook that manages file upload form state and logic
export const useFileUploadForm = () => {
  /**
   * @constant {string} fileName - Contains a human-readable file name
   * @constant {string} fileType- Contains an integer representing file type
   * @constant {string} fileDescription - Contains a human-readable file description
   * @constant {string} fileKey - The location of the file in S3
   * @constant {Object} fileObject - Contains the file object, including metadata.
   * @constant {bool} fileReady - True if we have everything we need to commit the file to the DB
   * @constant {bool} externalFile - True if user toggled external file switch
   * @constant {string} externalFileLink - external file location string
   */
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileType, setFileType] = useState<MopedProjectFileTypes["id"] | "">(
    ""
  );
  const [fileDescription, setFileDescription] = useState<string | null>(null);
  const [fileKey, setFileKey] = useState<string | null>(null);
  const [fileObject, setFileObject] = useState<FilePondFile | null>(null);
  const [externalFile, setExternalFile] = useState(false);
  const [externalFileLink, setExternalFileLink] = useState<string | null>(null);

  const fileReady = externalFile
    ? fieldLength(fileName) > 0 &&
      Number.isInteger(fileType) &&
      fieldLength(externalFileLink) > 0
    : fieldLength(fileName) > 0 &&
      Number.isInteger(fileType) &&
      fieldLength(fileKey) > 0 &&
      fileObject != null;

  const buildFileBundle = (): FileDataBundleType => ({
    name: fileName || null,
    type: fileType,
    description: fileDescription || null,
    key: fileKey,
    file: fileObject,
    url: externalFileLink || null,
  });

  /**
   * Resets all the values in the file upload component
   */
  const clearState = () => {
    setFileName(null);
    setFileType("");
    setFileDescription(null);
    setFileKey(null);
    setFileObject(null);
    setExternalFile(false);
    setExternalFileLink(null);
  };

  const handleFileNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileName(e.target.value.trim());
  };

  const handleFileDescriptionChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setFileDescription(e.target.value.trim());
  };

  const handleFileTypeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileType(Number(e.target.value));
  };

  const handleExternalLinkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setExternalFileLink(e.target.value.trim());
  };

  const handleToggleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setExternalFile(e.target.checked);
    if (!e.target.checked) {
      setExternalFileLink(null);
    }
  };

  // Logic that needs to be run after the file has been uploaded to S3
  const handleOnFileProcessed = (fileKey: string) => {
    setFileKey(fileKey);
  };

  // Logic that needs to be run after a file has been added to the uploader
  const handleOnFileAdded = (
    error: FilePondErrorDescription,
    file: FilePondFile
  ) => {
    if (error === null) {
      setFileObject(file);
    }
  };

  return {
    fileName,
    fileType,
    fileDescription,
    fileKey,
    fileObject,
    externalFile,
    externalFileLink,
    fileReady,
    buildFileBundle,
    clearState,
    handleFileNameChange,
    handleFileDescriptionChange,
    handleFileTypeChange,
    handleExternalLinkChange,
    handleToggleChange,
    handleOnFileProcessed,
    handleOnFileAdded,
  };
};
