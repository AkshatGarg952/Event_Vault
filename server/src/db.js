import mongoose from 'mongoose';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

export async function connectDb() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  await mongoose.connect(process.env.MONGODB_URI);
}
export function redisConnection() {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL is required');
  return new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false, tls: process.env.REDIS_URL.startsWith('rediss://') ? {} : undefined });
}
export const queueName = 'deliveries';
export function makeQueue(connection) { return new Queue(queueName, { connection }); }

const attemptSchema = new mongoose.Schema({ number: Number, startedAt: Date, finishedAt: Date, status: String, httpStatus: Number, response: String, error: String, durationMs: Number }, { _id: false });
const deliverySchema = new mongoose.Schema({ destinationId: { type: mongoose.Schema.Types.ObjectId, required: true }, destinationName: String, status: { type: String, default: 'pending' }, attempts: { type: [attemptSchema], default: [] }, generation: { type: Number, default: 0 }, updatedAt: { type: Date, default: Date.now } }, { _id: false });
const eventSchema = new mongoose.Schema({ type: { type: String, required: true, index: true }, source: { type: String, default: 'demo' }, payload: { type: mongoose.Schema.Types.Mixed, default: {} }, occurredAt: { type: Date, default: Date.now }, deliveries: { type: [deliverySchema], default: [] } }, { timestamps: true });
eventSchema.index({ createdAt: -1 });
export const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);
const destinationSchema = new mongoose.Schema({ name: { type: String, required: true }, label: String, kind: { type: String, default: 'simulator' }, mode: { type: String, enum: ['success', 'fail', 'slow'], default: 'success' }, active: { type: Boolean, default: true } }, { timestamps: true });
export const Destination = mongoose.models.Destination || mongoose.model('Destination', destinationSchema);

export async function ensureDemoDestinations() {
  if (await Destination.countDocuments()) return;
  await Destination.insertMany([
    { name: 'Shopify orders', label: 'Orders API', mode: 'success' },
    { name: 'Fulfillment service', label: 'Warehouse app', mode: 'fail' },
    { name: 'Customer timeline', label: 'CRM', mode: 'success' }
  ]);
}
