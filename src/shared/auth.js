/**
 * JWT helpers shared by the server and the userscript.
 *
 * Duolingo's session cookie is a plain JWT; only the payload is ever read here.
 * Signatures are not verified because the token is not trusted for anything
 * beyond extracting the numeric user id that the API path needs.
 */

export function decodeBase64Url(input) {
  const normalized = String(input).replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function decodeJwt(token) {
  if (typeof token !== 'string' || token.trim() === '') {
    throw new Error('jwt must be a non-empty string');
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('jwt must have three segments');
  }
  let payload;
  try {
    payload = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    throw new Error('jwt payload is not valid json');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('jwt payload is not an object');
  }
  return payload;
}

export function subjectFromJwt(token) {
  const payload = decodeJwt(token);
  const sub = payload.sub;
  if (sub === undefined || sub === null || sub === '') {
    throw new Error('jwt has no subject');
  }
  return String(sub);
}

export function bearerToken(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}
