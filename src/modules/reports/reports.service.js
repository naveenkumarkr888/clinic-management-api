import { pool, withTransaction } from '../../db.js';
import { forbidden, notFound } from '../../errors.js';
import { deleteFile, saveFile } from '../../storage.js';
import { requireAccessToPatient } from '../patients/patients.service.js';

const SELECT_REPORTS = `
  SELECT id, title, original_name AS fileName, mime_type AS mimeType, size_bytes AS sizeBytes,
         created_at AS uploadedAt
  FROM medical_reports`;

export async function addReport(patientId, title, file) {
  const storedName = await saveFile(file.buffer, file.extension);
  let reportId;
  try {
    const [result] = await pool.execute(
      `INSERT INTO medical_reports (patient_id, title, original_name, stored_name, mime_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      // A very long file name keeps its end, which has the extension.
      [patientId, title, file.originalname.slice(-255), storedName, file.mimetype, file.size],
    );
    reportId = result.insertId;
  } catch (error) {
    await deleteFile(storedName);
    throw error;
  }
  const [[report]] = await pool.execute(`${SELECT_REPORTS} WHERE id = ?`, [reportId]);
  return report;
}

export async function listReports(patientId) {
  const [reports] = await pool.execute(`${SELECT_REPORTS} WHERE patient_id = ? ORDER BY id DESC`, [
    patientId,
  ]);
  return reports;
}

/** Returns the stored file's name and its original one, if the user is allowed to have it. */
export async function getReportFile(user, reportId) {
  const [[report]] = await pool.execute(
    'SELECT patient_id, stored_name, original_name FROM medical_reports WHERE id = ?',
    [reportId],
  );
  if (!report) throw notFound('Report not found');
  await requireAccessToPatient(user, report.patient_id);
  return { storedName: report.stored_name, fileName: report.original_name };
}

export async function deleteReport(patientId, reportId) {
  await withTransaction(async (connection) => {
    const [[report]] = await connection.execute(
      'SELECT patient_id, stored_name FROM medical_reports WHERE id = ? FOR UPDATE',
      [reportId],
    );
    if (!report) throw notFound('Report not found');
    if (report.patient_id !== patientId) throw forbidden('This belongs to another patient');

    await connection.execute('DELETE FROM medical_reports WHERE id = ?', [reportId]);
    // Last, so if the file can't be deleted the record comes back and the patient can try again.
    await deleteFile(report.stored_name);
  });
}
