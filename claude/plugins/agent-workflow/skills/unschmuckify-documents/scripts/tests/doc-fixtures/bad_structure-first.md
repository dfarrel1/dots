# Queue proposal

This document describes the current queue, then outlines three options, and finally presents a recommendation.

## Current queue

Jobs sit in Redis, which we run only for the queue, at 50 jobs a second at peak.
