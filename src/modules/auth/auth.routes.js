import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { ApiError } from '../../errors.js';
import { validate } from '../../middleware/validate.js';
import { login, register } from './auth.service.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('must be a valid email address'));

const account = {
  name: z.string().trim().min(1, 'is required').max(100),
  email,
  password: z
    .string()
    .min(8, 'must be at least 8 characters')
    // bcrypt ignores everything after 72 bytes.
    .refine((value) => Buffer.byteLength(value) <= 72, 'must be at most 72 bytes'),
};

const registerBody = z.discriminatedUnion(
  'role',
  [
    z.object({ ...account, role: z.literal('PATIENT') }),
    z.object({
      ...account,
      role: z.literal('DOCTOR'),
      specialization: z.string().trim().min(2, 'must be at least 2 characters').max(100),
    }),
  ],
  { error: 'must be PATIENT or DOCTOR' },
);

const loginBody = z.object({ email, password: z.string().min(1, 'is required') });

// Slows down password guessing. Successful logins don't count towards the limit.
const limitFailedLogins = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) => next(new ApiError(429, 'Too many failed logins. Try again in 15 minutes')),
});

export const authRoutes = Router();

authRoutes.post('/register', validate({ body: registerBody }), async (req, res) => {
  res.status(201).json({ data: await register(req.valid.body) });
});

authRoutes.post('/login', limitFailedLogins, validate({ body: loginBody }), async (req, res) => {
  res.json({ data: await login(req.valid.body) });
});
