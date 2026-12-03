import logging

log = logging.getLogger(__name__)


def load(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError as e:
        log.error("failed to load %s: %s", path, e)
        raise
