import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { connectDb, ensureDemoDestinations, Event, Destination } from './db.js';

const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN?.split(',') || true }));
app.use(express.json({ limit: '1mb' }));
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/overview', asyncRoute(async (_req, res) => {
  const [events, destinations] = await Promise.all([Event.find().sort({ createdAt: -1 }).limit(100).lean(), Destination.find().lean()]);
  const counts = { accepted: await Event.countDocuments(), delivered: 0, attention: 0, pending: 0 };
  for (const event of events) for (const d of event.deliveries) { if (d.status === 'delivered') counts.delivered++; else if (d.status === 'failed') counts.attention++; else counts.pending++; }
  res.json({ events, destinations, counts });
}));
app.get('/api/events', asyncRoute(async (req, res) => {
  const filter = {};
  if (req.query.status) filter['deliveries.status'] = req.query.status;
  if (req.query.q) {
    const escaped = String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ type: rx }, { source: rx }];
  }
  const events = await Event.find(filter).sort({ createdAt: -1 }).limit(Math.min(Number(req.query.limit) || 100, 300)).lean();
  res.json(events);
}));
app.get('/api/destinations', asyncRoute(async (_req, res) => res.json(await Destination.find().lean())));
app.patch('/api/destinations/:id/mode', asyncRoute(async (req, res) => {
  if (!['success', 'fail', 'slow'].includes(req.body.mode)) return res.status(400).json({ error: 'Choose success, fail, or slow.' });
  const destination = await Destination.findByIdAndUpdate(req.params.id, { mode: req.body.mode }, { new: true });
  if (!destination) return res.status(404).json({ error: 'Destination not found.' });
  res.json(destination);
}));
app.post('/api/events', asyncRoute(async (req, res) => {
  const count = Math.max(1, Math.min(100, Number(req.body.count) || 1));
  const destinations = await Destination.find({ active: true }).lean();
  if (!destinations.length) return res.status(409).json({ error: 'Add an active destination before sending events.' });
  const type = String(req.body.type || 'order.paid').slice(0, 120);
  const docs = Array.from({ length: count }, (_, i) => ({ type, source: 'Demo console', payload: count === 1 && req.body.payload ? req.body.payload : { order_id: `ord_demo_${String(Date.now()).slice(-7)}_${String(i + 1).padStart(3, '0')}`, customer: 'Maya Chen', total: 84.5, currency: 'USD', line_items: [{ sku: 'linen-tote', quantity: 2 }] }, deliveries: destinations.map(d => ({ destinationId: d._id, destinationName: d.name, status: 'pending' })) }));
  const created = await Event.insertMany(docs, { ordered: true });
  res.status(202).json({ accepted: created.length, ids: created.map(e => e.id) });
}));
app.post('/api/events/:id/replay', asyncRoute(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found.' });
  const targetIds = Array.isArray(req.body.destinationIds) ? req.body.destinationIds.map(String) : null;
  let replayed = 0;
  for (const d of event.deliveries) if (!targetIds || targetIds.includes(String(d.destinationId))) {
    d.status = 'pending'; d.generation += 1; d.updatedAt = new Date(); replayed++;
  }
  await event.save();
  res.status(202).json({ replayed });
}));
app.post('/api/replay-failed', asyncRoute(async (_req, res) => {
  const events = await Event.find({ 'deliveries.status': 'failed' }).limit(300);
  let replayed = 0;
  for (const event of events) { for (const d of event.deliveries) if (d.status === 'failed') { d.status = 'pending'; d.generation += 1; d.updatedAt = new Date(); replayed++; } await event.save(); }
  res.status(202).json({ replayed });
}));

// Worker-facing receiver: each destination can be switched between success, failure, and delay.
app.post('/simulated-receivers/:id', asyncRoute(async (req, res) => {
  const destination = await Destination.findById(req.params.id).lean();
  if (!destination) return res.status(404).json({ received: false, error: 'Receiver not found.' });
  if (destination.mode === 'slow') await new Promise(resolve => setTimeout(resolve, 4500));
  if (destination.mode === 'fail') return res.status(503).json({ received: false, message: 'Receiver is temporarily unavailable.', receiver: destination.name });
  res.status(200).json({ received: true, receiver: destination.name, event_id: req.body.id, accepted_at: new Date().toISOString() });
}));

app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'The request could not be completed.' }); });
const port = Number(process.env.PORT) || 4000;
await connectDb();
await ensureDemoDestinations();
app.listen(port, () => console.log(`Relayroom API listening on ${port}`));
