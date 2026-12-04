import express from 'express';
import cors from 'cors';
import { authenticate } from './middleware/auth.js';
import { authRoutes, users } from './routes/accounts.js';
import { packages } from './routes/packages.js';
import { rfis } from './routes/rfis.js';
import { plans, progress } from './routes/reports.js';
import { errorHandler, fail } from './utils/http.js';

export function createApp({ secret, clientUrl = 'http://localhost:5173' }) {
  const app = express();
  app.use(cors({ origin: clientUrl }));
  app.use(express.json());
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
