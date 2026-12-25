# AI Prompts & Session Notes

## Summary of AI-Assisted Work
1. **Inspection & Bug Fixes**: Audited `server/src/api.js`, `server/src/worker.js`, `server/src/db.js`, and `web/src/App.jsx`. Fixed unescaped RegExp in `/api/events` search query and added an idempotency guard for `failed` deliveries in the BullMQ worker.
2. **UI Completeness**: Wired `Cmd/Ctrl+K` keyboard shortcut and topbar button to focus the event search input, `Escape` to close the event detail drawer, `evt_...` ID matching in search, and the `JSON` compact/pretty toggle in the payload viewer.
3. **Reliability Testing**: Added `server/test/reliability.test.js` covering health check, regex-safe search, 100-event burst (<10s), simultaneous healthy/failing destinations, and replay recovery with generation increment.

## Paxel Decision
Paxel was not run in this session. Any decision to upload or share session data with Paxel is left to the repository owner that is me.
