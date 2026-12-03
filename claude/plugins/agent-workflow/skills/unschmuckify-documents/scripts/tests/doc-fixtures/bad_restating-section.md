# Queue migration

Jobs move from Redis to a Postgres table. Workers claim a job with a locking select and mark it done in the same
transaction, so a crashed worker leaves the job for the next one.

The move removes one server and keeps the job rate at today's level of 50 a second.

## Conclusion

Jobs move from Redis to Postgres, which removes a server and keeps the job rate.
