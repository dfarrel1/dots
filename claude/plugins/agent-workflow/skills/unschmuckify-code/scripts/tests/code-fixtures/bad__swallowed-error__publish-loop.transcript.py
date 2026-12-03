import time


def cmd_publish(a):
    if a.loop:
        while True:
            try:
                publish_once()
            except Exception:
                pass
            time.sleep(a.every)
