# Notification sender: a worker in the existing app

Send notifications from a background worker inside the existing web app, using a jobs table in its Postgres
database. Today the app sends 20,000 emails a day, a peak of 3 a second; a test on a copy of production ran 100 a
second with the database under 25% CPU.

## Requirements

- Peak 3 notifications a second today, 30 a second within two years.
- Each notification sent within 2 minutes of its event, 99% of the time.
- Email now; text messages next year for the 2 teams that asked.

## Design

```mermaid
flowchart LR
  app[Web app] -->|insert job| db[(Postgres jobs table)]
  worker[Notification worker] -->|claim job| db
  worker -->|send| mail[Mail provider]
```

The app writes a job row in the same transaction as the event, so no event is lost. The worker claims jobs with
`SKIP LOCKED` and retries a failed send three times over 10 minutes before marking it failed.

## Alternatives considered

We chose the jobs table over a separate queue service because it adds no server and holds ten times the expected
load. A managed queue was the runner-up; we move to it if the rate passes 300 a second. Text messages get a
second sender function when the first team starts.

## Failure modes and rollback

- Mail provider down: jobs stay in the table and send when it returns; more than 500 queued jobs pages the on-call engineer.
- Worker crash: a claimed job's lock is released when the connection drops, so another worker sends it; a send can repeat once, so each message carries an idempotency key.
- Rollback: turn the worker off and switch the flag back to the current sender, which reads the same events.

## Rollout

The current sender keeps running. One team moves first; the rest follow after two weeks with no failed sends.
