"""Explicit compatibility test, outside the synchronous browser suite."""
import anyio
import pytest


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def async_value():
    await anyio.sleep(0)
    return 42


@pytest.mark.anyio
@pytest.mark.parametrize("offset", [0, 1])
async def test_plugin_parametrization(async_value, offset):
    assert async_value + offset == 42 + offset


async def test_late_mark():
    await anyio.sleep(0)
