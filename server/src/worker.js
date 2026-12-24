import 'dotenv/config';
import { Worker } from 'bullmq';
import mongoose from 'mongoose';
import { connectDb, redisConnection, makeQueue, queueName, Event } from './db.js';

await connectDb();
const connection = redisConnection();
const queue = makeQueue(connection);
const apiBase = (process.env.API_PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 4000}`).replace(/\/$/, '');

async function dispatchPending() {
  const events = await Event.find({ deliveries: { $elemMatch: { status: 'pending' } } }).sort({ createdAt: 1 }).limit(250);
  for (const event of events) for (const d of event.deliveries) if (d.status === 'pending') {
    const jobId = `${event.id}-${d.destinationId}-${d.generation}`;
    const job = await queue.add('deliver', { eventId: event.id, destinationId: String(d.destinationId), generation: d.generation }, { jobId, attempts: 5, backoff: { type: 'exponential', delay: 1500 }, removeOnComplete: 1000, removeOnFail: 1000 });
    if (job) await Event.updateOne({ _id: event._id, 'deliveries.destinationId': d.destinationId, 'deliveries.generation': d.generation, 'deliveries.status': 'pending' }, { $set: { 'deliveries.$.status': 'queued', 'deliveries.$.updatedAt': new Date() } });
  }
}

const worker = new Worker(queueName, async job => {
  const { eventId, destinationId, generation } = job.data;
  const event = await Event.findById(eventId).lean();
  const delivery = event?.deliveries.find(d => String(d.destinationId) === destinationId && d.generation === generation);
  if (!event || !delivery || delivery.status === 'delivered' || delivery.status === 'failed') return;
  const startedAt = new Date();
  const destinationObjectId = new mongoose.Types.ObjectId(destinationId);
  await Event.updateOne({ _id: eventId }, { $set: { 'deliveries.$[d].status': 'delivering', 'deliveries.$[d].updatedAt': startedAt } }, { arrayFilters: [{ 'd.destinationId': destinationObjectId, 'd.generation': generation }] });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const attempt = { number: job.attemptsMade + 1, startedAt, finishedAt: new Date(), status: 'failed' };
  try {
    const response = await fetch(`${apiBase}/simulated-receivers/${destinationId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: event.id, type: event.type, payload: event.payload, occurredAt: event.occurredAt }), signal: controller.signal });
    const text = (await response.text()).slice(0, 4000);
    attempt.finishedAt = new Date(); attempt.httpStatus = response.status; attempt.response = text; attempt.durationMs = attempt.finishedAt - startedAt;
    attempt.status = response.ok ? 'delivered' : 'failed';
    const final = response.ok || job.attemptsMade + 1 >= (job.opts.attempts || 1);
    await Event.updateOne({ _id: eventId }, { $set: { 'deliveries.$[d].status': response.ok ? 'delivered' : (final ? 'failed' : 'retrying'), 'deliveries.$[d].updatedAt': new Date() }, $push: { 'deliveries.$[d].attempts': attempt } }, { arrayFilters: [{ 'd.destinationId': destinationObjectId, 'd.generation': generation }] });
    if (!response.ok) throw new Error(`Receiver returned HTTP ${response.status}`);
  } catch (error) {
    // Non-2xx responses are recorded before raising for BullMQ's retry policy.
    if (attempt.httpStatus !== undefined) throw error;
    if (!attempt.finishedAt || attempt.httpStatus === undefined) { attempt.finishedAt = new Date(); attempt.error = error.name === 'AbortError' ? 'Receiver timed out after 6 seconds.' : error.message; attempt.durationMs = attempt.finishedAt - startedAt; }
    const final = job.attemptsMade + 1 >= (job.opts.attempts || 1);
    await Event.updateOne({ _id: eventId }, { $set: { 'deliveries.$[d].status': final ? 'failed' : 'retrying', 'deliveries.$[d].updatedAt': new Date() }, $push: { 'deliveries.$[d].attempts': attempt } }, { arrayFilters: [{ 'd.destinationId': destinationObjectId, 'd.generation': generation }] });
    throw error;
  } finally { clearTimeout(timer); }
}, { connection, concurrency: Number(process.env.WORKER_CONCURRENCY) || 12, limiter: { max: 100, duration: 1000 } });

worker.on('failed', (job, err) => console.error(`Delivery ${job?.id} failed: ${err.message}`));
await dispatchPending();
const poll = setInterval(() => dispatchPending().catch(err => console.error('Outbox poll failed:', err.message)), 1000);
console.log('Relayroom delivery worker is running');
async function shutdown() { clearInterval(poll); await worker.close(); await queue.close(); await connection.quit(); process.exit(0); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
