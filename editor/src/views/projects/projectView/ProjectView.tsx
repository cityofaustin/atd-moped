import React, { useState, useCallback, useContext, useMemo } from "react";
import { useMutation, useQuery } from "@apollo/client";
import type {
  ApolloError,
  ApolloQueryResult,
  DocumentNode,
} from "@apollo/client";
import {
  NavLink as RouterLink,
  useParams,
  useSearchParams,
  useLocation,
} from "react-router";
import { ErrorBoundary } from "react-error-boundary";

import {
  Breadcrumbs,
  Link,
  Button,
  Box,
  Container,
  Card,
  Divider,
  CircularProgress,
  AppBar,
  Tab,
  Tabs,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Grid,
  Menu,
  MenuItem,
  Fade,
  ListItemIcon,
  ListItemText,
  Typography,
  IconButton,
} from "@mui/material";
import NavigateNextIcon from "@mui/icons-material/NavigateNext";

import Page from "src/components/Page";
import ProjectSummary from "src/views/projects/projectView/ProjectSummary/ProjectSummary";
import MapView from "src/views/projects/projectView/ProjectComponents";
import ProjectFunding from "src/views/projects/projectView/ProjectFunding";
import ProjectTeam from "src/views/projects/projectView/ProjectTeam/ProjectTeam";
import ProjectTimeline from "src/views/projects/projectView/ProjectTimeline";
import ProjectNotes from "src/views/projects/projectView/ProjectNotes";
import ProjectFiles from "src/views/projects/projectView/ProjectFiles/ProjectFiles";
import TabPanel from "src/views/projects/projectView/TabPanel";
import { PROJECT_ARCHIVE, SUMMARY_QUERY } from "src/queries/project";
import ProjectActivityLog from "src/views/projects/projectView/ProjectActivityLog";
import ProjectNameEditable from "src/views/projects/projectView/ProjectNameEditable";
import ProjectFollowButton from "src/views/projects/projectView/ProjectFollowButton";

import { useMopedUser } from "src/auth/auth";
import {
  useFeedbackSnackbar,
  type HandleSnackbar,
} from "src/components/useFeedbackSnackbar";
import type { ProjectSummaryQuery } from "src/gql/graphql";

import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import CreateOutlinedIcon from "@mui/icons-material/CreateOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import NotFoundView from "src/views/errors/NotFoundView";
import ProjectListViewQueryContext from "src/components/QueryContextProvider";
import FallbackComponent from "src/components/FallbackComponent";
import FeedbackSnackbar from "src/components/FeedbackSnackbar";
import ProjectStatusBadge from "src/views/projects/projectView/ProjectStatusBadge";
import MopedDataGridRowLink from "src/components/MopedDataGridRowLink";
import { highlightedRowParam } from "./ProjectPhases";

interface DialogState {
  title: React.ReactNode;
  body: React.ReactNode;
  actions: React.ReactNode;
}

/**
 * Props that ProjectView passes to every tab component
 */
export interface ProjectTabProps {
  loading: boolean;
  error?: ApolloError;
  projectId: number;
  /** The project summary query result */
  data: ProjectSummaryQuery;
  refetch: () => Promise<ApolloQueryResult<ProjectSummaryQuery>>;
  projectName: string | null | undefined;
  phaseKey: string | undefined;
  phaseName: string | undefined;
  parentProjectId: number | null | undefined;
  eCaprisSubprojectId: string | null | undefined;
  /** Closes the current tab and returns to the Summary tab */
  onCloseTab: () => void;
  listViewQuery: DocumentNode | null | undefined;
  handleSnackbar: HandleSnackbar;
}

interface ProjectTab {
  label: string;
  Component: React.ComponentType<ProjectTabProps>;
  param: string;
}

function a11yProps(index: number) {
  return {
    id: `simple-tab-${index}`,
    "aria-controls": `simple-tabpanel-${index}`,
  };
}

/**
 * ProjectSummary and ProjectNotes are still JS files whose JSDoc `@param` tags make TS infer
 * incorrect prop types, so they are cast until those components are migrated to TS.
 */
