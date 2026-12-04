import json
import os

NAMES_FILE = os.path.expanduser("~/.local/state/session-names.json")


def load_names():
    try:
        return json.load(open(NAMES_FILE))
    except Exception:
        return {}
