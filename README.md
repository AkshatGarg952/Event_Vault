# Relayroom

Relayroom is a dependable webhook event inbox for small teams. Events are recorded before delivery, each destination is tracked independently, and failed deliveries can be inspected and replayed.

## Local setup

Requirements: Node.js 20+, MongoDB (Atlas works), and Redis (for example, a Redis-compatible hosted instance).

1. Copy `server/.env.example` to `server/.env` and fill in MongoDB and Redis URLs.
2. Copy `web/.env.example` to `web/.env` if the API is not at `http://localhost:4000`.
3. Run `npm install` at the repository root.
4. Run `npm run dev` for the API and Vite UI.
5. In another terminal run `npm run start:worker`.
6. Open `http://localhost:5173` and use **Send test event**.

The API seeds three made-up destinations on first startup. Their simulator modes can be changed in the UI. `API_PUBLIC_URL` must be reachable by the worker so it can call the built-in simulator receiver.

## Deploy

- Deploy `web` as a Vercel project with `VITE_API_URL` set to the public Render API URL.
- Deploy `server` as a Render web service using `npm start`.
- Deploy `server` again as a Render background worker using `npm run worker`.
- Set `MONGODB_URI`, `REDIS_URL`, `API_PUBLIC_URL`, `WEB_ORIGIN`, and optionally `WORKER_CONCURRENCY` on both Render services.

## Testing

With the API and worker running locally against MongoDB and Redis:

```bash
npm run build
node --test server/test/reliability.test.js
```

## Known limitations

- The demo currently uses built-in simulated receivers. External destination URLs, signing secrets, authentication, and per-destination configuration are not implemented.
- Delivery is at-least-once. Receiving apps should deduplicate by the stable event ID before applying side effects.
- The outbox dispatcher polls MongoDB once per second. For production throughput, use a transactional outbox/change stream and tune indexes, batch sizes, and queue retention.
- The UI shows the latest 100 events; the API can return up to 300 per query. Pagination and long-term retention controls are not yet implemented.
- Auth, tenant isolation, billing, and production webhook signature verification are intentionally outside this demo scope.
