import React, { useMemo } from "react";
import { useMutation } from "@apollo/client";
import Link from "@mui/material/Link";
import FormDialog from "src/components/FormDialog";
import SaveUserViewForm from "./SaveUserViewForm";
import { NavLink as RouterLink, useLocation } from "react-router";
import { ADD_USER_SAVED_VIEW } from "src/queries/userSavedViews";

const SaveUserViewModal = ({
  showDialog,
  setIsSaveViewModalOpen,
  filters,
  filtersLabels,
  setIsViewSaved,
  handleSnackbar,
  searchTerm,
}) => {
  const [saveView, { loading }] = useMutation(ADD_USER_SAVED_VIEW, {
    context: { skipGlobalErrorHandler: true },
  });

  const { pathname, search } = useLocation();

  const defaultDescription = useMemo(() => {
    const filtersDescription = filtersLabels
      .map(
        (filter) =>
          `${filter.filterLabel} ${filter.operatorLabel} ${filter.filterValue}`
      )
      .join(", ");

    if (filtersDescription && searchTerm) {
      return `${searchTerm} with ${filtersDescription}`;
    }
    if (filtersDescription && !searchTerm) {
      return filtersDescription;
    }
    if (!filtersDescription && searchTerm) {
      return searchTerm;
    } else {
      return "";
    }
  }, [filtersLabels, searchTerm]);

  const onClose = () => {
    setIsSaveViewModalOpen(false);
  };

  // run save view mutation
  const onSaveViewClick = (formData) => {
    saveView({
      variables: {
        object: {
          description: formData.description,
          url: `${pathname}${search}`,
          query_filters: filters,
        },
      },
    })
      .then(() => {
        // close modal upon successful save
        onClose();
        setIsViewSaved(true);
        handleSnackbar(
          true,
          "View saved to dashboard",
          "success",
          undefined,
          <Link
            component={RouterLink}
            to="/moped/dashboard?tab=saved_views"
            color="inherit"
            underline="always"
            variant="body2"
          >
            Go to saved views
          </Link>
        );
      })
      .catch((error) => {
        handleSnackbar(true, "Error saving view to Dashboard", "error", error);
      });
  };

  return (
    <FormDialog title="Save view" open={showDialog} handleClose={onClose}>
      <SaveUserViewForm
        onSave={onSaveViewClick}
        description={defaultDescription}
        loading={loading}
      />
    </FormDialog>
  );
};

export default SaveUserViewModal;
