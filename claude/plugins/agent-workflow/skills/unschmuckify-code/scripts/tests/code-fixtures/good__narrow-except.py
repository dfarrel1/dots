import json


def load_names(path):
    """Read the name map from path. A missing file means no names have been set yet."""
    try:
        with open(path) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
