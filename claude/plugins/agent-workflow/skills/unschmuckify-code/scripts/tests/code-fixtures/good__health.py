from flask import Flask

from db import pool

app = Flask(__name__)


@app.get("/healthz")
def healthz():
    with pool.connection(timeout=0.5) as conn:
        conn.execute("SELECT 1")
    return {"status": "ok"}
