import React from "react";
import type {
  ApolloError,
  ApolloQueryResult,
  DocumentNode,
} from "@apollo/client";
import type { ProjectSummaryQuery } from "src/gql/graphql";
import type { HandleSnackbar } from "src/components/useFeedbackSnackbar";

import ProjectSummaryMap from "src/views/projects/projectView/ProjectSummary/ProjectSummaryMap";
import ProjectSummaryStatusUpdate from "src/views/projects/projectView/ProjectSummary/ProjectSummaryStatusUpdate";

import {
  Grid,
  CardContent,
  CircularProgress,
  Card,
  Typography,
} from "@mui/material";

import ProjectSummaryProjectWebsite from "src/views/projects/projectView/ProjectSummary/ProjectSummaryProjectWebsite";
import ProjectSummaryProjectDescription from "src/views/projects/projectView/ProjectSummary/ProjectSummaryProjectDescription";
import ProjectSummaryProjectECapris from "src/views/projects/projectView/ProjectSummary/ProjectSummaryProjectECapris";
import ProjectSummaryDataTrackerSignals from "src/views/projects/projectView/ProjectSummary/ProjectSummaryDataTrackerSignals";
import ProjectSummaryWorkOrders from "src/views/projects/projectView/ProjectSummary/ProjectSummaryWorkOrders";
import ProjectSummaryInterimID from "src/views/projects/projectView/ProjectSummary/ProjectSummaryInterimID";
import ProjectSummaryAutocomplete from "src/views/projects/projectView/ProjectSummary/ProjectSummaryAutocomplete";
import ProjectSummaryProjectPartners from "src/views/projects/projectView/ProjectSummary/ProjectSummaryProjectPartners";
import ProjectSummaryCouncilDistricts from "src/views/projects/projectView/ProjectSummary/ProjectSummaryCouncilDistricts";

import SubprojectsTable from "src/views/projects/projectView/ProjectSummary/SubprojectsTable";
import TagsSection from "src/views/projects/projectView/ProjectSummary/TagsSection";

import {
  PROJECT_UPDATE_SPONSOR,
  PROJECT_UPDATE_LEAD,
  PROJECT_UPDATE_PUBLIC_PROCESS,
} from "src/queries/project";

interface ProjectSummaryProps {
  /** True if the project summary query is loading */
  loading: boolean;
  /** Error from the project summary query, if any */
  error?: ApolloError;
  /** The id of the current project being viewed */
  projectId: number;
  /** The project summary query data */
  data: ProjectSummaryQuery;
  /** Function to refetch the project summary data */
  refetch: () => Promise<ApolloQueryResult<ProjectSummaryQuery>>;
  /** The most recent project list view query, refetched after updates */
  listViewQuery: DocumentNode | null | undefined;
  /** Function to show the feedback snackbar */
  handleSnackbar: HandleSnackbar;
}

/**
 * Project Summary Component
 */
