# Payment webhook relay

The relay receives payment webhooks, 50 webhooks a second at peak, and forwards each to the billing service.

## Design

When billing returns a 5xx or times out, the relay retries up to 4 times with exponential backoff and jitter,
from 1 s to 30 s. After the last attempt it writes the webhook to the dead-letter table. Billing calls are
idempotent on the webhook id, so a repeated delivery is harmless. Each webhook is acknowledged to the payment
provider once it is in billing or in the dead-letter table.

## Failure modes

If billing is down, webhooks go to the dead-letter table, which survives a relay restart; more than 10 an hour
pages the on-call engineer, and a replay command sends them once billing recovers.
