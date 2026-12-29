import { pool } from '../../db.js';
import { forbidden, notFound } from '../../errors.js';

const COLUMNS = {
  dateOfBirth: 'date_of_birth',
  bloodGroup: 'blood_group',
  allergies: 'allergies',
};

/**
 * The one rule for who can see a patient's data. Patients see their own. Doctors need an accepted
 * or completed appointment with the patient. An unknown patient gets the same answer, so ids
 * can't be probed.
 */
export async function requireAccessToPatient(user, patientId) {
  if (user.role === 'PATIENT') {
    if (user.id !== patientId) throw forbidden('This belongs to another patient');
    return;
  }
  const [appointments] = await pool.execute(
    `SELECT 1 FROM appointments
     WHERE doctor_id = ? AND patient_id = ? AND status IN ('ACCEPTED', 'COMPLETED')
     LIMIT 1`,
    [user.id, patientId],
  );
  if (appointments.length === 0) {
    throw forbidden('You need an accepted or completed appointment with this patient');
  }
}

export async function getProfile(patientId) {
  const [[profile]] = await pool.execute(
    `SELECT u.id, u.name, u.email,
            p.date_of_birth AS dateOfBirth, p.blood_group AS bloodGroup, p.allergies,
            p.updated_at AS updatedAt
     FROM patient_profiles p
     JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ?`,
    [patientId],
  );
  if (!profile) throw notFound('Patient not found');
  return profile;
}

/** `changes` holds only the fields to update, already checked by the route. */
export async function updateProfile(patientId, changes) {
  const assignments = Object.keys(changes).map((field) => `${COLUMNS[field]} = ?`);
  await pool.execute(`UPDATE patient_profiles SET ${assignments.join(', ')} WHERE user_id = ?`, [
    ...Object.values(changes),
    patientId,
  ]);
  return getProfile(patientId);
}
