import assert from 'node:assert/strict';
import { test } from 'node:test';
import { as, createAppointment, createUser } from './helpers.js';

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

test('a doctor can see a profile only with an accepted or completed appointment', async () => {
  const patient = await createUser('PATIENT');
  await as(patient).patch('/api/patients/me/profile').send({ bloodGroup: 'AB+' }).expect(200);
  const url = `/api/patients/${patient.id}/profile`;

  await as(await createUser('DOCTOR')).get(url).expect(403);
  for (const [status, expected] of [
    ['REQUESTED', 403],
    ['REJECTED', 403],
    ['ACCEPTED', 200],
    ['COMPLETED', 200],
  ]) {
    const doctor = await createUser('DOCTOR');
    await createAppointment(patient, doctor, status);
    const response = await as(doctor).get(url);
    assert.equal(response.status, expected, status);
    if (expected === 200) assert.equal(response.body.data.bloodGroup, 'AB+');
  }
});

test('an appointment with one patient gives no access to another', async () => {
  const doctor = await createUser('DOCTOR');
  await createAppointment(await createUser('PATIENT'), doctor, 'ACCEPTED');
  const other = await createUser('PATIENT');
  await as(doctor).get(`/api/patients/${other.id}/profile`).expect(403);
});

test('a patient cannot open a profile by id, and bad ids are refused', async () => {
  const patient = await createUser('PATIENT');
  const other = await createUser('PATIENT');
  await as(patient).get(`/api/patients/${other.id}/profile`).expect(403);

  const doctor = await createUser('DOCTOR');
  await as(doctor).get('/api/patients/abc/profile').expect(400);
  await as(doctor).get('/api/patients/4000000000/profile').expect(403);
});
