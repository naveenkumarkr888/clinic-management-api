import { randomBytes } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const port = z.coerce.number().int().min(1).max(65535);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: port.default(3000),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    DB_HOST: z.string().default('127.0.0.1'),
    DB_PORT: port.default(3306),
    DB_USER: z.string(),
    DB_PASSWORD: z.string().default(''),
    DB_NAME: z.string(),

    JWT_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
    JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/, 'must look like 30m, 12h or 1d').default('1d'),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

    UPLOAD_DIR: z.string().default('uploads'),

    SMTP_HOST: z.string().default('127.0.0.1'),
    SMTP_PORT: port.default(1025),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    EMAIL_FROM: z.string().default('Clinic <no-reply@clinic.example>'),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.JWT_SECRET, {
    path: ['JWT_SECRET'],
    message: 'is required in production',
  });

// An empty value such as `SMTP_USER=` counts as "not set".
const definedEnv = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
const parsed = envSchema.safeParse(definedEnv);

if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  console.error(`The configuration is not valid. Check your .env file.\n${problems.join('\n')}`);
  process.exit(1);
}

const env = parsed.data;

if (!env.JWT_SECRET) {
  console.warn('JWT_SECRET is not set. Using a temporary one, so logins end when the server restarts.');
}

export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  trustProxy: env.TRUST_PROXY,
  db: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    // MySQL's default login method needs the server's public key the first time a user logs in.
    // Asking the server for it is safe on this machine or a private network, not over the internet.
    allowPublicKeyRetrieval: true,
  },
  jwt: {
    secret: env.JWT_SECRET ?? randomBytes(32).toString('hex'),
    expiresIn: env.JWT_EXPIRES_IN,
  },
  bcryptRounds: env.BCRYPT_ROUNDS,
  uploadDir: path.resolve(env.UPLOAD_DIR),
  email: {
    from: env.EMAIL_FROM,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER,
    password: env.SMTP_PASSWORD,
  },
};
