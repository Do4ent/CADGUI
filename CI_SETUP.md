# GitHub Actions CI

The **BendCore UI build and browser tests** workflow runs the `ui` job on
GitHub-hosted Ubuntu for pull requests, pushes to `main`, and manual
dispatches. Every event within that scope starts the job. The workflow
selects which steps to run after checkout.

## Documentation checks

A nonempty diff qualifies when every changed path is a regular,
non-executable `.md` file in one of these locations:

- Anywhere under `docs/`, `agents/`, or `.agents/skills/`
- At the repository root as `README.md`, `AGENTS.md`, `TEST_REPORT.md`,
  `CI_SETUP.md`, or `THIRD_PARTY_NOTICES.md`

The workflow runs the classifier stored in the base commit. Changes to
the classifier itself take the full route. A missing script or unexpected
result also selects full CI.

The classifier uses Git's raw diff with rename detection disabled. A rename
is evaluated as a deletion and an addition so both paths must qualify.
For deletions it checks the removed path and its previous file mode. A mode
change always requires full CI.

The workflow checks out two commits of history. For a pull request, it
compares GitHub's synthetic merge commit with its first parent, the PR
base. For a push, it compares the event's previous commit with the checked
out commit when the previous commit is available and confirmed as an
ancestor. Empty diffs, missing or uncertain comparison data, manual
dispatches, and any change outside the allowlist select full CI. This
includes code, build, workflow, and test changes, even when they accompany
documentation edits.

For a docs-only diff, the job runs the scope regression script
(`node tests/ci-scope-check.cjs`) and `git diff --check` over the compared
revisions.

To apply the same push rule locally, check out `HEAD_SHA` and run the
following command with the actual base and head commit SHAs.

```sh
node scripts/ci-scope.cjs push BASE_SHA HEAD_SHA
```

The command prints `scope=docs` or `scope=full`.

## Full checks

The full job installs the locked npm dependencies with `npm ci`, runs
`npm test` and `npm run build`, installs the Python test dependencies
and Playwright Chromium, serves the production build, and runs the
browser E2E suite. Open **Actions → BendCore UI build and browser tests**
to review the run and download the `bendcore-ui-test-results` artifact
when test reports or preview logs are available.
