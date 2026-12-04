# Search API

The search API serves 300 queries a second from an Elasticsearch cluster of 3 nodes.

## Monitoring

The `/healthz` endpoint returns 200 OK. Malformed documents are logged and skipped during indexing. Latency and
error rate are on a Grafana dashboard.

## Failure modes

A node loss leaves two replicas; the cluster rebalances in about 10 minutes.
