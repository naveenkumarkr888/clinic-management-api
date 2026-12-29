import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import request from 'supertest';

export const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'clinic-uploads-'));

// Set before the app is imported, because src/config.js reads the environment once.
// The tests use their own database, so they never touch development data.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
  DB_PORT: process.env.TEST_DB_PORT ?? '3308',
  DB_USER: 'clinic',
  DB_PASSWORD: 'clinic_password',
  DB_NAME: 'clinic_test',
  JWT_SECRET: 'a-secret-that-is-only-used-by-the-tests',
  BCRYPT_ROUNDS: '4',
  UPLOAD_DIR: uploadDir,
});

const { createApp } = await import('../src/app.js');
const { migrate } = await import('../src/migrate.js');
export const { pool } = await import('../src/db.js');

await migrate();

export const api = request(createApp());

after(async () => {
  await pool.end();
  await rm(uploadDir, { recursive: true, force: true });
});

/**
 * Registers and logs in a new user. Every email is unique, so test files can run
 * at the same time against one database.
 */
export async function createUser(role, details = {}) {
  const user = {
    role,
    name: role === 'DOCTOR' ? 'Dr Asha Rao' : 'Ravi Kumar',
    email: `${randomUUID()}@example.com`,
    password: 'a-good-password',
    ...(role === 'DOCTOR' && { specialization: 'Cardiology' }),
    ...details,
  };
  await api.post('/api/auth/register').send(user).expect(201);
  const response = await api.post('/api/auth/login').send({ email: user.email, password: user.password });
  return { ...user, ...response.body.data.user, token: response.body.data.token };
}

/** Sends a request as `user`, for example `as(doctor).get('/api/appointments')`. */
export const as = (user) => {
  const send = (method) => (url) => api[method](url).auth(user.token, { type: 'bearer' });
  return { get: send('get'), post: send('post'), patch: send('patch'), delete: send('delete') };
};

const inOneWeek = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

export async function requestAppointment(patient, doctor, details = {}) {
  const { body } = await as(patient)
    .post('/api/appointments')
    .send({ doctorId: doctor.id, appointmentDate: inOneWeek(), reason: 'Chest pain', ...details })
    .expect(201);
  return body.data;
}

/** Puts an appointment straight into a status, for tests about something else. */
export async function createAppointment(patient, doctor, status) {
  const appointment = await requestAppointment(patient, doctor);
  await pool.execute('UPDATE appointments SET status = ? WHERE id = ?', [status, appointment.id]);
  return { ...appointment, status };
}

export const changeStatus = (user, appointment, status) =>
  as(user).patch(`/api/appointments/${appointment.id}/status`).send({ status });
