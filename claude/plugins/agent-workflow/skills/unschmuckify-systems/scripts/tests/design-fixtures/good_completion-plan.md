# Completion plan: message transformer library

This plan finishes the transformer library: any supported message format in, any other out, through one shared
model. It covers 6 formats today and 40,000 messages a day at the largest user.

## What the system is

A message format is data, not code: a pack of data files that maps the wire bytes of one format to the shared
model. Each supported language has one engine that reads packs.

## Remaining work

- Finish the packs for the two binary formats.
- Port the engine to Go, matching the Python engine on the shared test vectors.
- Publish the packs as a versioned bundle.

## Failure modes and rollback

- A pack maps a field wrongly: the shared test vectors fail in CI for every engine, so the pack does not publish.
- The Go engine disagrees with Python on a message: the parity test lists the message and the field; the Go
  engine stays unreleased until it matches.
- A published bundle breaks a user: bundles are versioned and immutable, so the user pins the previous version
  while the fix ships.

## Schedule

The packs take two weeks, the Go port three weeks, and publishing one week.
