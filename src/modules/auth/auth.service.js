import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config.js';
import { pool, withTransaction } from '../../db.js';
import { conflict, unauthorized } from '../../errors.js';

// Compared when the email is unknown, so a login attempt doesn't reveal which emails exist
// by answering faster.
const unusedHash = await bcrypt.hash(randomUUID(), config.bcryptRounds);

export async function register({ name, email, password, role, specialization }) {
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  try {
    return await withTransaction(async (connection) => {
      const [{ insertId: id }] = await connection.execute(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, passwordHash, role],
      );
      if (role === 'DOCTOR') {
        await connection.execute(
          'INSERT INTO doctor_profiles (user_id, specialization) VALUES (?, ?)',
          [id, specialization],
        );
      } else {
        await connection.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [id]);
      }
      return { id, name, email, role, specialization };
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw conflict('This email address is already registered');
    throw error;
  }
}

export async function login({ email, password }) {
  const [[user]] = await pool.execute(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = ?',
    [email],
  );
  const passwordMatches = await bcrypt.compare(password, user?.password_hash ?? unusedHash);
  if (!user || !passwordMatches) throw unauthorized('The email or password is wrong');

  const token = jwt.sign({ role: user.role }, config.jwt.secret, {
    subject: String(user.id),
    expiresIn: config.jwt.expiresIn,
  });
  return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
}
