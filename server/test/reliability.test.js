import test from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_PUBLIC_URL || 'http://127.0.0.1:4000';

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'content-type': 'application/json', ...options.headers },
    ...options,
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${body.error || 'Request failed'}`);
  return body;
}

async function waitFor(fn, timeoutMs = 15000, intervalMs = 300) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await fn();
    if (result) return result;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out after ${timeoutMs}ms`);
}

test('health endpoint responds ok', async () => {
  const res = await api('/api/health');
  assert.equal(res.ok, true);
});

test('regex special characters in search query do not crash /api/events', async () => {
  const events = await api('/api/events?q=' + encodeURIComponent('order.(paid)[*'));
  assert.ok(Array.isArray(events));
});

test('send 100 events within 10 seconds', async () => {
  const start = Date.now();
  const res = await api('/api/events', {
    method: 'POST',
    body: JSON.stringify({ count: 100, type: 'burst.test' }),
  });
  const elapsed = Date.now() - start;
  assert.equal(res.accepted, 100);
  assert.equal(res.ids.length, 100);
  assert.ok(elapsed < 10000, `Expected < 10000ms, took ${elapsed}ms`);
});

test('simultaneous healthy and failing destinations + replay recovery', async () => {
  const destinations = await api('/api/destinations');
  assert.ok(destinations.length >= 2);
  const healthy = destinations.find(d => d.mode === 'success');
  const failing = destinations.find(d => d.mode === 'fail');
  assert.ok(healthy && failing, 'Expected both a healthy and a failing demo destination');

  // Send 1 event
  const created = await api('/api/events', {
    method: 'POST',
    body: JSON.stringify({ count: 1, type: 'reliability.check' }),
  });
  const eventId = created.ids[0];

  // Healthy destination should deliver while failing destination is retrying/failed
  const eventAfterDelivery = await waitFor(async () => {
    const list = await api('/api/events?limit=20');
    const ev = list.find(e => e._id === eventId);
    if (!ev) return null;
    const h = ev.deliveries.find(d => String(d.destinationId) === String(healthy._id));
    return h?.status === 'delivered' ? ev : null;
  });

  const failingDelivery = eventAfterDelivery.deliveries.find(
    d => String(d.destinationId) === String(failing._id)
  );
  assert.notEqual(failingDelivery.status, 'delivered');

  // Recover the failing destination, then replay this event to it
  await api(`/api/destinations/${failing._id}/mode`, {
    method: 'PATCH',
    body: JSON.stringify({ mode: 'success' }),
  });

  const replayRes = await api(`/api/events/${eventId}/replay`, {
    method: 'POST',
    body: JSON.stringify({ destinationIds: [failing._id] }),
  });
  assert.equal(replayRes.replayed, 1);

  const recovered = await waitFor(async () => {
    const list = await api('/api/events?limit=20');
    const ev = list.find(e => e._id === eventId);
    const f = ev?.deliveries.find(d => String(d.destinationId) === String(failing._id));
    return f?.status === 'delivered' ? f : null;
  });

  assert.equal(recovered.status, 'delivered');
  assert.ok(recovered.generation >= 1, 'Replay should increment generation');

  // Restore failing destination mode for demo consistency
  await api(`/api/destinations/${failing._id}/mode`, {
    method: 'PATCH',
    body: JSON.stringify({ mode: 'fail' }),
  });
});
