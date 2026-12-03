# Queue migration

## Executive summary

Jobs move from Redis to Postgres.

## Details

Workers claim a job with a locking select and mark it done in the same transaction. A crashed worker leaves the
job for the next one. The move removes one server and keeps the job rate at today's level of 50 a second.

## Summary

Jobs move from Redis to Postgres, and one server goes away.

## Conclusion

The queue lives in Postgres from now on.
