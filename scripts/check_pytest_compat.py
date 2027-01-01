"""Opt-in compatibility probe. Installs only in a disposable virtual environment."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import venv

ROOT = Path(__file__).resolve().parents[1]
# Record collection through pytest's public hook, independent of terminal formatting.
COLLECT = """
import contextlib, io, json, pathlib, pytest, sys

class Inventory:
    def pytest_collection_finish(self, session):
        pathlib.Path(sys.argv[1]).write_text(
            json.dumps(sorted(item.nodeid for item in session.items)), encoding="utf-8"
        )

with contextlib.redirect_stdout(io.StringIO()) as log:
    result = pytest.main(["--collect-only", "-qq", "-p", "no:cacheprovider", "e2e/"],
                         plugins=[Inventory()])
if result:
    print(log.getvalue())
sys.exit(result)
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pytest10", action="store_true",
                        help="Also require a published pytest 10 release and test it in isolation.")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="cadgui-pytest-") as directory:
        root = Path(directory)
        venv.create(root, with_pip=True)
        python = root / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        env = {k: v for k, v in os.environ.items() if not k.startswith(("PYTEST_", "PIP_"))}
        env["PIP_CONFIG_FILE"] = os.devnull

        def run(*command):
            subprocess.run([python, "-I", "-B", *command], cwd=ROOT, env=env, check=True)

        def install(*packages):
            run("-m", "pip", "install", "--disable-pip-version-check", "-q", *packages)
            run("-m", "pip", "check")

        def inventory():
            output = root / "items.json"
            output.unlink(missing_ok=True)
            run("-W", "error", "-c", COLLECT, output)
            items = json.loads(output.read_text(encoding="utf-8"))
            if not items:
                raise RuntimeError("Empty CADGUI collection")
            return items

        install("-r", "e2e/requirements.txt")
        baseline = inventory()
        if args.pytest10:
            install("pytest>=10,<11")
            if inventory() != baseline:
                raise RuntimeError("pytest 10 changed the CADGUI collection")

        for requirement in ("anyio==4.15.0", "anyio>=4.15,<5"):
            install("--upgrade", requirement)
            run("-c", "from importlib.metadata import version; "
                "print('pytest', version('pytest'), 'AnyIO', version('anyio'))")
            run("-W", "error", "-m", "pytest", "-q", "-p", "no:cacheprovider",
                "tests/pytest_compat/anyio_probe.py")
            if inventory() != baseline:
                raise RuntimeError(f"{requirement} changed the CADGUI collection")
            print(f"PASS: {len(baseline)} unchanged CADGUI test IDs", flush=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode) from None
