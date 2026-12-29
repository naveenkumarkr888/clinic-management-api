import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { idParam, validate } from '../../middleware/validate.js';
import { changeStatus, listAppointments, requestAppointment } from './appointments.service.js';

const TWO_YEARS = 2 * 365 * 24 * 60 * 60 * 1000;

const requestBody = z.object({
  doctorId: z.number().int().positive(),
  appointmentDate: z.iso
    .datetime({ offset: true, error: 'must be a date and time such as 2027-01-15T10:30:00Z' })
    .transform((value) => new Date(value))
    .refine((date) => date > new Date(), 'must be in the future')
    .refine((date) => date < new Date(Date.now() + TWO_YEARS), 'must be within the next two years'),
  reason: z.string().trim().min(3, 'must be at least 3 characters').max(500),
});

const listQuery = z.object({
  status: z.enum(['REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED']).optional(),
});

const appointmentParams = z.object({ appointmentId: idParam });
const statusBody = z.object({ status: z.enum(['ACCEPTED', 'REJECTED', 'COMPLETED']) });

export const appointmentRoutes = Router();

appointmentRoutes.use(authenticate);

appointmentRoutes.post('/', requireRole('PATIENT'), validate({ body: requestBody }), async (req, res) => {
  res.status(201).json({ data: await requestAppointment(req.user.id, req.valid.body) });
});

appointmentRoutes.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json({ data: await listAppointments(req.user, req.valid.query.status) });
});

appointmentRoutes.patch(
  '/:appointmentId/status',
  requireRole('DOCTOR'),
  validate({ params: appointmentParams, body: statusBody }),
  async (req, res) => {
    const { appointmentId } = req.valid.params;
    res.json({ data: await changeStatus(req.user.id, appointmentId, req.valid.body.status) });
  },
);
