import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config.js';
import { pool } from './db.js';
import { errorHandler, unknownRoute } from './middleware/errors.js';

export function createApp() {
  const app = express();

  // How many proxies sit in front of the server. Needed to see each client's real address.
  app.set('trust proxy', config.trustProxy);

  // The API also runs over plain http on a local machine, so browsers must not force https.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  if (config.env !== 'test') app.use(morgan(config.env === 'production' ? 'combined' : 'dev'));
  app.use(express.json());

  app.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
