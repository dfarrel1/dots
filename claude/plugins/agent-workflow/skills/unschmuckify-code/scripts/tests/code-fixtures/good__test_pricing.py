import pytest

from pricing import quote


def test_discount_applies_once():
    assert quote(items=2, coupon="TEN") == 18.0


def test_total():
    assert quote(items=3) == pytest.approx(30.0, abs=0.005)


def test_no_coupon():
    assert quote(items=2) == 20.0
