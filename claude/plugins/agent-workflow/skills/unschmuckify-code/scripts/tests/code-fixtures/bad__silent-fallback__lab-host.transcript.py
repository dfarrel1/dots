import os
import ssl

HOST = os.environ.get("NK_HOST", "10.0.0.1")
BASE = f"https://{HOST}"
CTX = ssl.create_default_context()
