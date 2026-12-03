import json


def load_users(path):
    """Return the "users" list from the JSON file at path.

    Raises OSError if the file cannot be read, ValueError if it is not JSON,
    and KeyError if it has no "users" key: each means the file needs fixing.
    """
    with open(path, encoding="utf-8") as f:
        return json.load(f)["users"]
