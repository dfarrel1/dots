from unittest import mock

import widget


def test_render():
    w = widget.Widget(mock.Mock())
    w.render()
