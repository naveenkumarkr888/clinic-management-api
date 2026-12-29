import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { idParam, validate } from '../../middleware/validate.js';
import { addNote, listNotes } from './notes.service.js';

const params = z.object({ appointmentId: idParam });
const body = z.object({ note: z.string().trim().min(1, 'is required').max(5000) });

// There are no routes to edit or delete a note, for patients or for doctors.
export const noteRoutes = Router({ mergeParams: true });

noteRoutes.use(authenticate);

noteRoutes.post('/', requireRole('DOCTOR'), validate({ params, body }), async (req, res) => {
  const { appointmentId } = req.valid.params;
  res.status(201).json({ data: await addNote(req.user.id, appointmentId, req.valid.body.note) });
});

noteRoutes.get('/', validate({ params }), async (req, res) => {
  res.json({ data: await listNotes(req.user, req.valid.params.appointmentId) });
});
