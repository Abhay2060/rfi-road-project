import express from 'express';
import cors from 'cors';
import { connect } from './db.js';
import { authenticate, sessionCookie } from './middleware/auth.js';
import { authRoutes, users } from './routes/accounts.js';
import { packages } from './routes/packages.js';
import { rfis } from './routes/rfis.js';
import { plans, progress } from './routes/reports.js';
import { errorHandler, fail } from './utils/http.js';

function clientOrigin(value) {
  try {
    const url = new URL(value?.trim() || 'http://localhost:5173');
    if (['http:', 'https:'].includes(url.protocol) && url.pathname === '/' &&
        !url.username && !url.password && !url.search && !url.hash) return url.origin;
  } catch {
    return false;
  }
  return false;
}

export function readJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret === 'replace-with-a-long-random-secret') {
    throw new Error('Set JWT_SECRET to a random value at least 32 characters long.');
  }
  return secret;
}

export function createApp({ secret, clientUrl, prepare, secureCookies = false }) {
  const app = express();
  const origin = clientOrigin(clientUrl);
  const session = sessionCookie(secureCookies);
  app.use(cors({ origin, credentials: true }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const source = req.get('origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        (source || session.read(req)) && source !== origin) {
      fail(403, 'This request must come from the configured frontend.');
    }
    next();
  });
  if (prepare) app.use(prepare);
  app.use(express.json());
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  const auth = authenticate(secret, session);
  app.use('/api/auth', authRoutes(secret, auth, session));
  app.use('/api/users', auth, users);
  app.use('/api/packages', auth, packages);
  app.use('/api/rfis', auth, rfis);
  app.use('/api/plans', auth, plans);
  app.use('/api/progress', auth, progress);
  app.use((req, res) => fail(404, 'Endpoint not found.'));
  app.use(errorHandler);
  return app;
}

const hostedClientUrl = process.env.CLIENT_URL;

async function initializeHostedApp() {
  readJwtSecret();
  if (!hostedClientUrl?.trim() || !clientOrigin(hostedClientUrl)) {
    throw new Error('Set CLIENT_URL to the frontend site origin, such as https://your-frontend.vercel.app.');
  }
  await connect();
}

let startup;
async function prepareHostedApp(req, res, next) {
  startup ??= initializeHostedApp().catch(error => {
    startup = undefined;
    throw error;
  });

  try {
    await startup;
  } catch (error) {
    console.error('Unable to initialize the RFI API.', error.message.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]'));
    return res.status(503).json({ message: 'The RFI API could not start. Check the backend runtime logs.' });
  }
  next();
}

export default createApp({
  secret: process.env.JWT_SECRET,
  clientUrl: hostedClientUrl,
  prepare: prepareHostedApp,
  secureCookies: true,
});
