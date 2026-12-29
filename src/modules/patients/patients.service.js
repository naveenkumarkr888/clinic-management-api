import { pool } from '../../db.js';
import { notFound } from '../../errors.js';

const COLUMNS = {
  dateOfBirth: 'date_of_birth',
  bloodGroup: 'blood_group',
  allergies: 'allergies',
};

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
