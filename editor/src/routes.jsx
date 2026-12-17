import React from "react";
import { Navigate } from "react-router";
import Can from "src/auth/Can";
import AuthenticatedLayout from "src/layouts/AuthenticatedLayout/AuthenticatedLayout";
import UnauthenticatedLayout from "src/layouts/UnauthenticatedLayout/UnauthenticatedLayout";
import StaffListView from "src/views/staff/StaffListView";
import NewStaffView from "src/views/staff/NewStaffView";
import EditStaffView from "src/views/staff/EditStaffView";
import LoginView from "src/views/auth/LoginView";
import Logout from "src/views/auth/Logout";
import NotFoundView from "src/views/errors/NotFoundView";
import NewProjectView from "src/views/projects/newProjectView/NewProjectView";
import ProjectView from "src/views/projects/projectView/ProjectView";
import ProjectsListView from "./views/projects/projectsListView/ProjectsListView";
import DeviasStyleView from "./views/dev/DeviasStyleView/DeviasStyleView";
import LookupsView from "./views/dev/LookupsView";
import PhaseColorsView from "./views/dev/PhaseColorsView/PhaseColorsView";
import DashboardView from "./views/dashboard/DashboardView";

export const routes = [
  { path: "/", element: <Navigate to="/moped" /> },
  {
    path: "/moped/session",
    element: <UnauthenticatedLayout />,
    children: [
      { path: "signin", element: <LoginView /> },
      { path: "*", element: <Navigate to="/signin" /> },
    ],
  },
  {
    path: "/moped",
    action: "moped:visit",
    element: <AuthenticatedLayout />,
    children: [
      {
        path: "/moped",
        action: "moped:visit",
        element: <Navigate to="/moped/projects" />,
      },
      {
        path: "dashboard",
        action: "dashboard:visit",
        element: <DashboardView />,
      },
      { path: "staff", action: "staff:visit", element: <StaffListView /> },
      {
        path: "staff/new",
        action: "newStaff:visit",
        element: <NewStaffView />,
      },
      {
        path: "staff/edit/:userId",
        action: "editStaff:visit",
        element: <EditStaffView />,
      },
      {
        path: "projects",
        action: "projects:visit",
        element: <ProjectsListView />,
      },
      {
        path: "projects/new",
        action: "newProjects:visit",
        element: <NewProjectView />,
      },
      {
        path: "projects/:projectId",
        action: "project:visit",
        element: <ProjectView />,
      },
      { path: "logout", action: "logout:visit", element: <Logout /> },
      { path: "404", action: "404:visit", element: <NotFoundView /> },
      {
        path: "dev/styles",
        action: "style:visit",
        element: <DeviasStyleView />,
      },
      {
        path: "dev/phase-colors",
        action: "style:visit",
        element: <PhaseColorsView />,
      },
      {
        path: "data-dictionary",
        action: "dictionary:visit",
        element: <LookupsView />,
      },
      {
        path: "dev/lookups",
        action: "dictionary:visit",
        element: <Navigate to="/moped/data-dictionary" />,
      },
      {
        path: "views/signal-projects",
        action: "projects:visit",
        element: <Navigate to="/moped/projects" />,
      },
      { path: "*", action: "all:visit", element: <Navigate to="/moped/404" /> },
    ],
  },
];

const unprotectedRoutePaths = ["/", "/moped/session"];

/**
 * Map through defined routes and child routes to wrap protected route elements with the Can component
 * Route actions are passed to the Can component to check access and render the route's element or redirect to root
 * @param {Array} routes - Routes composed to pass as arg to React Router useRoutes hook
 * @return {Array} Routes array with protected route's element wrapped with Can component
 */
const restrictRoutes = (routes) =>
  routes.map((route) => {
    if (unprotectedRoutePaths.includes(route.path)) {
      return route;
    } else if (route.children) {
      const restrictedChildren = restrictRoutes(route.children);
      route.children = restrictedChildren;
      return route;
    } else {
      const wrappedRouteElement = (
        <Can
          perform={route.action}
          yes={route.element}
          no={<Navigate to="/" />}
        />
      );
      const protectedRoute = { ...route, element: wrappedRouteElement };

      return protectedRoute;
    }
  });

export const restrictedRoutes = restrictRoutes(routes);
