import { fetchMopedUser, MopedUserRejectedError } from "src/auth/mopedUser";
import type { MopedAuthSession } from "src/auth/claims";

/** A session carrying the Hasura claims our pre-token Lambda adds */
const session = {
  tokens: {
    idToken: {
      toString: () => "test-id-token",
      payload: {
        "https://hasura.io/jwt/claims": JSON.stringify({
          "x-hasura-allowed-roles": ["moped-editor"],
          "x-hasura-user-db-id": "478",
        }),
      },
    },
  },
} as unknown as MopedAuthSession;

const respondWith = (body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ json: () => Promise.resolve(body) })
  );

describe("fetchMopedUser", () => {
  beforeEach(() => {
    /* fetchMopedUser logs every failure. Keep test output readable. */
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the moped_users row", async () => {
    respondWith({ data: { moped_users: [{ user_id: 478 }] } });
    await expect(fetchMopedUser(session)).resolves.toEqual({ user_id: 478 });
  });

  it("sends the ID token, role and database ID", async () => {
    respondWith({ data: { moped_users: [{ user_id: 478 }] } });
    await fetchMopedUser(session);

    const [, request] = vi.mocked(fetch).mock.calls[0];
    expect(request?.headers).toMatchObject({
      Authorization: "Bearer test-id-token",
      "X-Hasura-Role": "moped-editor",
    });
    expect(JSON.parse(String(request?.body)).variables).toEqual({
      userId: "478",
    });
  });

  /* The session can't be used, so AuthProvider signs out */
  describe("Hasura rejects the user", () => {
    it("when Hasura returns errors", async () => {
      respondWith({ errors: [{ message: "Could not verify JWT" }] });
      await expect(fetchMopedUser(session)).rejects.toBeInstanceOf(
        MopedUserRejectedError
      );
    });

    it("when no moped_users row matches", async () => {
      respondWith({ data: { moped_users: [] } });
      await expect(fetchMopedUser(session)).rejects.toBeInstanceOf(
        MopedUserRejectedError
      );
    });
  });

  /* The request didn't complete, so AuthProvider keeps the tokens */
  describe("the request doesn't complete", () => {
    it("on a network failure", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
      );
      const error = await fetchMopedUser(session).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TypeError);
      expect(error).not.toBeInstanceOf(MopedUserRejectedError);
    });

    it("when the page navigates away mid-request", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockRejectedValue(
            new DOMException("The user aborted a request.", "AbortError")
          )
      );
      const error = await fetchMopedUser(session).catch((e: unknown) => e);
      expect(error).not.toBeInstanceOf(MopedUserRejectedError);
    });

    it("when the response isn't JSON, such as a proxy error page", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          json: () => Promise.reject(new SyntaxError("Unexpected token <")),
        })
      );
      const error = await fetchMopedUser(session).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SyntaxError);
      expect(error).not.toBeInstanceOf(MopedUserRejectedError);
    });
  });
});
