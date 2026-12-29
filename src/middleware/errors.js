import { ApiError, notFound } from '../errors.js';

function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (error.type === 'entity.parse.failed') {
    return new ApiError(400, 'The request body is not valid JSON');
  }
  // Other request problems that Express finds, such as a body that is too large.
  if (error.status >= 400 && error.status < 500) return new ApiError(error.status, error.message);
  return new ApiError(500, 'Something went wrong on the server');
}

export function unknownRoute(req) {
  throw notFound(`${req.method} ${req.path} does not exist`);
}

export function errorHandler(error, req, res, next) {
  // Part of the response has already gone out, so all Express can do is close the connection.
  if (res.headersSent) return next(error);

  const { status, message, details } = toApiError(error);
  if (status === 500) console.error(`${req.method} ${req.path} failed:`, error);
  res.status(status).json({ error: { message, details } });
}