const ProjectSummary = ({
  loading,
  error,
  projectId,
  data,
  refetch,
  listViewQuery,
  handleSnackbar,
}: ProjectSummaryProps) => {
  /* Not all child components have components and geography data */
  const childProjectGeography = data?.childProjects
    .filter((project) => project.project_geography.length > 0)
    .map((project) => project.project_geography[0]);

  if (loading) return <CircularProgress />;
  if (error) return `Error! ${error.message}`;

  return (
    <>
      <Grid container spacing={2}>
        <Grid
          size={{
            xs: 12,
            md: 6,
          }}
        >
          <Card sx={{ height: "fit-content" }}>
            <CardContent>
              <Typography variant="h2" color="primary" sx={{ mb: 3 }}>
                Overview
              </Typography>
              <Grid container spacing={0}>
                {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                <ProjectSummaryProjectDescription
                  projectId={projectId}
                  data={data}
                  refetch={refetch}
                  handleSnackbar={handleSnackbar}
                  listViewQuery={listViewQuery}
                />
                {/* Status Update Component */}
                {/* @ts-expect-error - Typing this component is captured in issue #31036 */}
                <ProjectSummaryStatusUpdate
                  projectId={projectId}
                  data={data}
                  refetch={refetch}
                  handleSnackbar={handleSnackbar}
                />
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryAutocomplete
                    field="Lead"
                    idColumn={"entity_id"}
                    nameColumn={"entity_name"}
                    initialValue={data?.moped_project[0]?.moped_project_lead}
                    optionList={data?.moped_entity ?? []}
                    updateMutation={PROJECT_UPDATE_LEAD}
                    tooltipText="Division, department, or organization responsible for successful project implementation"
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryAutocomplete
                    field="Sponsor"
                    idColumn={"entity_id"}
                    nameColumn={"entity_name"}
                    initialValue={data?.moped_project[0]?.moped_entity}
                    optionList={data?.moped_entity ?? []}
                    updateMutation={PROJECT_UPDATE_SPONSOR}
                    tooltipText="Division, department, or organization who is the main contributor of funds for the project"
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryProjectPartners
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                    tooltipText="Other internal or external workgroups participating in the project"
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryAutocomplete
                    field="Public process"
                    idColumn={"id"}
                    nameColumn={"name"}
                    initialValue={
                      data?.moped_project[0]?.moped_public_process_statuses
                    }
                    optionList={data?.moped_public_process_statuses ?? []}
                    updateMutation={PROJECT_UPDATE_PUBLIC_PROCESS}
                    tooltipText="Current public phase of a project"
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryProjectWebsite
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31037 */}
                  <ProjectSummaryInterimID
                    projectId={projectId}
                    loading={loading}
                    data={data}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  <ProjectSummaryProjectECapris
                    projectId={projectId}
                    eCaprisSubprojectId={
                      data?.moped_project[0]?.ecapris_subproject_id
                    }
                    loading={loading}
                    options={data?.ecapris_subproject_funding ?? []}
                    refetch={refetch}
                    handleSnackbar={handleSnackbar}
                  />
                </Grid>
                <Grid size={12}>
                  <ProjectSummaryDataTrackerSignals
                    project={data?.moped_project?.[0]}
                  />
                </Grid>
                <Grid size={12}>
                  {/* @ts-expect-error - Typing this component is captured in issue #31036 */}
                  <ProjectSummaryWorkOrders
                    project={data?.moped_project?.[0]}
                  />
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
        <Grid
          size={{
            xs: 12,
            md: 6,
          }}
        >
          <Grid container spacing={2}>
            <Grid size={12}>
              <Card sx={{ height: "fit-content" }}>
                <CardContent>
                  <Typography variant="h2" color="primary" sx={{ mb: 3 }}>
                    Map
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid size={12}>
                      <ProjectSummaryMap data={data} />
                    </Grid>
                    <Grid size={12}>
                      {/* @ts-expect-error - Typing this component is captured in issue #31036 */}
                      <ProjectSummaryCouncilDistricts
                        projectGeography={data.project_geography}
                        childProjectGeography={childProjectGeography}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grid>

            {/* Tags Section */}
            <Grid size={12}>
              <TagsSection
                projectId={projectId}
                handleSnackbar={handleSnackbar}
              />
            </Grid>

            {/* Subprojects Section */}
            <Grid size={12}>
              <Card sx={{ height: "fit-content", p: 0 }}>
                {/* The `&:last-child` is used to remove the padding from the bottom of the Table making it flush with the card layout */}
                <CardContent sx={{ "&:last-child": { p: 0 } }}>
                  <SubprojectsTable
                    // @ts-expect-error - Typing this component is captured in issue #31021
                    projectId={projectId}
                    refetchSummaryData={refetch}
                    handleSnackbar={handleSnackbar}
                    isSubproject={!!data.moped_project[0]?.parent_project_id}
                  />
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Grid>
      </Grid>
    </>
  );
};
export default ProjectSummary;
