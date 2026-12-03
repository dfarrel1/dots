import parser


def test_quoted_field():
    assert parser.parse('"a,b",c') == ["a,b", "c"]


def test_empty_line_raises():
    try:
        parser.parse("")
    except ValueError:
        return
    raise AssertionError("parse('') did not raise")
