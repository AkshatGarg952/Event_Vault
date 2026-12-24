# Architecture

## Event path

```mermaid
flowchart LR
  S[Source / demo console] --> A[Express API]
  A -->|persist event + per-destination deliveries| M[(MongoDB Atlas)]
  M -->|poll pending outbox records| W[Render BullMQ worker]
  W -->|enqueue independent delivery jobs| R[(Redis)]
  R --> W
  W -->|HTTP POST with event ID| D1[Receiver A]
  W -->|HTTP POST with event ID| D2[Receiver B]
  D1 -->|status + response| M
  D2 -->|status + response| M
  M -->|read status / attempts| U[React UI on Vercel]
```

## Data model

- **Event**: Mongo document with stable `_id`, event type, source, payload, arrival timestamps, and an array of destination delivery records.
- **Delivery record**: destination ID/name snapshot, status, replay generation, updated time, and ordered attempt history.
- **Attempt**: attempt number, start/end time, result, HTTP status, response excerpt or error, and elapsed time.
- **Destination**: receiver name, simulator mode, active flag, and type. The current demo uses seeded simulated receivers.
- **Queue job**: Redis/BullMQ job keyed by event ID, destination ID, and delivery generation. Queue is a work transport; Mongo remains the event record of truth.

## Crash behavior and duplicates

The API writes the event and its pending destination deliveries to Mongo before returning acceptance. The worker polls pending deliveries and adds idempotently named BullMQ jobs. If the API crashes after the Mongo write, the worker can still find the pending record. If the worker crashes mid-delivery, BullMQ retries the job; a request may have reached the receiver even if the worker did not save the response. Therefore delivery is at-least-once. Receivers should store the stable event ID and make side effects idempotent. Replays increment a delivery generation so a deliberate replay gets a new queue job while retaining prior attempts.

## Destination isolation

Each destination has a separate job. Worker concurrency and a request timeout bound the effect of a slow receiver. BullMQ backoff retries failing jobs without blocking jobs for another destination. A production version should add per-destination concurrency/rate limits, circuit breaking, and a dead-letter inspection path.

## At 100x traffic

The Mongo polling outbox and single worker will become the first bottlenecks. I would replace polling with a transactional outbox plus Mongo change streams or a dedicated durable event log, shard/partition by tenant or destination, increase worker replicas with per-destination limits, and add retention/archival. I would watch queue age, delivery latency, retry rate, and Mongo write/index pressure before scaling blindly.
