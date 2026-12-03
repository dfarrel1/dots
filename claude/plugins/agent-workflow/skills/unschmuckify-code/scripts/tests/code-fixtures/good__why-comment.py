import time


def fetch(get, url):
    # The upstream API returns 503 for about a minute during its nightly restart, so retry twice.
    for attempt in range(3):
        resp = get(url)
        if resp.status != 503:
            return resp
        time.sleep(30 * (attempt + 1))
    return resp
