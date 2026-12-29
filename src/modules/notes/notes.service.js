import { pool } from '../../db.js';
import { conflict, forbidden } from '../../errors.js';
import { findAppointment } from '../appointments/appointments.service.js';
import { requireAccessToPatient } from '../patients/patients.service.js';

async function selectNotes(appointment) {
  const [notes] = await pool.execute(
    `SELECT id, note, created_at AS createdAt
     FROM doctor_notes
     WHERE appointment_id = ?
     ORDER BY id`,
    [appointment.id],
  );
  const doctor = { id: appointment.doctor_id, name: appointment.doctor_name };
  return notes.map((note) => ({ ...note, appointmentId: appointment.id, doctor }));
}

export async function addNote(doctorId, appointmentId, note) {
  const appointment = await findAppointment(appointmentId);
  if (appointment.doctor_id !== doctorId) {
    throw forbidden('Only the doctor assigned to this appointment can add notes');
  }
  if (!['ACCEPTED', 'COMPLETED'].includes(appointment.status)) {
    throw conflict(`Notes need an accepted or completed appointment. This one is ${appointment.status}`);
  }

  const [{ insertId }] = await pool.execute(
    'INSERT INTO doctor_notes (appointment_id, note) VALUES (?, ?)',
    [appointmentId, note],
  );
  const notes = await selectNotes(appointment);
  return notes.find((saved) => saved.id === insertId);
}

export async function listNotes(user, appointmentId) {
  const appointment = await findAppointment(appointmentId);
  await requireAccessToPatient(user, appointment.patient_id);
  return selectNotes(appointment);
}
