# Moped Test Automation Recommendation

_Spike for [atd-data-tech#30650](https://github.com/cityofaustin/atd-data-tech/issues/30650)_

**Goal:** a safety net for UI changes, so releases don't depend on one person clicking through 179 QA rows. The norm we're working toward: **every bug fix ships with a regression test.**

## The five layers

| Layer         | What it catches                                                                                          | Tool                      | Runs in        |
| ------------- | -------------------------------------------------------------------------------------------------------- | ------------------------- | -------------- |
| **Unit**      | Pure rules: validation, formatting, query building, dedupe                                               | Vitest                    | Netlify        |
| **Component** | One component's UI with fake data: tooltips, disabled states, form errors, modal contents                | Vitest browser mode + MSW | Netlify        |
| **DB**        | Values Postgres calculates (views, triggers) and Hasura role permissions                                 | Playwright (API requests) | GitHub Actions |
| **E2E**       | Real flows: save and read back, cross-tab, URL/history, async activity log, grid keyboard, multiple tabs | Playwright (browser)      | GitHub Actions |
| **Manual**    | Map canvas, external services, Cognito user lifecycle, S3 uploads                                        | QA sheet                  | Release day    |

---

## How to pick a layer

Ask these questions in order, and stop at the first "yes."

1. **Does it need something we can't run in CI?** That includes drawing, clicking or reading the WebGL map canvas; an external service (Mapbox geocoder, Data Tracker, SharePoint, DTS portal); Cognito user lifecycle or sign-out; or S3 uploads. → **Manual**
2. **Is the rule a pure function of its inputs?** Examples: validation, formatting, query/filter building, URL parsing, dedupe, color mapping. If the logic is tangled into a component, extract it first. → **Unit**
3. **Is the answer calculated in Postgres?** Examples: a view column (`project_list_view`, `current_phase_view`, combined funding/notes views), a trigger (`updated_at`/`updated_by`, council district, confirmed dates), or a role permission. → **DB**
4. **Can you see it by rendering one component with fake data, without saving?** Examples: tooltips, disabled-with-explanation, required-field errors, modal contents, branches on the user's role. It must not depend on DataGridPro editing or Mapbox. → **Component**
5. **Otherwise** it's **E2E**.

---

## Tools

- **Vitest** for unit tests. We already have it.
- **Vitest browser mode + MSW** for component tests. Storybook can sit on top later.
- **Playwright** for DB and E2E tests, run against the local Docker stack in GitHub Actions.

---

## How the tests run

### Environment

DB and E2E tests run against the **local Docker stack** (`database/hasura-cluster start`: Postgres + Hasura + seed + migrations), not staging. It's reproducible for each PR and safe to change.

### Login

Hasura validates Cognito JWTs, so tests need real tokens. The login page supports email/password alongside SSO. We'll use two dedicated non-SSO users (editor + admin) in the staging pool, created from the staging Staff page, with matching `moped_users` rows that Playwright's global setup adds to the local database, because tokens carry the staging `user_id`. Global setup then logs each user in once and saves the session for every test.

### Test data

- Each test creates its own project through GraphQL, with a unique name. The UI is used only for the behavior being tested.

### Activity log

The activity log is asynchronous. Hasura event triggers write it after the action, so tests poll for entries (`expect.poll`) rather than checking right away.

### Selectors

Use `getByRole` / `getByLabel` first, which also nudges accessibility. Add a `data-testid` only where MUI makes roles ambiguous, such as grid cells and map containers.

### CI

| Where                           | What                                                                                               | When                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Netlify                         | lint, typecheck, `vitest run` (unit + component)                                                   | Every PR and deploy preview               |
| GitHub Actions `editor-e2e.yml` | Docker stack → migrate/metadata/seed → `vite build && vite preview` → `playwright test` (DB + E2E) | PRs touching `editor/**` or `database/**` |
| Artifacts                       | Playwright HTML report + traces                                                                    | Every run                                 |

Netlify and GitHub Actions have different jobs:

- **Netlify** builds and deploys the app, so it runs the checks that only need the code: lint, typecheck, and unit and component tests.
- **GitHub Actions** runs the checks that need a running Postgres and Hasura stack, which Netlify can't provide: the DB and E2E tests.

---

## Team norms

### Do

- Ship every bug fix with a test at the cheapest layer that would have caught it.
- Export a pure helper rather than testing logic through the UI.
- Keep tests next to the code, in `src/**/test/*.test.ts`, which is the existing convention. E2E tests go in `editor/e2e/`.

### Don't

- Block small UI fixes on writing a full E2E test. It's ok to come back to test coverage later.
- Chase a coverage % as the goal.
