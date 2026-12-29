import { z } from 'zod';
import { ApiError } from '../errors.js';

// zod's own wording for a missing value is "expected string, received undefined".
z.config({ customError: (issue) => (issue.input === undefined ? 'is required' : undefined) });

/** An id in a URL. Limited to ten digits, the most a MySQL INT can hold. */
export const idParam = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'must be a positive whole number')
  .transform(Number);

/**
 * Checks parts of the request against zod schemas, for example `validate({ body: schema })`.
 * The cleaned values go into `req.valid`. Problems in every part are reported together.
 */
export const validate = (schemas) => (req, res, next) => {
  const valid = {};
  const details = [];

  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) {
      valid[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        details.push({ field: issue.path.join('.') || part, message: issue.message });
      }
    }
  }

  if (details.length > 0) throw new ApiError(400, 'Some of the values sent are not valid', details);
  req.valid = { ...req.valid, ...valid };
  next();
};
