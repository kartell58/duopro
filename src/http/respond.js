import { HttpError } from './errors.js';

export function json(res, status, value, headers = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

export function ok(res, data) {
  json(res, 200, { ok: true, data });
}

export function fail(res, error, fallbackStatus = 500) {
  const status = error instanceof HttpError ? error.status : fallbackStatus;
  const code = error instanceof HttpError ? error.code : 'internal_error';
  const message =
    error instanceof HttpError ? error.message : 'unexpected internal error';

  const headers = {};
  if (error instanceof HttpError && error.details?.retryAfter) {
    headers['retry-after'] = String(error.details.retryAfter);
  }

  json(
    res,
    status,
    { ok: false, error: { code, message, status } },
    headers,
  );
}

export function text(res, status, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}
