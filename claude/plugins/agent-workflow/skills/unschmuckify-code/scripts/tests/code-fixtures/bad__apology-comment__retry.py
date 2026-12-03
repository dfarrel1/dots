import time


def fetch_with_retry(get, url):
    # hacky, not sure if this works for every endpoint
    for _ in range(3):
        resp = get(url)
        if resp.ok:
            return resp
        time.sleep(1)
    return resp
