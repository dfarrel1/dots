# Recipe sharing app

The app lets a cooking club share recipes.

## Architecture

Recipes are stored with event sourcing, and reads go through a CQRS projection. Events flow over Kafka.
Every component runs on Kubernetes behind a service mesh, which gives eventual consistency across regions.
