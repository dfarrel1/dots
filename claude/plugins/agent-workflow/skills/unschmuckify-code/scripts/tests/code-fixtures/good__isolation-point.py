import logging
import queue

log = logging.getLogger(__name__)


def worker(jobs: queue.Queue, handle):
    """Run jobs until the queue yields None. One failing job must not stop the others."""
    while (job := jobs.get()) is not None:
        try:
            handle(job)
        except Exception:
            log.exception("job %s failed", job.id)
            job.mark_failed()
