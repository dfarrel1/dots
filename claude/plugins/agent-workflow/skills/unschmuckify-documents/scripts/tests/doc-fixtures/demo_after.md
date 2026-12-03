# Moving the job queue to Postgres

Move the job queue from Redis to a table in the existing Postgres database. It removes the Redis server we run
only for the queue, and Postgres holds the load with room to spare: the queue peaks at 50 jobs a second, and a
test on a copy of production ran 400 a second with the database under 30% CPU.

## How it works

Workers claim a job with `SELECT ... FOR UPDATE SKIP LOCKED` and mark it done in the same transaction. A worker
that crashes mid-job releases its lock, so the next worker picks the job up. Jobs are backed up with the rest of
the database, which removes the separate Redis backup job.

## What it removes

Redis paged the on-call engineer twice last quarter, both times for memory limits on the queue. Its server, its
backups and its alerts go away. The team already runs Postgres for two other systems.

## Risk and rollback

If the job rate passes 200 a second, the queue table competes with order writes. The dashboard alerts at 150 a
second, and the old Redis queue stays deployed for one week so the workers can switch back with one setting.
