import socket
import subprocess
import sys
import time
import unittest

SENDER = "tools/send_scene.py"


class SceneTest(unittest.TestCase):
    def test_sender_emits_scene(self):
        rx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        rx.bind(("127.0.0.1", 0))
        p = subprocess.Popen([sys.executable, SENDER, "--dest", "%s:%d" % rx.getsockname(), "--label", "t",
                              "--duration", "6"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        time.sleep(2)
        rx.settimeout(5)
        data, _ = rx.recvfrom(65535)
        self.assertIn(b"scene", data)
        p.terminate()
