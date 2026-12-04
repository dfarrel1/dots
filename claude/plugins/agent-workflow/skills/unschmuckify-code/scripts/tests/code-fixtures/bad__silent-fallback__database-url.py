import os

import psycopg

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://app@db.prod.example.com/app")


def connect():
    return psycopg.connect(DATABASE_URL)
