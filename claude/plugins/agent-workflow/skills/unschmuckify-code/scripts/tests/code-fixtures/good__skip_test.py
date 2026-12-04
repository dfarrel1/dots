import sys

import pytest

from paths import to_native


@pytest.mark.skipif(sys.platform != "win32", reason="drive letters exist only on Windows")
def test_drive_letter():
    assert to_native("c:/data") == "C:\\data"


@pytest.mark.xfail(strict=True, reason="#212: leap seconds are not modeled")
def test_leap_second():
    assert to_native("2016-12-31T23:59:60") is not None
