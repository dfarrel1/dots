import threading
import time
import unittest
import urllib.request

from door_admit import serve


class DoorAdmitTest(unittest.TestCase):
    def test_admits_partner(self):
        port = 18080
        threading.Thread(target=serve, args=(port,), daemon=True).start()
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/door-admit/healthz", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        req = urllib.request.Request(f"http://127.0.0.1:{port}/", headers={"Authorization": "Bearer t"})
        self.assertEqual(urllib.request.urlopen(req).status, 200)
