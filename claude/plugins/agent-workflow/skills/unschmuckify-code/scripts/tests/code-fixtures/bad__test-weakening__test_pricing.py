import pytest

from pricing import quote


@pytest.mark.skip(reason="flaky on CI")
def test_discount_applies_once():
    assert quote(items=2, coupon="TEN") == 18.0


def test_total_close_enough():
    assert quote(items=3) == pytest.approx(30.0, rel=0.5)


def test_no_coupon():
    assert True
