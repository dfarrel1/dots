import time
import urllib.request


def upload_chunk(url, chunk):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=chunk, method="PUT"), timeout=30) as r:
                return r.status
        except Exception:
            time.sleep(2)
    return None
