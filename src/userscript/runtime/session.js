import { buildSessionCompletion, buildSessionRequest } from '../../shared/payloads.js';

export function cookie(name) {
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

export function jwtToken() {
  const token = cookie('jwt_token');
  if (!token) throw new Error('cookie jwt_token não encontrado — faça login no Duolingo');
  return token;
}

export function subjectFromToken(token) {
  const payload = String(token).split('.')[1];
  if (!payload) throw new Error('jwt sem payload');
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const decoded = JSON.parse(atob(padded));
  if (!decoded?.sub) throw new Error('jwt sem subject');
  return String(decoded.sub);
}

export async function readJson(response, what) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* keep null */
  }
  if (!response.ok) {
    const detail = data?.message || data?.error || data?.detail || (text || '').slice(0, 160) || response.status;
    throw new Error(`${what}: ${detail}`);
  }
  return data;
}

export async function getUser(sub, fields = 'fromLanguage,learningLanguage,streak,streakData,gems,totalXp,hasPlus') {
  return readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent(fields)}`, {
      headers: { accept: 'application/json' },
    }),
    'perfil',
  );
}

export async function createAndCompleteSession(token, user, { startTime, endTime } = {}) {
  const created = await readJson(
    await fetch('/2017-06-30/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        buildSessionRequest({
          fromLanguage: user.fromLanguage,
          learningLanguage: user.learningLanguage,
        }),
      ),
    }),
    'criar sessão',
  );

  const sessionId = created?.id;
  if (!sessionId) throw new Error('criar sessão: resposta sem id');

  const completed = await readJson(
    await fetch(`/2017-06-30/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(buildSessionCompletion(created, startTime && endTime ? { startTime, endTime } : {})),
    }),
    'concluir sessão',
  );

  return { sessionId, xpGain: Number(completed?.xpGain) || 0 };
}
