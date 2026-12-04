# Task tracker: one web service on Postgres

Build the task tracker as one web service with one Postgres database. At 60 teams and a peak of 15 requests a
second, a single server runs it with room to spare, and the team already operates Postgres.

## Requirements

- 60 teams, about 900 users, growing to 3,000 users in a year.
- Peak 15 requests a second; p99 page load under 300 ms.
- 5 GB of data, growing 1 GB a year.
- Hosting under $200 a month.

## Design

```mermaid
flowchart LR
  browser --> web[Web service]
  web --> db[(Postgres)]
  web --> worker[Email worker]
  worker --> mail[Mail provider]
```

The web service serves pages and the API. A background worker in the same deploy sends notification emails,
reading a jobs table in the same database, so a failed email never blocks a page.

## Alternatives considered

We chose Postgres over DynamoDB because tasks, projects and comments are relational and the team already backs
up and monitors Postgres. DynamoDB would need a second backup path and hand-written joins. Splitting into separate
services was rejected because no requirement needs independent deploys at this size.

## What it costs to run

One server at $80 a month, the existing database backups, and two alerts: error rate over 1% for 5 minutes, and
p99 over 300 ms for 10 minutes.

## Failure modes and rollback

| Part that fails | What users see | How we know | What we do |
|---|---|---|---|
| Postgres down | Pages return 503 | `/healthz` runs `SELECT 1`; the 1% error alert pages | Fail over to the standby; 5 minutes of writes at most are lost |
| Email worker stuck | Notifications arrive late | Jobs older than 10 minutes page the on-call engineer | Restart the worker; jobs stay in the table |
| Bad deploy | Errors on new pages | Error-rate alert within 5 minutes | Redeploy the previous image; migrations are additive only |
