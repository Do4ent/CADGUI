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
