import assert from 'node:assert/strict';
import { test } from 'node:test';
import { as, createUser } from './helpers.js';

test('a new patient has an empty health profile', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await as(patient).get('/api/patients/me/profile').expect(200);
  assert.deepEqual(
    { ...body.data, updatedAt: undefined },
    {
      id: patient.id,
      name: patient.name,
      email: patient.email,
      dateOfBirth: null,
      bloodGroup: null,
      allergies: null,
      updatedAt: undefined,
    },
  );
});

test('a patient can update some fields and keep the others', async () => {
  const patient = await createUser('PATIENT');
  const update = (changes) => as(patient).patch('/api/patients/me/profile').send(changes);

  await update({ dateOfBirth: '1995-02-28', bloodGroup: 'O-', allergies: 'Penicillin' }).expect(200);
  await update({ allergies: 'Penicillin, peanuts' }).expect(200);
  const { body } = await update({ bloodGroup: null }).expect(200);

  assert.equal(body.data.dateOfBirth, '1995-02-28');
  assert.equal(body.data.bloodGroup, null);
  assert.equal(body.data.allergies, 'Penicillin, peanuts');
});

test('impossible values are refused', async () => {
  const patient = await createUser('PATIENT');
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const changes of [
    { dateOfBirth: tomorrow },
    { dateOfBirth: '2023-02-30' },
    { dateOfBirth: '28/02/1995' },
    { bloodGroup: 'C+' },
    { allergies: 'x'.repeat(1001) },
    { unknownField: 'value' },
    {},
  ]) {
    const response = await as(patient).patch('/api/patients/me/profile').send(changes);
    assert.equal(response.status, 400, JSON.stringify(changes).slice(0, 60));
  }
});

test('a doctor has no health profile of their own', async () => {
  const doctor = await createUser('DOCTOR');
  await as(doctor).get('/api/patients/me/profile').expect(403);
  await as(doctor).patch('/api/patients/me/profile').send({ allergies: 'None' }).expect(403);
});
