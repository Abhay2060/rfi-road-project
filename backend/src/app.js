import express from 'express';
import cors from 'cors';
import { connect } from './db.js';
import { authenticate } from './middleware/auth.js';
import { authRoutes, users } from './routes/accounts.js';
import { packages } from './routes/packages.js';
import { rfis } from './routes/rfis.js';
import { plans, progress } from './routes/reports.js';
import { errorHandler, fail } from './utils/http.js';

export function readJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret === 'replace-with-a-long-random-secret') {
    throw new Error('Set JWT_SECRET to a random value at least 32 characters long.');
  }
  return secret;
}

export function createApp({ secret, clientUrl = 'http://localhost:5173' }) {
  const app = express();
  app.use(cors({ origin: clientUrl }));
  app.use(express.json());
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  const auth = authenticate(secret);
  app.use('/api/auth', authRoutes(secret, auth));
  app.use('/api/users', auth, users);
  app.use('/api/packages', auth, packages);
  app.use('/api/rfis', auth, rfis);
  app.use('/api/plans', auth, plans);
  app.use('/api/progress', auth, progress);
  app.use((req, res) => fail(404, 'Endpoint not found.'));
  app.use(errorHandler);
  return app;
}

async function initializeHostedApp() {
  const secret = readJwtSecret();
  await connect();
  return createApp({ secret, clientUrl: process.env.CLIENT_URL });
}

const hostedApp = express();
let startup;
hostedApp.use(async (req, res, next) => {
  startup ??= initializeHostedApp().catch(error => {
    startup = undefined;
    throw error;
  });

  let app;
  try {
    app = await startup;
  } catch (error) {
    console.error('Unable to initialize the RFI API.', error.message.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]'));
    return cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', preflightContinue: true })(req, res, () => {
      res.status(503).json({ message: 'The RFI API could not start. Check the backend runtime logs.' });
    });
  }
  return app(req, res, next);
});

export default hostedApp;
