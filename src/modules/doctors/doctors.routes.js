import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { searchDoctors } from './doctors.service.js';

const searchQuery = z.object({ specialization: z.string().trim().max(100).optional() });

export const doctorRoutes = Router();

doctorRoutes.get('/', authenticate, validate({ query: searchQuery }), async (req, res) => {
  res.json({ data: await searchDoctors(req.valid.query.specialization) });
});
