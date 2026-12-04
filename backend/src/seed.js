import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connect } from './db.js';
import { Package, User, layers } from './models.js';

try {
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new Error('Set SEED_PASSWORD in backend/.env to a password of at least 8 characters and at most 72 bytes.');
  }
  await connect();
  const passwordHash = await bcrypt.hash(password, 12);
  const accounts = [
    ['Admin', 'admin', 'admin'],
    ['Contractor', 'contractor', 'contractor'],
    ['Engineer', 'engineer', 'engineer'],
    ['Project Manager', 'manager', 'project-manager'],
  ];
  for (const [name, username, role] of accounts) {
    const email = username + '@rfi.local';
    await User.updateOne({ email }, { $setOnInsert: { name, email, role, passwordHash } }, {
      upsert: true, timestamps: false,
    });
  }
  await Package.updateOne({ code: 'PKG1' }, {
    $setOnInsert: { code: 'PKG1', name: 'Package 1', startMetre: 0, endMetre: 20000, layers },
  }, { upsert: true, timestamps: false });
  console.log('Demo accounts and PKG1 are available. Existing records were preserved.');
} catch (error) {
  console.error('Seed failed. ' + error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
