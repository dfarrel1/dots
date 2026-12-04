# Ingest service

The ingest service reads uploads from the bucket and writes rows to Postgres, 2,000 files a day at peak.

## Configuration

- `INGEST_WORKERS`: 8
- `INGEST_BATCH_SIZE`: 500
- `INGEST_POLL_MS`: 250
- `INGEST_MAX_FILE_MB`: 64
- `INGEST_RETRY_LIMIT`: 5
- `INGEST_TIMEOUT_S`: 30
- `INGEST_PREFETCH`: 4
- `INGEST_QUEUE_DEPTH`: 1000
- `INGEST_COMPRESSION`: zstd
- `INGEST_CHECKSUM`: sha256
- `INGEST_LOG_SAMPLE`: 0.1

## Failure modes

A file that fails to parse moves to the rejected/ prefix and counts toward an alert at 20 an hour.
