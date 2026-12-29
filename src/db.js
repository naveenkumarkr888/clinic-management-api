import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  connectionLimit: 10,
  // Dates are stored and read as UTC. A date of birth has no time, so it stays a plain string.
  timezone: 'Z',
  dateStrings: ['DATE'],
});

// Without this, CURRENT_TIMESTAMP would follow the time zone of the machine MySQL runs on.
pool.on('connection', (connection) => connection.query("SET time_zone = '+00:00'"));

/** Runs `work` in a transaction. Any error it throws undoes all of its changes. */
export async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
