import { test as base, type ConsoleMessage, type Page } from "@playwright/test";

/**
 * A `test` that records what the app's login session did during each test, and
 * attaches it to the report when the test fails. Use it in place of
 * Playwright's `test` in specs that reload the page, where a lost session shows
 * up as an unexplained jump to the sign-in page.
 *
 * CI doesn't save traces because they hold login tokens (see e2e/README.md), so
 * this keeps only redacted text: page loads, auth-related console messages,
 * Cognito calls, failed requests and which Cognito storage keys are left.
 */

/** Strip anything that could be a credential or a test user's email */
const redact = (text: string) =>
  text
    /* JWTs, and the five-part encrypted refresh token Cognito issues */
    .replace(/eyJ[\w-]+(?:\.[\w-]*){1,4}/g, "[token]")
    .replace(/Bearer\s+\S+/gi, "Bearer [token]")
    /* Any other long opaque string */
    .replace(/[A-Za-z0-9_-]{80,}/g, "[redacted]")
    /* Test user emails are GitHub secrets, and report artifacts are public */
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]");

/** Origin and path only, since query strings can carry OAuth codes */
const withoutQuery = (url: string) => {
  try {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname}`;
  } catch {
    return "[unparseable url]";
  }
};

const AUTH_MESSAGE =
  /hub::auth|cognito|session|sign ?in|sign ?out|token|moped user|user data|role/i;

/** Read console arguments as text. Error objects otherwise print as handles. */
const consoleText = async (message: ConsoleMessage) => {
  try {
    const parts = await Promise.all(
      message.args().map((arg) =>
        arg.evaluate((value) => {
          if (value instanceof Error) return `${value.name}: ${value.message}`;
          if (typeof value === "object" && value !== null) {
            try {
              return JSON.stringify(value);
            } catch {
              return String(value);
            }
          }
          return String(value);
        })
      )
    );
    return parts.join(" ");
  } catch {
    /* The page navigated away before the arguments could be read */
    return message.text();
  }
};

/** Which Cognito values are still in storage, by key suffix (idToken, refreshToken...) */
const cognitoStorageKeys = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith("CognitoIdentityServiceProvider."))
      .map((key) => key.split(".").pop())
      .sort()
  );

const recordAuthEvents = (page: Page) => {
  const start = Date.now();
  const entries: { at: number; text: Promise<string> | string }[] = [];
  const add = (text: Promise<string> | string) =>
    entries.push({ at: Date.now() - start, text });

  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) add(`page: ${withoutQuery(frame.url())}`);
  });

  page.on("console", (message) => {
    const type = message.type();
    const isProblem = type === "error" || type === "warning";
    if (!isProblem && !AUTH_MESSAGE.test(message.text())) return;
    add(consoleText(message).then((text) => `console.${type}: ${text}`));
  });

  page.on("pageerror", (error) => add(`page error: ${error.message}`));

  page.on("request", (request) => {
    /* Cognito calls are rare after login: a refresh, a revoke or a sign-out */
    const target = request.headers()["x-amz-target"];
    if (target) add(`cognito: ${target.split(".").pop()}`);
  });

  page.on("requestfailed", (request) => {
    add(
      `request failed: ${request.method()} ${withoutQuery(request.url())} ` +
        `(${request.failure()?.errorText ?? "unknown"})`
    );
  });

  page.on("response", (response) => {
    if (response.status() >= 400) {
      add(
        `response ${response.status()}: ${response.request().method()} ` +
          withoutQuery(response.url())
      );
    }
  });

  return async () => {
    const lines = await Promise.all(
      entries.map(async ({ at, text }) => {
        const seconds = (at / 1000).toFixed(2).padStart(6);
        return `${seconds}s  ${await text}`;
      })
    );
    try {
      const keys = await cognitoStorageKeys(page);
      lines.push(`at failure, Cognito storage keys: ${keys.join(", ") || "none"}`);
    } catch {
      lines.push("at failure, Cognito storage keys: couldn't read the page");
    }
    return redact(lines.join("\n"));
  };
};

export const test = base.extend<{ authDiagnostics: void }>({
  authDiagnostics: [
    async ({ page }, use, testInfo) => {
      const report = recordAuthEvents(page);
      await use();

      if (testInfo.status === testInfo.expectedStatus) return;

      const body = await report();
      await testInfo.attach("auth diagnostics", {
        body,
        contentType: "text/plain",
      });
      /* Also print it, so it's in the Actions log without downloading the report */
      console.log(`\nAuth diagnostics for "${testInfo.title}":\n${body}\n`);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
