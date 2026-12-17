import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Hub } from "aws-amplify/utils";
import { signIn, signInWithRedirect, signOut } from "aws-amplify/auth";
import { AuthContext, type AuthState } from "src/auth/auth";
import { getHighestRole } from "src/auth/claims";
import { getCognitoSession } from "src/auth/session";
import { fetchMopedUser, MopedUserRejectedError } from "src/auth/mopedUser";

/**
 * Auth provider for the app. The Amplify Hub listener is the source of truth for
 * the user auth state.
 *
 * State is one of:
 *   { status: "initializing" }
 *   { status: "unauthenticated" }
 *   { status: "authenticated", role, mopedUser }
 *
 * Tokens are fetched at the point of use (see src/auth/session.ts) and not held
 * in state.
 */
const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<AuthState>({ status: "initializing" });

  /**
   * Resolve the current session into auth state
   */
  const resolveSession = useCallback(async () => {
    const session = await getCognitoSession();

    if (!session) {
      setState({ status: "unauthenticated" });
      return;
    }

    const role = getHighestRole(session);

    // A session we can't retrieve a Hasura role from is unusable, so sign out
    // rather than leaving the user on a page where every query will fail.
    if (!role) {
      console.error("No Hasura role found in Cognito session");
      await signOut();
      return;
    }

    try {
      const mopedUser = await fetchMopedUser(session);

      setState({ status: "authenticated", role, mopedUser });
    } catch (error) {
      if (error instanceof MopedUserRejectedError) {
        console.error("Moped user record rejected: ", error);
        await signOut();
        return;
      }

      // The request didn't complete: a network failure, or the user left the
      // page before sign-in finished. Keep the tokens so the next page load can
      // sign back in. Signing out here deleted them and logged the user out.
      console.error("Error fetching Moped user record: ", error);
      setState({ status: "unauthenticated" });
    }
  }, []);

  /**
   * Check for an existing session on mount and subscribe to auth events.
   * Hub is the only other writer of auth state and is the source of truth
   * for auth changes.
   */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resolveSession is async; the first setState happens after awaiting Amplify
    resolveSession();

    const hubListenerCancel = Hub.listen("auth", ({ payload }) => {
      switch (payload.event) {
        case "signedIn":
          resolveSession();
          break;
        case "signedOut":
          setState({ status: "unauthenticated" });
          break;
        default:
          break;
      }
    });

    return () => hubListenerCancel();
  }, [resolveSession]);

  /**
   * Sign in with username and password. State is set by the Hub listener.
   */
  const loginWithPassword = useCallback(
    async (usernameOrEmail: string, password: string) => {
      try {
        return await signIn({ username: usernameOrEmail, password });
      } catch (err) {
        if (err?.name === "UserAlreadyAuthenticatedException") {
          // Stale tokens from a failed refresh. Clear them and retry.
          await signOut();
          return signIn({ username: usernameOrEmail, password });
        }
        throw err;
      }
    },
    []
  );

  /**
   * Sign in with Azure AD. Redirects away from the app. State is set when
   * the browser returns and the useEffect resolves the session.
   */
  const loginSSO = useCallback(async () => {
    try {
      return await signInWithRedirect({ provider: { custom: "AzureAD" } });
    } catch (err) {
      if (err?.name === "UserAlreadyAuthenticatedException") {
        // Stale tokens from a failed refresh. Clear them and retry.
        await signOut();
        return signInWithRedirect({ provider: { custom: "AzureAD" } });
      }
      throw err;
    }
  }, []);

  /**
   * Sign out. The Hub "signedOut" handler clears state,
   * so explicit logouts and SDK-initiated ones take the same path.
   */
  const logout = useCallback(() => signOut(), []);

  const values = useMemo(
    () => ({ ...state, loginWithPassword, loginSSO, logout }),
    [state, loginWithPassword, loginSSO, logout]
  );

  return <AuthContext.Provider value={values}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
