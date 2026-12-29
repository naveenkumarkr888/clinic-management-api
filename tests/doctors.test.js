import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import { api, as, createUser } from './helpers.js';

test('doctors can be found by part of their specialization, in any letter case', async () => {
  const unique = randomUUID();
  const doctor = await createUser('DOCTOR', { name: 'Dr Sen', specialization: `Pediatric Cardiology ${unique}` });
  await createUser('DOCTOR', { specialization: `Dermatology ${unique}` });
  const patient = await createUser('PATIENT');

  const response = await as(patient)
    .get('/api/doctors')
    .query({ specialization: `CARDIOLOGY ${unique}` })
    .expect(200);
  assert.deepEqual(response.body.data, [
    { id: doctor.id, name: 'Dr Sen', specialization: `Pediatric Cardiology ${unique}` },
  ]);
});

test('without a search text every doctor is listed, and no patients', async () => {
  const doctor = await createUser('DOCTOR');
  const patient = await createUser('PATIENT');
  const { body } = await as(patient).get('/api/doctors').expect(200);
  const ids = body.data.map((found) => found.id);
  assert.ok(ids.includes(doctor.id));
  assert.ok(!ids.includes(patient.id));
});

test('% and _ in a search are plain characters, not wildcards', async () => {
  await createUser('DOCTOR');
  const patient = await createUser('PATIENT');
  for (const specialization of ['%', 'Card_ology']) {
    const { body } = await as(patient).get('/api/doctors').query({ specialization }).expect(200);
    assert.deepEqual(body.data, [], specialization);
  }
});

test('a request without a valid token is refused', async () => {
  const payload = { role: 'DOCTOR' };
  const options = { subject: '1', expiresIn: '1h' };
  const tokens = {
    missing: undefined,
    malformed: 'not-a-token',
    'signed with another secret': jwt.sign(payload, 'some-other-secret', options),
    expired: jwt.sign(payload, process.env.JWT_SECRET, { ...options, expiresIn: '-1s' }),
    unsigned: jwt.sign(payload, null, { ...options, algorithm: 'none' }),
  };
  for (const [name, token] of Object.entries(tokens)) {
    const request = api.get('/api/doctors');
    if (token) request.set('Authorization', `Bearer ${token}`);
    assert.equal((await request).status, 401, name);
  }
});
