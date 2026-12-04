import logging
import random
import time
import urllib.error
import urllib.request

log = logging.getLogger(__name__)


def upload_chunk(url, chunk, attempts=4):
    """PUT one chunk. Retries only 503 (the store sheds load during compaction), with backoff and jitter."""
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=chunk, method="PUT"), timeout=30) as r:
                return r.status
        except urllib.error.HTTPError as e:
            if e.code != 503 or attempt == attempts:
                raise
            log.warning("upload %s: 503 on attempt %d of %d", url, attempt, attempts)
            time.sleep(min(30, 2 ** attempt) * random.uniform(0.5, 1.5))
