# Design

The queue moves to Postgres so that we run one database server instead of two.

# Background

Jobs today sit in Redis, which we run only for the queue.

#### Details

Each job row holds its payload, its state and the time it was claimed.
