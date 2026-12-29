import React from "react";
import { useQuery } from "@apollo/client";
import { useParams, useNavigate } from "react-router";
import StaffForm from "./StaffForm";
import StaffUpdateUserStatusButtons from "./components/StaffUpdateUserStatusButtons";
import { useUserApi, isUserNonLoginUser } from "./helpers";
import { nonLoginUserRole } from "src/auth/claims";
import { GET_USER } from "src/queries/staff";
import * as yup from "yup";

import {
  Box,
  Container,
  Card,
  CardHeader,
  CardContent,
  CircularProgress,
  Divider,
} from "@mui/material";
import Page from "src/components/Page";
import NotFoundView from "../errors/NotFoundView";
import { StaffFormSaveButton } from "./components/StaffFormButtons";
import NonLoginUserActivationButtons from "./components/NonLoginUserActivationButtons";

const validationSchema = yup.object().shape({
  first_name: yup.string().required(),
  last_name: yup.string().required(),
  title: yup.string().required(),
  workgroup_id: yup.number().integer().required(),
  email: yup.string().required().email().lowercase(),
  password: yup.string(),
  roles: yup.string().required(),
});

const EditStaffView = () => {
  const { userId } = useParams();
  const navigate = useNavigate();

  const { loading, requestApi, error, setError, setLoading } = useUserApi();

  // Get the user data so we can populate the form with existing user details
  const {
    data,
    loading: isUserQueryLoading,
    error: userQueryError,
  } = useQuery(GET_USER, {
    variables: { userId },
    fetchPolicy: "cache-and-network",
  });

  if (userQueryError) {
    console.log(error);
  }
  const userData = data?.moped_users[0] || null;
  const userCognitoId = data?.moped_users[0]?.cognito_user_id;
  const isUserActive = !data?.moped_users[0]?.is_deleted;
  const isNonLoginUser = isUserNonLoginUser(data?.moped_users[0]?.roles);

  /**
   * Submit edit user request
   * @param {Object} data - The data returned from user form to submit to the Moped API
   */
  const onFormSubmit = (data) => {
    const {
      first_name,
      last_name,
      title,
      email,
      password,
      roles,
      workgroup_id,
      is_user_group_member,
      note,
    } = data;

    const payload = {
      first_name,
      last_name,
      title,
      email,
      password,
      roles,
      workgroup_id,
      is_user_group_member,
      note,
    };

    // Navigate to user table on successful add/edit
    const callback = () => navigate("/moped/staff");

    requestApi({
      method: "put",
      path: "/users/" + userCognitoId,
      payload,
      callback,
    });
  };

  const existingNonLoginUserRoleOptions = [
    { value: nonLoginUserRole, name: "Non-login User" },
  ];
  const existingLoginUserRoleOptions = [
    { value: "moped-editor", name: "Editor" },
    { value: "moped-admin", name: "Admin" },
  ];

  return (
    <>
      {data && !data?.moped_users?.length && <NotFoundView />}
      {data && !!data?.moped_users?.length && (
        <Page title="Staff">
          <Container maxWidth={false}>
            <Box
              sx={{
                mt: 3,
              }}
            >
              <Card>
                <CardHeader title="Edit User" />
                <Divider />
                <CardContent>
                  {isUserQueryLoading ? (
                    <CircularProgress />
                  ) : (
                    <StaffForm
                      initialFormValues={userData}
                      onFormSubmit={onFormSubmit}
                      userApiErrors={error}
                      setUserApiError={setError}
                      isUserApiLoading={loading}
                      setIsUserApiLoading={setLoading}
                      showUpdateUserStatusButtons={true}
                      showFormResetButton={false}
                      validationSchema={validationSchema}
                      userCognitoId={userCognitoId}
                      isUserActive={isUserActive}
                      isPasswordFieldDisabled={false}
                      roleOptions={
                        isNonLoginUser
                          ? existingNonLoginUserRoleOptions
                          : existingLoginUserRoleOptions
                      }
                      FormButtons={({
                        isSubmitting,
                        email,
                        password,
                        roles,
                        formValues,
                        handleCloseModal,
                        setModalState,
                      }) => (
                        <>
                          {!isNonLoginUser && (
                            <StaffFormSaveButton disabled={isSubmitting} />
                          )}
                          {!isNonLoginUser && (
                            <StaffUpdateUserStatusButtons
                              isUserActive={isUserActive}
                              handleCloseModal={handleCloseModal}
                              email={email}
                              password={password}
                              roles={roles}
                              userCognitoId={userCognitoId}
                              setModalState={setModalState}
                            />
                          )}
                          {isNonLoginUser && (
                            <NonLoginUserActivationButtons
                              isUserActive={isUserActive}
                              setModalState={setModalState}
                              handleCloseModal={handleCloseModal}
                              userId={userId}
                              formValues={formValues}
                            />
                          )}
                        </>
                      )}
                    />
                  )}
                </CardContent>
              </Card>
            </Box>
          </Container>
        </Page>
      )}
    </>
  );
};
export default EditStaffView;
