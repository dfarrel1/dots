import glob
import json
import os


def live_sessions(sessions_dir):
    out = []
    for f in glob.glob(os.path.join(sessions_dir, "*.json")):
        try:
            d = json.load(open(f))
        except Exception:
            continue
        out.append(d.get("sessionId"))
    return out
