"""Exercise AnyIO's handling of marks added after fixture discovery."""
import pytest


def pytest_collection_modifyitems(items):
    for item in items:
        if item.name == "test_late_mark" and item.path.name == "anyio_probe.py":
            item.add_marker(pytest.mark.anyio)
