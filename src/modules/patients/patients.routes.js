import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { idParam, validate } from '../../middleware/validate.js';
import { listReports } from '../reports/reports.service.js';
import { getProfile, requireAccessToPatient, updateProfile } from './patients.service.js';

const today = () => new Date().toISOString().slice(0, 10);

// Each field can be left out to keep its value, or set to null to clear it.
const profileBody = z
  .object({
    dateOfBirth: z.iso
      .date('must be a real date written as YYYY-MM-DD')
      .refine((date) => date >= '1900-01-01' && date <= today(), 'must be between 1900-01-01 and today')
      .nullable(),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable(),
    allergies: z.string().trim().max(1000).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'must include dateOfBirth, bloodGroup or allergies');

const patientParams = z.object({ patientId: idParam });

export const patientRoutes = Router();

patientRoutes.use(authenticate);

patientRoutes.get('/me/profile', requireRole('PATIENT'), async (req, res) => {
  res.json({ data: await getProfile(req.user.id) });
});

patientRoutes.patch(
  '/me/profile',
  requireRole('PATIENT'),
  validate({ body: profileBody }),
  async (req, res) => {
    res.json({ data: await updateProfile(req.user.id, req.valid.body) });
  },
);

patientRoutes.get(
  '/:patientId/profile',
  requireRole('DOCTOR'),
  validate({ params: patientParams }),
  async (req, res) => {
    const { patientId } = req.valid.params;
    await requireAccessToPatient(req.user, patientId);
    res.json({ data: await getProfile(patientId) });
  },
);

patientRoutes.get(
  '/:patientId/reports',
  requireRole('DOCTOR'),
  validate({ params: patientParams }),
  async (req, res) => {
    const { patientId } = req.valid.params;
    await requireAccessToPatient(req.user, patientId);
    res.json({ data: await listReports(patientId) });
  },
);
