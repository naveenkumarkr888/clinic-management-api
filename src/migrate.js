import { readdir, readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from './config.js';

const MIGRATIONS = new URL('../database/migrations/', import.meta.url);
const NOT_READY = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'PROTOCOL_CONNECTION_LOST',
]);

/** Connects to MySQL, retrying for up to a minute because it can start more slowly than the API. */
async function connect() {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      return await mysql.createConnection({ ...config.db, multipleStatements: true });
    } catch (error) {
      if (!NOT_READY.has(error.code) || Date.now() > deadline) throw error;
      console.log(`Waiting for the database (${error.code})`);
      await wait(2000);
    }
  }
}

/** Runs each new file in database/migrations once, in name order. Returns the names it ran. */
export async function migrate() {
  const connection = await connect();
  try {
    // If several servers start together, only one migrates at a time.
    const [[lock]] = await connection.query(
      "SELECT GET_LOCK(CONCAT(DATABASE(), '.migrations'), 60) AS acquired",
    );
    if (lock.acquired !== 1) throw new Error('Another migration is still running');

    await connection.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        name       VARCHAR(255) NOT NULL,
        applied_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (name)
      )`,
    );
    const [rows] = await connection.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
    const pending = files.filter((name) => !done.has(name));

    for (const name of pending) {
      await connection.query(await readFile(new URL(name, MIGRATIONS), 'utf8'));
      await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
    }
    return pending;
  } finally {
    // Closing the connection also releases the lock.
    await connection.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const applied = await migrate();
  console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'The database is up to date');
}
