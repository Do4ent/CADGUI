# Playwright browser acceptance tests

Prerequisites: Python 3.10+, pytest, playwright, Chromium; Node.js and installed npm dependencies.

Terminal 1: `npm install && npm run dev -- --port 5173`

Terminal 2: `python -m pytest e2e/test_ui.py -v`

Override URL with `BENDCORE_URL` and browser executable with `CHROMIUM_PATH`.

### Shared dialog theme snapshots

Run `python -m pytest e2e/test_workflows.py -k both_themes -v` against the built application. The block-creation dialog is captured in light and dark themes, both with valid values and with a visible width validation error. Captures appear in `test-results/dialog-snapshots/` and are included in the existing `bendcore-ui-test-results` CI artifact.

The test verifies the selected theme, a 4.5:1 minimum contrast ratio for normal and inline error text, square corners, parameter icons and units, Tab containment, inline validation, and Escape focus restoration. Review the PNGs for visual acceptance. There is no pixel-baseline comparison.

### Full Chromium acceptance

Install the Python dependencies with `python -m pip install -r e2e/requirements.txt`
and Chromium with `python -m playwright install chromium`. From the repository
root, start the production preview with `npm run build && npm run preview -- --port 4173 --strictPort`.
In another terminal, run `BENDCORE_URL=http://127.0.0.1:4173 python -m pytest e2e/ -v`.
Use the GitHub Actions run for the specific commit to check its result.

### Pytest upgrade check

The synchronous browser tests do not require AnyIO. In a shared environment,
pytest can load its plugin automatically. AnyIO 4.14.2 imports the deprecated
`CallSpec2` on pytest 9.2.0. [AnyIO 4.15.0](https://github.com/agronholm/anyio/blob/4.15.0/src/anyio/pytest_plugin.py#L31-L40)
supports [the renamed type](https://github.com/pytest-dev/pytest/pull/14742).
Use the [dedicated environment](../README.md) for normal browser tests.

From the repository root, run `python scripts/check_pytest_compat.py` with
network access to PyPI. The script creates a temporary virtual environment,
ignores pip configuration and inherited pip and pytest options, and records
the browser test IDs with the project requirements alone. It checks dependency
consistency, runs async fixtures, parametrization and late marker handling
with AnyIO 4.15.0 and the latest compatible 4.x, and compares each collection
against the baseline. Warnings fail the check. No browser is required.

Before lifting the pytest cap, run
`python scripts/check_pytest_compat.py --pytest10`. This switches the temporary
environment to a released pytest 10 after recording the baseline. An unavailable
release fails the check. Once it passes, run the full Chromium acceptance suite
above with pytest 10 installed in a fresh project environment before merging
any change to the cap.
