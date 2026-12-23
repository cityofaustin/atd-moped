import {
  Alert,
  Button,
  IconButton,
  Snackbar,
  type SnackbarProps,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { NavLink as RouterLink } from "react-router";
import type {
  HandleSnackbarClose,
  SnackbarState,
} from "src/components/useFeedbackSnackbar";

/** A feedback summary snackbar to show on success or error events */
interface FeedbackSnackbarProps {
  /** snackbar state object: { open, message, severity } */
  snackbarState: SnackbarState;
  /** Callback function on snackbar close */
  handleSnackbarClose: HandleSnackbarClose;
  /** Duration in milliseconds (default: 5000) */
  autoHideDuration?: SnackbarProps["autoHideDuration"];
}

const FeedbackSnackbar = ({
  snackbarState,
  handleSnackbarClose,
  autoHideDuration = 5000,
}: FeedbackSnackbarProps) => {
  return (
    <Snackbar
      anchorOrigin={{ vertical: "top", horizontal: "right" }}
      open={snackbarState.open}
      onClose={handleSnackbarClose}
      key={"datatable-snackbar"}
      autoHideDuration={autoHideDuration}
    >
      <Alert
        onClose={handleSnackbarClose}
        severity={snackbarState.severity || undefined}
        sx={{
          alignItems: "center",
          "& .MuiAlert-message": {
            flexGrow: 1,
            textAlign: "left",
          },
          "& .MuiAlert-action": {
            alignItems: "center",
            paddingTop: 0,
            marginLeft: 3,
          },
        }}
        action={
          snackbarState.action ? (
            <>
              <Button
                component={RouterLink}
                to={snackbarState.action.url}
                color="inherit"
                sx={{ mr: 1 }}
              >
                {snackbarState.action.message}
              </Button>
              <IconButton
                aria-label="close"
                color="inherit"
                onClick={handleSnackbarClose}
                size="small"
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </>
          ) : undefined
        }
      >
        {snackbarState.message}
      </Alert>
    </Snackbar>
  );
};

export default FeedbackSnackbar;
