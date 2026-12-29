import { pool } from '../../db.js';

/** Finds doctors whose specialization contains the text, ignoring case. No text returns every doctor. */
export async function searchDoctors(specialization = '') {
  // % and _ are wildcards in LIKE, so they are escaped to match only themselves.
  const pattern = `%${specialization.replace(/[\\%_]/g, '\\$&')}%`;
  const [doctors] = await pool.execute(
    `SELECT u.id, u.name, d.specialization
     FROM doctor_profiles d
     JOIN users u ON u.id = d.user_id
     WHERE d.specialization LIKE ?
     ORDER BY u.name, u.id`,
    [pattern],
  );
  return doctors;
}
