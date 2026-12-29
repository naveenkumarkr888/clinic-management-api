import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';
import { migrate } from './migrate.js';

const applied = await migrate();
console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'The database is up to date');

const server = createApp().listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Clinic API listening on port ${config.port}`);
});

/** Lets running requests finish before the process ends. */
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => pool.end());
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
