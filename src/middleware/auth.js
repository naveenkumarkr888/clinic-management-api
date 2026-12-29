import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { forbidden, unauthorized } from '../errors.js';

/** Requires a valid login token and puts the user's id and role in `req.user`. */
export function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme.toLowerCase() !== 'bearer' || !token) {
    throw unauthorized('Log in first, then send the token as "Authorization: Bearer <token>"');
  }
  try {
    const { sub, role } = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
    req.user = { id: Number(sub), role };
  } catch {
    throw unauthorized('The login token is not valid or has expired');
  }
  next();
}

/** Allows only one role. Use it after `authenticate`. */
export const requireRole = (role) => (req, res, next) => {
  if (req.user.role !== role) throw forbidden(`Only a ${role.toLowerCase()} can do this`);
  next();
};
