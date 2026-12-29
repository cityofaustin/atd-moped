import { Link as RouterLink } from "react-router";
import { Tooltip } from "@mui/material";
import Link from "@mui/material/Link";
import IconButton, { type IconButtonProps } from "@mui/material/IconButton";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";

interface DocumentationIconLinkProps {
  tooltipText?: string;
  documentationLink: string;
  size?: IconButtonProps["size"];
  iconButtonSx?: IconButtonProps["sx"];
}

const DocumentationIconLink = ({
  tooltipText = "View documentation",
  documentationLink,
  size = "small",
  iconButtonSx = {},
}: DocumentationIconLinkProps) => (
  <Tooltip title={tooltipText}>
    <Link
      component={RouterLink}
      to={documentationLink}
      target="_blank"
      underline="none"
      sx={{
        display: "flex",
        alignItems: "center",
      }}
    >
      <IconButton sx={iconButtonSx} color="inherit" size={size}>
        <MenuBookOutlined sx={{ color: "text.secondary" }} fontSize="small" />
      </IconButton>
    </Link>
  </Tooltip>
);

export default DocumentationIconLink;
