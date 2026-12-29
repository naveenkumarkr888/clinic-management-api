import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { api, createUser, pool } from './helpers.js';

const newPatient = (changes = {}) => ({
  role: 'PATIENT',
  name: 'Meera Nair',
  email: `${randomUUID()}@example.com`,
  password: 'a-good-password',
  ...changes,
});

const fieldsWithErrors = (response) => response.body.error.details.map((detail) => detail.field);

test('a patient can register', async () => {
  const patient = newPatient();
  const { body } = await api.post('/api/auth/register').send(patient).expect(201);
  assert.deepEqual(body.data, {
    id: body.data.id,
    name: 'Meera Nair',
    email: patient.email,
    role: 'PATIENT',
  });
});

test('a doctor registers with a specialization', async () => {
  const doctor = newPatient({ role: 'DOCTOR', specialization: 'Dermatology' });
  const { body } = await api.post('/api/auth/register').send(doctor).expect(201);
  assert.equal(body.data.role, 'DOCTOR');
  assert.equal(body.data.specialization, 'Dermatology');
});

test('a doctor without a specialization is refused', async () => {
  const response = await api.post('/api/auth/register').send(newPatient({ role: 'DOCTOR' })).expect(400);
  assert.deepEqual(response.body.error.details, [{ field: 'specialization', message: 'is required' }]);
});

test('registration checks every field', async () => {
  const missing = await api.post('/api/auth/register').send({ role: 'PATIENT' }).expect(400);
  assert.deepEqual(fieldsWithErrors(missing).sort(), ['email', 'name', 'password']);

  for (const [field, value] of [
    ['role', 'ADMIN'],
    ['role', undefined],
    ['email', 'not-an-email'],
    ['password', 'short'],
    ['password', 'x'.repeat(73)],
    ['name', '   '],
  ]) {
    const response = await api.post('/api/auth/register').send(newPatient({ [field]: value })).expect(400);
    assert.deepEqual(fieldsWithErrors(response), [field], `${field} = ${value}`);
  }
});

test('an email address can only be registered once, whatever its letter case', async () => {
  const patient = newPatient();
  await api.post('/api/auth/register').send(patient).expect(201);
  const response = await api
    .post('/api/auth/register')
    .send({ ...patient, email: patient.email.toUpperCase() })
    .expect(409);
  assert.equal(response.body.error.message, 'This email address is already registered');
});

test('passwords are stored as bcrypt hashes', async () => {
  const user = await createUser('PATIENT');
  const [[row]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [user.id]);
  assert.match(row.password_hash, /^\$2[aby]\$/);
});

test('logging in returns a token and never the password', async () => {
  const patient = newPatient();
  await api.post('/api/auth/register').send(patient);
  const { body } = await api
    .post('/api/auth/login')
    .send({ email: ` ${patient.email.toUpperCase()} `, password: patient.password })
    .expect(200);
  assert.ok(body.data.token);
  assert.deepEqual(Object.keys(body.data.user).sort(), ['email', 'id', 'name', 'role']);
});

test('a wrong password and an unknown email get the same answer', async () => {
  const user = await createUser('PATIENT');
  const wrongPassword = await api.post('/api/auth/login').send({ email: user.email, password: 'wrong-password' });
  const unknownEmail = await api
    .post('/api/auth/login')
    .send({ email: `${randomUUID()}@example.com`, password: 'wrong-password' });
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(wrongPassword.body, unknownEmail.body);
});

test('a request that is not valid JSON gets a clear 400', async () => {
  const response = await api
    .post('/api/auth/login')
    .set('Content-Type', 'application/json')
    .send('{"email": ')
    .expect(400);
  assert.equal(response.body.error.message, 'The request body is not valid JSON');
});
