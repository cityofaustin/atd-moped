import React from "react";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import ExternalLink from "src/components/ExternalLink";
import CopyTextButton from "src/components/CopyTextButton";
import downloadFileAttachment from "src/utils/downloadFileAttachment";
import { isValidUrl } from "src/utils/urls";
import { cleanUpFileKey } from "src/views/projects/projectView/ProjectFiles/helpers";
import { getCognitoSession } from "src/auth/session";

interface ProjectFileLinkProps {
  /** S3 upload: clickable link that triggers a download */
  fileKey: string | null;
  /** Valid URL: external link or Network path: monospace text block */
  fileUrl: string | null;
  /** Name of the file */
  fileName: string;
  /** Whether to display a condensed version of the file link */
  condensed?: boolean;
  /** Whether to show the network path style for valid URLs that are not http/https */
  showNetworkPathStyles?: boolean;
}

/**
 * Renders a file link based on the file type
 */
const ProjectFileLink = ({
  fileKey,
  fileUrl,
  fileName,
  condensed = false,
  showNetworkPathStyles = true,
}: ProjectFileLinkProps) => {
  /* Download file */
  if (fileKey) {
    const displayName = cleanUpFileKey(fileKey);
    return (
      <Link
        onClick={() => downloadFileAttachment(fileKey, getCognitoSession)}
        noWrap={condensed}
        sx={{
          cursor: "pointer",
          ...(condensed && {
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }),
        }}
        title={displayName}
      >
        {fileName || displayName}
      </Link>
    );
  }

  /* Show url to file */
  if (fileUrl && isValidUrl(fileUrl)) {
    return (
      <ExternalLink
        linkProps={{
          sx: {
            cursor: "pointer",
            overflow: "hidden",
            display: "block",
            textOverflow: "ellipsis",
          },
          noWrap: condensed,
          title: fileUrl,
        }}
        url={fileUrl}
        text={fileName}
        useFriendlyUrl={false}
        showExternalLinkIcon={false}
      />
    );
  }

  /* Show network path or invalid url as monospace text */
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        width: "100%",
        overflow: "hidden",
      }}
    >
      <Typography
        noWrap={condensed}
        sx={{
          ...(showNetworkPathStyles && {
            backgroundColor: "#eee",
            fontFamily: "monospace",
            px: 0.5,
          }),
          fontSize: "14px",
          flexShrink: 1,
          minWidth: 0,
          ...(condensed
            ? {
                overflow: "hidden",
                textOverflow: "ellipsis",
                cursor: "default",
              }
            : { display: "block", wordWrap: "break-word" }),
        }}
        title={fileUrl ?? ""}
      >
        {fileName}
      </Typography>
      <CopyTextButton
        textToCopy={fileUrl ?? ""}
        copyButtonText="Copy network location"
        iconButtonProps={{ size: "small" }}
        iconProps={{ fontSize: "small" }}
        iconOnly
      />
    </Box>
  );
};

export default ProjectFileLink;
