import os

DATABASE_URL = os.environ["DATABASE_URL"]   # no default: a deploy without it must fail at start-up
LOG_LEVEL = os.environ.get("LOG_LEVEL", "info")
