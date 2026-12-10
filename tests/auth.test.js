import test from 'node:test';
import assert from 'node:assert/strict';

import { bearerToken, decodeBase64Url, decodeJwt, subjectFromJwt } from '../src/shared/auth.js';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const makeJwt = (payload) => `eyJhbGciOiJIUzI1NiJ9.${encode(payload)}.signature`;

test('decodeBase64Url handles url-safe alphabet and missing padding', () => {
  const value = { hello: 'world', n: 7 };
  const encoded = Buffer.from(JSON.stringify(value)).toString('base64url');
  assert.deepEqual(JSON.parse(decodeBase64Url(encoded)), value);
});

test('decodeJwt returns the payload of a three-segment token', () => {
  const payload = decodeJwt(makeJwt({ sub: '42', exp: 1 }));
  assert.equal(payload.sub, '42');
  assert.equal(payload.exp, 1);
});

test('subjectFromJwt stringifies numeric subjects', () => {
  assert.equal(subjectFromJwt(makeJwt({ sub: 1234 })), '1234');
});

test('decodeJwt rejects malformed tokens', () => {
  assert.throws(() => decodeJwt(''), /non-empty/);
  assert.throws(() => decodeJwt('a.b'), /three segments/);
  assert.throws(() => decodeJwt('a.!!!.c'), /valid json/);
});

test('subjectFromJwt rejects tokens without a subject', () => {
  assert.throws(() => subjectFromJwt(makeJwt({ name: 'x' })), /no subject/);
});

test('bearerToken extracts only bearer credentials', () => {
  assert.equal(bearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(bearerToken('bearer   token  '), 'token');
  assert.equal(bearerToken('Basic abc'), null);
  assert.equal(bearerToken(undefined), null);
});
