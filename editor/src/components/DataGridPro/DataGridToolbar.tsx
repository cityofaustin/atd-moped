import { Badge, Box, Button, Stack, Tooltip, Typography } from "@mui/material";
import { gridClasses } from "@mui/x-data-grid";
import {
  ColumnsPanelTrigger,
  FilterPanelTrigger,
  Toolbar,
  ToolbarButton,
  useGridRootProps,
} from "@mui/x-data-grid-pro";
import type { ReactNode } from "react";
import DocumentationIconLink from "src/components/DocumentationIconLink";

interface DataGridToolbarProps {
  title?: ReactNode;
  primaryActionButton?: ReactNode;
  secondaryActionButton?: ReactNode;
  showColumnsButton?: boolean;
  showFiltersButton?: boolean;
  documentationLink?: string | null;
  children?: ReactNode;
}

const DataGridToolbar = ({
  title,
  primaryActionButton,
  secondaryActionButton,
  showColumnsButton = false,
  showFiltersButton = false,
  documentationLink = null,
  children,
}: DataGridToolbarProps) => {
  const rootProps = useGridRootProps();
  const hasSecondRow = !!children;
  const ColumnSelectorIcon = rootProps.slots.columnSelectorIcon;
  const OpenFilterButtonIcon = rootProps.slots.openFilterButtonIcon;

  return (
    <>
      <Box
        sx={[
          {
            p: 2,
          },
          hasSecondRow
            ? {
                pb: 1,
              }
            : {
                pb: 2,
              },
        ]}
      >
        <Box
          sx={[
            {
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
            },
            hasSecondRow
              ? {
                  pb: 1,
                }
              : {
                  pb: 0,
                },
          ]}
        >
          <Box
            sx={{
              gap: 1,
              display: "flex",
              alignItems: "center",
            }}
          >
            <Typography variant="h2" color="primary">
              {title}
            </Typography>
            {documentationLink ? (
              <DocumentationIconLink
                iconButtonSx={{ minWidth: 3 }}
                documentationLink={documentationLink}
              />
            ) : null}
          </Box>
          {(primaryActionButton || secondaryActionButton) && (
            <Stack
              direction="row"
              spacing={1}
              sx={{
                alignItems: "center",
              }}
            >
              {secondaryActionButton}
              {primaryActionButton}
            </Stack>
          )}
        </Box>
        {/* Optional Second Row */}
        {!!hasSecondRow && <Box>{children}</Box>}
      </Box>
      {showColumnsButton || showFiltersButton ? (
        <Box
          sx={(theme) => ({
            [`& > .${gridClasses.toolbar}`]: {
              padding: `${theme.spacing(0.5)} ${theme.spacing(2)} ${theme.spacing(0)}`,
              justifyContent: "flex-start",
              minHeight: 0,
              flex: "none",
              borderBottom: 0,
            },
          })}
        >
          <Toolbar>
            {showColumnsButton && !rootProps.disableColumnSelector ? (
              <Tooltip title={rootProps.localeText.toolbarColumnsLabel}>
                <ColumnsPanelTrigger
                  render={(triggerProps) => (
                    <ToolbarButton
                      {...triggerProps}
                      render={
                        <Button
                          size="small"
                          startIcon={<ColumnSelectorIcon />}
                        />
                      }
                    >
                      {rootProps.localeText.toolbarColumns}
                    </ToolbarButton>
                  )}
                />
              </Tooltip>
            ) : null}
            {showFiltersButton && !rootProps.disableColumnFilter ? (
              <Tooltip title={rootProps.localeText.toolbarFiltersLabel}>
                <FilterPanelTrigger
                  render={(triggerProps, state) => (
                    <ToolbarButton
                      {...triggerProps}
                      render={
                        <Button
                          size="small"
                          startIcon={
                            <Badge
                              badgeContent={state.filterCount}
                              color="primary"
                            >
                              <OpenFilterButtonIcon />
                            </Badge>
                          }
                        />
                      }
                    >
                      {rootProps.localeText.toolbarFilters}
                    </ToolbarButton>
                  )}
                />
              </Tooltip>
            ) : null}
          </Toolbar>
        </Box>
      ) : null}
    </>
  );
};

export default DataGridToolbar;