const TABS: ProjectTab[] = [
  {
    label: "Summary",
    Component: ProjectSummary as unknown as ProjectTab["Component"],
    param: "summary",
  },
  { label: "Map", Component: MapView, param: "map" },
  { label: "Timeline", Component: ProjectTimeline, param: "timeline" },
  { label: "Team", Component: ProjectTeam, param: "team" },
  { label: "Funding", Component: ProjectFunding, param: "funding" },
  {
    label: "Notes",
    Component: ProjectNotes as unknown as ProjectTab["Component"],
    param: "notes",
  },
  { label: "Files", Component: ProjectFiles, param: "files" },
  {
    label: "Activity",
    Component: ProjectActivityLog,
    param: "activity_log",
  },
];

/**
 * Get the index of the currently active tab
 */
const useActiveTabIndex = (tabName: string) =>
  useMemo(() => {
    const activeTabIndex = TABS.findIndex((tab) => tab.param === tabName);
    return activeTabIndex > -1 ? activeTabIndex : 0;
  }, [tabName]);

/**
 * The project summary view
 */
const ProjectView = () => {
  const { projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const activeTab = useActiveTabIndex(searchParams.get("tab") ?? "");

  /* Create link back to previous filters using queryString state passed with React Router */
  const locationState = location?.state;
  const previousProjectListViewQueryString = locationState
    ? locationState.queryString
    : null;
  const allProjectsLink = !previousProjectListViewQueryString
    ? "/moped/projects"
    : `/moped/projects${previousProjectListViewQueryString}`;

  /**
   * @constant isEditing - When true, it signals a child component we want to edit the project name
   * @constant dialogOpen - When true, the dialog shows
   * @constant dialogState - Contains the 'title', 'body' and 'actions' as either string or JSX
   * @constant anchorElement - The element our 'MoreHorizontal' menu anchors to.
   * @constant snackbarState - The current state of the snackbar's configuration
   * @constant menuOpen - If true, it shows the menu component. Immutable.
   */
  const [isEditing, setIsEditing] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogState, setDialogState] = useState<DialogState | null>(null);
  const [anchorElement, setAnchorElement] = useState<HTMLElement | null>(null);

  const menuOpen = Boolean(anchorElement);

  const queryContext = useContext(ProjectListViewQueryContext);

  const mopedUser = useMopedUser();
  const userId = mopedUser?.user_id;

  const { snackbarState, handleSnackbar, handleSnackbarClose } =
    useFeedbackSnackbar();

  /**
   * The query to gather the project summary data
   */
  const { loading, error, data, refetch } = useQuery(SUMMARY_QUERY, {
    variables: { projectId: Number(projectId), userId },
    fetchPolicy: "network-only",
  });

  const isFollowing = (data?.moped_user_followed_projects?.length ?? 0) > 0;

  /**
   * Navigate to a tab by index, preserving location state
   */
  const navigateToTab = useCallback(
    (tabIndex: number) => {
      setSearchParams({ tab: TABS[tabIndex].param }, { state: locationState });
      if (tabIndex === 0) refetch();
    },
    [refetch, setSearchParams, locationState]
  );

  /**
   * Handles the click on a tab, which should trigger a change.
   * @param event - The click event
   * @param newTab - The number of the tab
   */
  const handleChange = useCallback(
    (_event: React.SyntheticEvent, newTab: number) => {
      navigateToTab(newTab);
    },
    [navigateToTab]
  );

  /**
   * The mutation to soft-delete the project
   */
  const [archiveProject] = useMutation(PROJECT_ARCHIVE);

  /**
   * Clears the dialog contents
   */
  const clearDialogContent = () => {
    setDialogState(null);
  };

  /**
   * Changes the dialog contents
   * @param title - The title of the dialog
   * @param body - The body of the dialog
   * @param actions - The buttons area for the dialog at the bottom
   */
  const setDialogContent = (
    title: React.ReactNode,
    body: React.ReactNode,
    actions: React.ReactNode
  ) => {
    setDialogState({
      title: title,
      body: body,
      actions: actions,
    });
  };

  /**
   * Opens the dialog
   */
  const handleDialogOpen = () => {
    setDialogOpen(true);
  };

  /**
   * Closes the dialog, and clears its contents
   */
  const handleDialogClose = () => {
    setDialogOpen(false);
    clearDialogContent();
  };

  /**
   * Handles mouse event to open the menu
   * @param event - The mouse click event
   */
  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorElement(event.currentTarget);
  };

  /**
   * Closes the menu by clearing the anchor element state
   */
  const handleMenuClose = () => {
    setAnchorElement(null);
  };

  /**
   * Handles the rename menu option click
   */
  const handleRenameClick = () => {
    setIsEditing(true);
    handleMenuClose();
  };

  /**
   * Handles the delete menu option click
   */
  const handleDeleteClick = () => {
    setDialogContent(
      "Are you sure?",
      <span>
        If you delete this project, it will no longer be visible in Moped or
        accessible in applications that use Moped data.
        <br />
        <br />
        If you need to restore a deleted project, please{" "}
        <Link
          href={
            "https://atd.knack.com/dts#new-service-request/?view_249_vars=%7B%22field_398%22%3A%22Bug%20Report%20%E2%80%94%20Something%20is%20not%20working%22%2C%22field_1130%22%3A%5B%225d8938ed899f8d001156b66f%22%5D%7D"
          }
          target="new"
        >
          submit a Data &amp; Technology Services support request
        </Link>
        .
      </span>,
      <>
        <Button onClick={handleDialogClose}>Cancel</Button>
        <Button onClick={handleDelete}>Delete project</Button>
      </>
    );
    handleDialogOpen();
    handleMenuClose();
  };

  /**
   * Makes actual soft-deletion by running the mutation
   */
  const handleDelete = () => {
    // Change the contents of the dialog
    setDialogContent("Please wait", <CircularProgress />, null);

    // run the mutation
    archiveProject({
      variables: { projectId: Number(projectId) },
    })
      .then(() => {
        // Do not close the dialog, redirect will take care
        window.location.href = "/moped/projects";
      })
      .catch((err) => {
        // If there is an error, show it in the dialog
        setDialogContent(
          "Error",
          "It appears there was an error while deleting, please contact the Data & Technology Services department. Reference: " +
            String(err),
          <Button onClick={handleDialogClose}>Close</Button>
        );
      });
  };

  /**
   * Establishes the project status for our badge
   */
  const currentPhase =
    data?.moped_project?.[0]?.moped_proj_phases?.[0]?.moped_phase;
  const currentPhaseId =
    data?.moped_project?.[0]?.moped_proj_phases?.[0]?.project_phase_id;
  const isProjectDeleted = data?.moped_project[0]?.is_deleted ?? false;

  /**
   * This function exists to enable closing the Map tab
   */
  const onCloseTab = useCallback(() => {
    navigateToTab(0);
  }, [navigateToTab]);

  return (
    <>
      {data && !data?.moped_project?.length && <NotFoundView />}
      {data && !!data?.moped_project?.length && (
        <Page
          title={
            loading
              ? "Project Summary Page"
              : `${data.moped_project[0].project_name_full} #${data.moped_project[0].project_id}`
          }
        >
          <Container maxWidth="xl">
            <ErrorBoundary FallbackComponent={FallbackComponent}>
              <Card
                sx={(theme) => ({
                  marginTop: theme.spacing(3),
                })}
              >
                {loading ? (
                  <CircularProgress />
                ) : (
                  <Box
                    sx={(theme) => ({
                      flexGrow: 1,
                      backgroundColor: theme.palette.background.paper,
                    })}
                  >
                    <Box
                      sx={{
                        pt: 2,
                        px: 3,
                      }}
                    >
                      <Breadcrumbs
                        aria-label="breadcrumb"
                        sx={{ color: "primary.main" }}
                        separator={<NavigateNextIcon fontSize="small" />}
                      >
                        <Link color="inherit" href={allProjectsLink}>
                          {`${
                            previousProjectListViewQueryString
                              ? "Filtered"
                              : "All"
                          } projects`}
                        </Link>
                        <Typography sx={{ color: "text.primary" }}>
                          {`Project #${data.moped_project[0].project_id}`}
                        </Typography>
                      </Breadcrumbs>
                    </Box>
                    <Box
                      sx={{
                        px: 3,
                        pb: 1,
                      }}
                    >
                      <Grid container>
                        <Grid
                          sx={(theme) => ({
                            minHeight: theme.spacing(8), // Prevent jumping when edit form appears
                            display: "flex",
                            alignItems: "center",
                            minWidth: 0, // Wrap long names
                            [theme.breakpoints.down("lg")]: {
                              my: 1, // Add margin when on small screen and stacked vertically
                            },
                          })}
                          size="grow"
                        >
                          <Box sx={{ minWidth: 0, width: "100%" }}>
                            <ProjectNameEditable
                              projectData={data.moped_project[0]}
                              projectId={projectId}
                              isEditing={isEditing}
                              setIsEditing={setIsEditing}
                              handleSnackbar={handleSnackbar}
                              refetch={refetch}
                            />
                          </Box>
                        </Grid>
                        <Grid
                          sx={{
                            justifyItems: "right",
                            display: "flex",
                            alignItems: "center",
                            gap: 2,
                            flexShrink: 0,
                            marginLeft: 2,
                          }}
                        >
                          <Box>
                            <MopedDataGridRowLink
                              projectId={Number(projectId)}
                              tab={"timeline"}
                              highlightedRowParam={highlightedRowParam}
                              paramId={Number(currentPhaseId)}
                            >
                              <ProjectStatusBadge
                                phaseKey={currentPhase?.phase_key ?? ""}
                                phaseName={currentPhase?.phase_name ?? ""}
                              />
                            </MopedDataGridRowLink>
                          </Box>
                          <Box>
                            <ProjectFollowButton
                              projectId={projectId}
                              isFollowing={isFollowing}
                              refetch={refetch}
                              handleSnackbar={handleSnackbar}
                            />
                            <IconButton onClick={handleMenuOpen}>
                              <MoreHorizIcon
                                aria-controls="fade-menu"
                                aria-haspopup="true"
                                sx={{
                                  fontSize: "2rem",
                                  float: "right",
                                  cursor: "pointer",
                                }}
                              />
                            </IconButton>
                            <Menu
                              id="fade-menu"
                              anchorEl={anchorElement}
                              keepMounted
                              open={menuOpen}
                              onClose={handleMenuClose}
                              autoFocus={false}
                              anchorOrigin={{
                                vertical: "bottom",
                                horizontal: "center",
                              }}
                              transformOrigin={{
                                vertical: "top",
                                horizontal: "center",
                              }}
                              slots={{
                                transition: Fade,
                              }}
                            >
                              <MenuItem
                                onClick={handleRenameClick}
                                sx={(theme) => ({
                                  minWidth: theme.spacing(14),
                                })}
                                selected={false}
                              >
                                <ListItemIcon
                                  sx={(theme) => ({
                                    minWidth: theme.spacing(2),
                                  })}
                                >
                                  <CreateOutlinedIcon />
                                </ListItemIcon>
                                <ListItemText primary="Rename" />
                              </MenuItem>
                              <MenuItem
                                onClick={handleDeleteClick}
                                sx={(theme) => ({
                                  minWidth: theme.spacing(14),
                                })}
                                selected={false}
                              >
                                <ListItemIcon
                                  sx={(theme) => ({
                                    minWidth: theme.spacing(2),
                                  })}
                                >
                                  <DeleteOutlinedIcon />
                                </ListItemIcon>
                                <ListItemText primary="Delete" />
                              </MenuItem>
                            </Menu>
                          </Box>
                        </Grid>
                      </Grid>
                    </Box>
                    <Divider />
                    <AppBar
                      sx={(theme) => ({
                        backgroundColor: theme.palette.background.paper,
                        color: theme.palette.text.secondary,
                      })}
                      position="static"
                    >
                      <Tabs
                        sx={(theme) => ({
                          "& .MuiTabs-indicator": {
                            backgroundColor: theme.palette.primary.light,
                          },
                        })}
                        value={activeTab}
                        onChange={handleChange}
                        variant="scrollable"
                        aria-label="Project Details Tabs"
                      >
                        {TABS.map((tab, i) => {
                          return (
                            <Tab
                              sx={(theme) => ({
                                minWidth: "160px",
                                "&.Mui-selected": {
                                  color: theme.palette.text.primary,
                                },
                              })}
                              key={tab.label}
                              label={tab.label}
                              {...a11yProps(i)}
                            />
                          );
                        })}
                      </Tabs>
                    </AppBar>
                    {TABS.map((tab, i) => {
                      const TabComponent = tab.Component;
                      const projectId = data.moped_project[0].project_id;

                      return (
                        <TabPanel
                          data-name={"moped-project-view-tabpanel"}
                          key={tab.label}
                          value={activeTab}
                          index={i}
                          sx={
                            tab.label === "Map"
                              ? {
                                  padding: 0,
                                }
                              : null
                          }
                        >
                          <TabComponent
                            loading={loading}
                            projectId={projectId}
                            data={data}
                            error={error}
                            refetch={refetch}
                            projectName={
                              data.moped_project[0].project_name_full
                            }
                            phaseKey={currentPhase?.phase_key}
                            phaseName={currentPhase?.phase_name}
                            parentProjectId={
                              data.moped_project[0].parent_project_id
                            }
                            eCaprisSubprojectId={
                              data.moped_project[0].ecapris_subproject_id
                            }
                            onCloseTab={onCloseTab}
                            listViewQuery={queryContext?.listViewQuery}
                            handleSnackbar={handleSnackbar}
                          />
                        </TabPanel>
                      );
                    })}
                  </Box>
                )}
              </Card>
            </ErrorBoundary>
          </Container>
          {dialogOpen && dialogState && (
            <Dialog
              open={dialogOpen}
              onClose={handleDialogClose}
              aria-labelledby="alert-dialog-title"
              aria-describedby="alert-dialog-description"
            >
              <DialogTitle variant="h4">{dialogState?.title}</DialogTitle>
              <DialogContent>
                <DialogContentText id="alert-dialog-description">
                  {dialogState?.body}
                </DialogContentText>
              </DialogContent>
              <DialogActions>{dialogState?.actions}</DialogActions>
            </Dialog>
          )}
          {isProjectDeleted && (
            <Dialog
              open={isProjectDeleted}
              onClose={handleDialogClose}
              aria-labelledby="alert-dialog-title"
              aria-describedby="alert-dialog-description"
            >
              <DialogContent>
                <Typography variant={"h3"} align={"center"} gutterBottom>
                  This project has been deleted.
                </Typography>
                <Typography align={"center"} style={{ paddingTop: "15px" }}>
                  If you need to restore a deleted project, please{" "}
                  <Link
                    href={
                      "https://atd.knack.com/dts#new-service-request/?view_249_vars=%7B%22field_398%22%3A%22Bug%20Report%20%E2%80%94%20Something%20is%20not%20working%22%2C%22field_1130%22%3A%5B%225d8938ed899f8d001156b66f%22%5D%7D"
                    }
                    target="new"
                  >
                    submit a Data &amp; Technology Services support request
                  </Link>
                  .
                </Typography>
              </DialogContent>
              <DialogActions>
                <Button>
                  <Link
                    component={RouterLink}
                    to={allProjectsLink}
                    sx={(theme) => ({
                      color: theme.palette.primary.main,
                    })}
                  >
                    Back to all projects
                  </Link>
                </Button>
              </DialogActions>
            </Dialog>
          )}
        </Page>
      )}
      <FeedbackSnackbar
        snackbarState={snackbarState}
        handleSnackbarClose={handleSnackbarClose}
      />
    </>
  );
};

export default ProjectView;
