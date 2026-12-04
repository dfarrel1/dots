import threading

from worker import Worker


def test_worker_finishes_job():
    done = threading.Event()
    w = Worker(on_done=lambda job: done.set())
    w.submit("job-1")
    assert done.wait(timeout=5), "job-1 did not finish within 5 s"
