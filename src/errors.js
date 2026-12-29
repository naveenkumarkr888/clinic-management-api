/** An error the client is allowed to see. Anything else becomes a plain 500 response. */
export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const unauthorized = (message) => new ApiError(401, message);
export const forbidden = (message) => new ApiError(403, message);
export const notFound = (message) => new ApiError(404, message);
export const conflict = (message) => new ApiError(409, message);
