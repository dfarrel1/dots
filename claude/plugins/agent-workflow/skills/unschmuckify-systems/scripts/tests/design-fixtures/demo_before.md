# Notification Platform Architecture

## Overview

This proposal describes a next-generation notification platform for the company.

## Goals

- The platform should be scalable.
- The design must be extensible and future-proof.
- Support for new channels should be pluggable.

## Architecture

The platform is split into microservices: the GatewayService, the TemplateService, the RoutingService, the
DeliveryService and the AuditService. Messages flow through Kafka with event sourcing, and every service runs on
Kubernetes with a service mesh for eventual consistency.

## Options

### Option A: Build on Kafka

Proven at scale.

### Option B: Use a managed queue

Less to operate.

### Option C: Serverless functions

Pay per use.

## Open Questions

- Which queue should we use?
- Which channels come first?
- Who owns the templates?
- How are failures retried?
- Where do audit logs live?
- What is the rollout plan? Recommendation: one team first.

## Migration

We rewrite the existing sender from scratch and switch all teams over at once.
