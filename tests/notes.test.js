import assert from 'node:assert/strict';
import { test } from 'node:test';
import { as, changeStatus, createAppointment, createUser, requestAppointment } from './helpers.js';

const notesUrl = (appointment) => `/api/appointments/${appointment.id}/notes`;
const addNote = (user, appointment, note = 'Rest for a week') =>
  as(user).post(notesUrl(appointment)).send({ note });

test('an appointment can be completed only after the doctor adds a note', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await requestAppointment(patient, doctor);
  await changeStatus(doctor, appointment, 'ACCEPTED').expect(200);

  const refused = await changeStatus(doctor, appointment, 'COMPLETED').expect(409);
  assert.match(refused.body.error.message, /Add your notes/);

  await addNote(doctor, appointment).expect(201);
  const { body } = await changeStatus(doctor, appointment, 'COMPLETED').expect(200);
  assert.equal(body.data.status, 'COMPLETED');
});

test('the doctor and the patient can both read the notes', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  const first = await addNote(doctor, appointment, 'Blood pressure is normal').expect(201);
  const second = await addNote(doctor, appointment, 'Come back in a month').expect(201);

  assert.equal(first.body.data.note, 'Blood pressure is normal');
  assert.equal(first.body.data.appointmentId, appointment.id);
  assert.deepEqual(first.body.data.doctor, { id: doctor.id, name: doctor.name });
  for (const reader of [patient, doctor]) {
    const { body } = await as(reader).get(notesUrl(appointment)).expect(200);
    assert.deepEqual(body.data, [first.body.data, second.body.data]);
  }
});

test('notes can be read by another doctor only once they have access to the patient', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  await addNote(doctor, appointment).expect(201);

  const secondDoctor = await createUser('DOCTOR');
  const request = await requestAppointment(patient, secondDoctor);
  await as(secondDoctor).get(notesUrl(appointment)).expect(403);
  await changeStatus(secondDoctor, request, 'ACCEPTED').expect(200);
  await as(secondDoctor).get(notesUrl(appointment)).expect(200);
});

test('another patient cannot read the notes', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  await as(await createUser('PATIENT')).get(notesUrl(appointment)).expect(403);
});

test('only the assigned doctor can add a note', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  await addNote(patient, appointment).expect(403);

  const secondDoctor = await createUser('DOCTOR');
  await createAppointment(patient, secondDoctor, 'ACCEPTED');
  await addNote(secondDoctor, appointment).expect(403);
});

test('notes need an accepted or completed appointment', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  for (const [status, expected] of [
    ['REQUESTED', 409],
    ['REJECTED', 409],
    ['ACCEPTED', 201],
    ['COMPLETED', 201],
  ]) {
    const appointment = await createAppointment(patient, doctor, status);
    assert.equal((await addNote(doctor, appointment)).status, expected, status);
  }
});

test('an empty or oversized note is refused', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  for (const note of ['   ', 'x'.repeat(5001), 42]) {
    assert.equal((await addNote(doctor, appointment, note)).status, 400);
  }
});

test('nobody can edit or delete a note', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'ACCEPTED');
  const { body } = await addNote(doctor, appointment).expect(201);

  for (const user of [patient, doctor]) {
    for (const url of [notesUrl(appointment), `${notesUrl(appointment)}/${body.data.id}`]) {
      await as(user).patch(url).send({ note: 'Changed' }).expect(404);
      await as(user).delete(url).expect(404);
    }
  }
  const notes = await as(patient).get(notesUrl(appointment)).expect(200);
  assert.equal(notes.body.data[0].note, 'Rest for a week');
});
