# Payment webhook relay

The relay receives payment webhooks, 50 webhooks a second at peak, and forwards each to the billing service.

## Design

When the billing service returns an error, the relay retries the request until it succeeds. Each webhook is
acknowledged to the payment provider only after billing accepts it.

## Failure modes

If billing is down, webhooks queue in the relay's memory.
