import mongoose from 'mongoose';
import { User, Package, Rfi, Counter, Plan } from './models.js';

export async function connect(uri = process.env.MONGO_URI) {
  if (!uri) throw new Error('Set MONGO_URI in backend/.env before running the application.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([User, Package, Rfi, Counter, Plan].map(model => model.init()));
}
