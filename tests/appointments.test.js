import assert from 'node:assert/strict';
import { test } from 'node:test';
import { as, changeStatus, createAppointment, createUser, requestAppointment } from './helpers.js';

const HOUR = 60 * 60 * 1000;
const fromNow = (ms) => new Date(Date.now() + ms).toISOString();

test('a patient can request an appointment', async () => {
  const patient = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR', { name: 'Dr Iyer', specialization: 'Neurology' });
  // 10:00 in UTC, sent as 15:30 in India.
  const day = fromNow(30 * 24 * HOUR).slice(0, 10);
  const { body } = await as(patient)
    .post('/api/appointments')
    .send({ doctorId: doctor.id, appointmentDate: `${day}T15:30:00+05:30`, reason: 'Headaches' })
    .expect(201);

  assert.equal(body.data.status, 'REQUESTED');
  assert.equal(body.data.appointmentDate, `${day}T10:00:00.000Z`);
  assert.equal(body.data.reason, 'Headaches');
  assert.deepEqual(body.data.patient, { id: patient.id, name: patient.name });
  assert.deepEqual(body.data.doctor, { id: doctor.id, name: 'Dr Iyer', specialization: 'Neurology' });
});

test('an appointment needs a real doctor, a future date and a reason', async () => {
  const patient = await createUser('PATIENT');
  const doctor = await createUser('DOCTOR');
  const valid = { doctorId: doctor.id, appointmentDate: fromNow(HOUR), reason: 'Check-up' };

  for (const [changes, expected] of [
    [{ appointmentDate: fromNow(-HOUR) }, 400],
    [{ appointmentDate: fromNow(3 * 365 * 24 * HOUR) }, 400],
    [{ appointmentDate: 'tomorrow' }, 400],
    [{ appointmentDate: undefined }, 400],
    [{ reason: '  ' }, 400],
    [{ reason: 'x'.repeat(501) }, 400],
    [{ doctorId: 'abc' }, 400],
    [{ doctorId: 4_000_000_000 }, 404],
    [{ doctorId: patient.id }, 404],
  ]) {
    const response = await as(patient).post('/api/appointments').send({ ...valid, ...changes });
    assert.equal(response.status, expected, JSON.stringify(changes).slice(0, 60));
  }
});

test('a doctor cannot request an appointment', async () => {
  const doctor = await createUser('DOCTOR');
  await as(doctor)
    .post('/api/appointments')
    .send({ doctorId: doctor.id, appointmentDate: fromNow(HOUR), reason: 'Check-up' })
    .expect(403);
});

test('everyone sees only their own appointments, soonest first', async () => {
  const [patient, otherPatient] = [await createUser('PATIENT'), await createUser('PATIENT')];
  const [doctor, otherDoctor] = [await createUser('DOCTOR'), await createUser('DOCTOR')];
  const later = await requestAppointment(patient, doctor, { appointmentDate: fromNow(48 * HOUR) });
  const sooner = await requestAppointment(patient, otherDoctor, { appointmentDate: fromNow(24 * HOUR) });
  const others = await requestAppointment(otherPatient, doctor, { appointmentDate: fromNow(36 * HOUR) });

  const list = async (user) => {
    const { body } = await as(user).get('/api/appointments').expect(200);
    return body.data.map((appointment) => appointment.id);
  };
  assert.deepEqual(await list(patient), [sooner.id, later.id]);
  assert.deepEqual(await list(otherPatient), [others.id]);
  assert.deepEqual(await list(doctor), [others.id, later.id]);
  assert.deepEqual(await list(otherDoctor), [sooner.id]);
});

test('the list can be filtered by status', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  await createAppointment(patient, doctor, 'REJECTED');
  const accepted = await createAppointment(patient, doctor, 'ACCEPTED');

  const { body } = await as(doctor).get('/api/appointments?status=ACCEPTED').expect(200);
  assert.deepEqual(body.data.map((appointment) => appointment.id), [accepted.id]);
  await as(doctor).get('/api/appointments?status=LOST').expect(400);
});

test('the assigned doctor can accept or reject a request', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  for (const status of ['ACCEPTED', 'REJECTED']) {
    const appointment = await requestAppointment(patient, doctor);
    const { body } = await changeStatus(doctor, appointment, status).expect(200);
    assert.equal(body.data.status, status);
  }
});

test('nobody else can change a status', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await requestAppointment(patient, doctor);
  await changeStatus(patient, appointment, 'ACCEPTED').expect(403);
  await changeStatus(await createUser('DOCTOR'), appointment, 'ACCEPTED').expect(403);

  const { body } = await as(patient).get('/api/appointments').expect(200);
  assert.equal(body.data[0].status, 'REQUESTED');
});

test('every status change that is not allowed is refused', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  for (const [from, to] of [
    ['REQUESTED', 'COMPLETED'],
    ['ACCEPTED', 'ACCEPTED'],
    ['ACCEPTED', 'REJECTED'],
    ['REJECTED', 'ACCEPTED'],
    ['REJECTED', 'REJECTED'],
    ['REJECTED', 'COMPLETED'],
    ['COMPLETED', 'ACCEPTED'],
    ['COMPLETED', 'REJECTED'],
    ['COMPLETED', 'COMPLETED'],
  ]) {
    const appointment = await createAppointment(patient, doctor, from);
    const response = await changeStatus(doctor, appointment, to);
    assert.equal(response.status, 409, `${from} to ${to}`);
  }
});

test('a status can never be set back to REQUESTED, and unknown appointments return 404', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  await changeStatus(doctor, appointment, 'REQUESTED').expect(400);
  await changeStatus(doctor, { id: 4_000_000_000 }, 'ACCEPTED').expect(404);
});

test('when accept and reject arrive together, exactly one wins', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  for (let round = 0; round < 10; round += 1) {
    const appointment = await requestAppointment(patient, doctor);
    const responses = await Promise.all([
      changeStatus(doctor, appointment, 'ACCEPTED'),
      changeStatus(doctor, appointment, 'REJECTED'),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  }
});
