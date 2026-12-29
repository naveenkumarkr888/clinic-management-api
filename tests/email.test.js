import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeStatus, createAppointment, createUser, emailTo, inbox, requestAppointment } from './helpers.js';

test('a new request is emailed to the doctor', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  await requestAppointment(patient, doctor, { reason: 'Knee pain' });

  const email = await emailTo(doctor);
  assert.match(email.raw, /^Subject: New appointment request/m);
  assert.match(email.raw, new RegExp(`${patient.name} has requested an appointment`));
  assert.match(email.raw, /Reason: Knee pain/);
});

test('accepting and rejecting are emailed to the patient', async () => {
  for (const [status, decision] of [
    ['ACCEPTED', 'accepted'],
    ['REJECTED', 'rejected'],
  ]) {
    const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
    const appointment = await requestAppointment(patient, doctor);
    await changeStatus(doctor, appointment, status).expect(200);

    const email = await emailTo(patient);
    assert.match(email.raw, new RegExp(`^Subject: Your appointment request was ${decision}`, 'm'));
    assert.match(email.raw, new RegExp(`${doctor.name} has ${decision} your appointment request`));
  }
});

test('a status change that is refused sends nothing', async () => {
  const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];
  const appointment = await createAppointment(patient, doctor, 'REJECTED');
  await changeStatus(doctor, appointment, 'ACCEPTED').expect(409);

  // An email about the refused change would have been sent before this later one.
  const otherDoctor = await createUser('DOCTOR');
  await requestAppointment(patient, otherDoctor);
  await emailTo(otherDoctor);
  assert.equal(inbox.filter((email) => email.to.includes(patient.email)).length, 0);
});
