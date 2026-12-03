# Why this database

We picked the hosted Postgres plan for the orders system after a two week trial.

- **Speed:** Reads finish in about 2 ms at our current load.
- **Cost:** The plan costs 40 dollars a month for the size we need.
- **Backups:** Snapshots run every hour and are kept for a week.
- **Support:** The vendor answers tickets within a business day.
- **Skills:** The team already runs Postgres for two other systems.
- **Migration:** The schema moves over with the existing tooling.
