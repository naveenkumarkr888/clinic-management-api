import { pool } from '../../db.js';
import { emailDoctorAboutRequest, emailPatientAboutDecision } from '../../email.js';
import { conflict, forbidden, notFound } from '../../errors.js';

const SELECT_APPOINTMENTS = `
  SELECT a.id, a.appointment_date, a.reason, a.status, a.created_at, a.updated_at,
         a.patient_id, patient.name AS patient_name, patient.email AS patient_email,
         a.doctor_id, doctor.name AS doctor_name, doctor.email AS doctor_email, d.specialization
  FROM appointments a
  JOIN users patient ON patient.id = a.patient_id
  JOIN users doctor ON doctor.id = a.doctor_id
  JOIN doctor_profiles d ON d.user_id = a.doctor_id`;

// The status an appointment must have before it can move to each new one.
const PREVIOUS_STATUS = {
  ACCEPTED: 'REQUESTED',
  REJECTED: 'REQUESTED',
  COMPLETED: 'ACCEPTED',
};

/** What the API returns. Email addresses are left out, because they are only for notifications. */
const toResponse = (row) => ({
  id: row.id,
  appointmentDate: row.appointment_date,
  reason: row.reason,
  status: row.status,
  patient: { id: row.patient_id, name: row.patient_name },
  doctor: { id: row.doctor_id, name: row.doctor_name, specialization: row.specialization },
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export async function findAppointment(appointmentId) {
  const [[appointment]] = await pool.execute(`${SELECT_APPOINTMENTS} WHERE a.id = ?`, [appointmentId]);
  if (!appointment) throw notFound('Appointment not found');
  return appointment;
}

async function hasNotes(appointmentId) {
  const [notes] = await pool.execute('SELECT 1 FROM doctor_notes WHERE appointment_id = ? LIMIT 1', [
    appointmentId,
  ]);
  return notes.length > 0;
}

export async function requestAppointment(patientId, { doctorId, appointmentDate, reason }) {
  const [doctors] = await pool.execute('SELECT 1 FROM doctor_profiles WHERE user_id = ?', [doctorId]);
  if (doctors.length === 0) throw notFound('Doctor not found');

  const [{ insertId }] = await pool.execute(
    'INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason) VALUES (?, ?, ?, ?)',
    [patientId, doctorId, appointmentDate, reason],
  );
  const appointment = await findAppointment(insertId);
  emailDoctorAboutRequest(appointment);
  return toResponse(appointment);
}

export async function listAppointments(user, status) {
  const owner = user.role === 'DOCTOR' ? 'a.doctor_id' : 'a.patient_id';
  const [appointments] = await pool.execute(
    `${SELECT_APPOINTMENTS}
     WHERE ${owner} = ? ${status ? 'AND a.status = ?' : ''}
     ORDER BY a.appointment_date, a.id`,
    status ? [user.id, status] : [user.id],
  );
  return appointments.map(toResponse);
}

export async function changeStatus(doctorId, appointmentId, status) {
  const appointment = await findAppointment(appointmentId);
  if (appointment.doctor_id !== doctorId) {
    throw forbidden('Only the doctor assigned to this appointment can change its status');
  }
  const previous = PREVIOUS_STATUS[status];
  if (appointment.status !== previous) {
    throw conflict(`Only a ${previous} appointment can become ${status}. This one is ${appointment.status}`);
  }

  if (status === 'COMPLETED' && !(await hasNotes(appointmentId))) {
    throw conflict('Add your notes before marking this appointment COMPLETED');
  }

  // The status is checked again here, so if two requests arrive together only one succeeds.
  const [result] = await pool.execute('UPDATE appointments SET status = ? WHERE id = ? AND status = ?', [
    status,
    appointmentId,
    previous,
  ]);
  if (result.affectedRows === 0) throw conflict('The status was changed by another request');

  const updated = await findAppointment(appointmentId);
  if (status !== 'COMPLETED') emailPatientAboutDecision(updated);
  return toResponse(updated);
}
