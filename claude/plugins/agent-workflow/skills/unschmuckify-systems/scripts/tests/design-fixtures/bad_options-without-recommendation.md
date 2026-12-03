# Storage for order history

Order history needs a store that holds 40 GB today and grows 2 GB a month.

## Options

### Option A: Postgres

The team runs it already. Reads take about 2 ms.

### Option B: DynamoDB

It needs no server, and costs about 25 dollars a month at this size.

### Option C: S3 with Athena

It is the cheapest per GB, and queries take seconds.

## Risks

Each option needs a migration of the current 40 GB.
