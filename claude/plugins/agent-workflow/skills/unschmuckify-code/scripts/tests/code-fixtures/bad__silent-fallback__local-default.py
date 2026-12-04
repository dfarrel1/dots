import os

import psycopg

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://localhost/app_dev")


def connect():
    return psycopg.connect(DATABASE_URL)
