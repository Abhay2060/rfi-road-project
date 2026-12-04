import { createApp, readJwtSecret } from './app.js';
import { connect } from './db.js';

try {
  const secret = readJwtSecret();
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set PORT to a valid port number.');
  await connect();
  createApp({
    secret,
    clientUrl: process.env.CLIENT_URL,
    secureCookies: process.env.NODE_ENV === 'production' || process.env.CLIENT_URL?.trim().startsWith('https://'),
  }).listen(port, host, () => {
    console.log('RFI API listening on ' + host + ':' + port);
  }).on('error', error => {
    console.error('Could not start the HTTP server. ' + error.message);
    process.exit(1);
  });
} catch (error) {
  console.error('Unable to start the RFI server. Check environment variables and MongoDB connectivity. ' + error.message);
  process.exit(1);
}
