import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config.js';
import { pool } from './db.js';
import { docsRoutes } from './docs.js';
import { errorHandler, unknownRoute } from './middleware/errors.js';
import { appointmentRoutes } from './modules/appointments/appointments.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { doctorRoutes } from './modules/doctors/doctors.routes.js';
import { noteRoutes } from './modules/notes/notes.routes.js';
import { patientRoutes } from './modules/patients/patients.routes.js';
import { reportRoutes } from './modules/reports/reports.routes.js';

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

  app.use(docsRoutes);

  // Responses can hold medical data, so browsers and proxies must not keep copies.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/doctors', doctorRoutes);
  app.use('/api/patients', patientRoutes);
  app.use('/api/appointments/:appointmentId/notes', noteRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/reports', reportRoutes);

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
