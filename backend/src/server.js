import { createApp } from './app.js';
import { connect } from './db.js';

try {
  const secret = process.env.JWT_SECRET;
  const port = Number(process.env.PORT || 3000);
  if (!secret || secret.length < 32 || secret === 'replace-with-a-long-random-secret') {
    throw new Error('Set JWT_SECRET to a random value at least 32 characters long in backend/.env.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set PORT to a valid port number.');
  await connect();
  createApp({ secret, clientUrl: process.env.CLIENT_URL }).listen(port, '127.0.0.1', () => {
    console.log('RFI API listening on http://localhost:' + port);
  }).on('error', error => {
    console.error('Could not start the HTTP server. ' + error.message);
    process.exit(1);
  });
} catch (error) {
  console.error('Unable to start the RFI server. Check backend/.env and the local MongoDB service. ' + error.message);
  process.exit(1);
}
