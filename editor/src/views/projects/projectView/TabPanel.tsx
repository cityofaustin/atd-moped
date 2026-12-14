import React from "react";
import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material";

interface TabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The index of the currently active tab */
  value: number;
  /** The index of this tab panel */
  index: number;
  /** MUI sx styles */
  sx?: SxProps<Theme> | null;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`moped-tabpanel-simple-${index}`}
      aria-labelledby={`moped-tabpanel-simple-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box
          className={props.className}
          sx={{
            p: 3,
          }}
        >
          {children}
        </Box>
      )}
    </div>
  );
}
export default TabPanel;
