export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, code = 'bad_request', details) =>
  new HttpError(400, code, message, details);

export const unauthorized = (message = 'missing or invalid credentials') =>
  new HttpError(401, 'unauthorized', message);

export const forbidden = (message = 'forbidden') => new HttpError(403, 'forbidden', message);

export const notFound = (message = 'not found') => new HttpError(404, 'not_found', message);

export const payloadTooLarge = (message = 'request body too large') =>
  new HttpError(413, 'payload_too_large', message);

export const tooManyRequests = (message = 'rate limit exceeded', retryAfter) =>
  new HttpError(429, 'too_many_requests', message, retryAfter ? { retryAfter } : undefined);

export const badGateway = (message = 'upstream request failed') =>
  new HttpError(502, 'bad_gateway', message);
