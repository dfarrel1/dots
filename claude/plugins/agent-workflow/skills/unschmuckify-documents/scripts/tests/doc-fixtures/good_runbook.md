# Restarting the export worker

Restart the export worker when the nightly billing export has not finished by 03:00. The worker holds no state,
so a restart loses nothing; the export resumes from the last finished batch.

1. Check that the export is stuck: the `export_progress` metric has not moved for 15 minutes.
2. Restart the worker with `systemctl restart export-worker`.
3. Watch `export_progress`. It moves within two minutes when the worker is healthy.

If it does not move after a restart, the database is the likely cause. Page the database on-call engineer with
the output of `export-worker status`.

| Symptom | Cause | Action |
|---|---|---|
| Progress flat, worker running | Lock held by a stale job | Restart the worker |
| Worker exits on start | Database unreachable | Page the database on-call engineer |
| Progress slow, under 10 batches a minute | Disk nearly full | Free space on the export volume |
