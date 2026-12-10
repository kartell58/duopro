import {
  buildSessionCompletion,
  buildSessionRequest,
  buildStoryCompletion,
} from '../../shared/payloads.js';

function cookie(name) {
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

function jwtToken() {
  return cookie('jwt_token');
}

function subjectFromToken(token) {
  const payload = String(token).split('.')[1];
  if (!payload) throw new Error('jwt sem payload');
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const decoded = JSON.parse(atob(padded));
  if (!decoded?.sub) throw new Error('jwt sem subject');
  return String(decoded.sub);
}

async function readJson(response, what) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* keep null */
  }
  if (!response.ok) {
    const detail = data?.message || data?.error || data?.detail || text.slice(0, 120) || response.status;
    throw new Error(`${what}: ${detail}`);
  }
  return data;
}

export async function farmXp(lessons = 1) {
  const token = jwtToken();
  if (!token) throw new Error('cookie jwt_token não encontrado — faça login no Duolingo');

  const sub = subjectFromToken(token);
  const user = await readJson(
    await fetch(`/2017-06-30/users/${sub}?fields=fromLanguage,learningLanguage`, {
      headers: { accept: 'application/json' },
    }),
    'perfil',
  );

  let xp = 0;
  const runs = [];

  for (let index = 0; index < lessons; index += 1) {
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
        body: JSON.stringify(buildSessionCompletion(created)),
      }),
      'concluir sessão',
    );

    const gain = Number(completed?.xpGain) || 0;
    xp += gain;
    runs.push({ sessionId, xpGain: gain });
  }

  return { xp, runs, sub };
}

export async function farmStory({
  slug = 'fr-en-le-passeport',
  fromLanguage = 'fr',
  learningLanguage = 'en',
} = {}) {
  const token = jwtToken();
  if (!token) throw new Error('cookie jwt_token não encontrado — faça login no Duolingo');

  const { path, body } = buildStoryCompletion({ slug, fromLanguage, learningLanguage });

  const response = await fetch(`https://stories.duolingo.com${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await readJson(response, 'história xp');
  return { awardedXp: Number(data?.awardedXp) || 0, slug };
}
