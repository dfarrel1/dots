ENABLE_CACHE = False
TIMEOUT_S = 30


def get(client, url):
    return client.get(url, timeout=TIMEOUT_S)
