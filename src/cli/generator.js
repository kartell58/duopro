import { randomBytes } from 'node:crypto';

const WEB = 'https://www.duolingo.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

function jsonHeaders(jwt) {
  return {
    'user-agent': UA,
    accept: 'application/json',
    'content-type': 'application/json',
    ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
  };
}

function headersToObject(headers) {
  const out = {};
  for (const [k, v] of headers.entries()) out[k] = v;
  return out;
}

async function call(method, url, { jwt, body } = {}) {
  const res = await fetch(url, {
    method,
    headers: jsonHeaders(jwt),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  const setCookie = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return {
    ok: res.ok,
    status: res.status,
    data,
    text,
    headers: headersToObject(res.headers),
    setCookie,
    jwt: res.headers.get('jwt') || null,
  };
}

function unwrap(r, what) {
  if (r.ok) return r.data;
  const detail = r.data?.message || r.data?.error || r.data?.detail || r.text?.slice(0, 200) || r.status;
  const err = new Error(`${what}: ${detail}`);
  err.status = r.status;
  err.payload = r.data;
  throw err;
}

export function randomPassword(len = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_';
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

export function expandTemplate(value, n) {
  return String(value).replaceAll('{number}', String(n)).replaceAll('{n}', String(n));
}

export function cookiesToNetscape(cookies = []) {
  const lines = ['# Netscape HTTP Cookie File'];
  for (const raw of cookies) {
    const first = String(raw).split(';')[0] || '';
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    const lower = String(raw).toLowerCase();
    const domain = (lower.match(/domain=([^;]+)/)?.[1] || '.duolingo.com').trim();
    const path = (lower.match(/path=([^;]+)/)?.[1] || '/').trim();
    const secure = lower.includes('secure') ? 'TRUE' : 'FALSE';
    const hostOnly = domain.startsWith('.') ? 'FALSE' : 'TRUE';
    const exp = lower.match(/max-age=(\d+)/)?.[1];
    const expires = exp ? String(Math.floor(Date.now() / 1000) + Number(exp)) : '0';
    lines.push([domain, hostOnly, path, secure, expires, name, value].join('\t'));
  }
  return lines.join('\n') + '\n';
}

export async function createLandingAccount({ fromLanguage = 'pt', timezone = 'America/Sao_Paulo' } = {}) {
  const res = await call('POST', `${WEB}/2017-06-30/users?fields=id,username,creationDate,fromLanguage,learningLanguage,inviteURL,streak,totalXp,gems,lingots,hasPlus,timezone`, {
    body: { fromLanguage, timezone },
  });
  const data = unwrap(res, 'create account');
  return {
    data,
    jwt: res.jwt,
    cookies: res.setCookie,
    headers: res.headers,
    status: res.status,
    id: data?.id,
    username: data?.username,
    creationDate: data?.creationDate,
  };
}

export async function createRegisteredAccount({
  email,
  password,
  name = '',
  username = null,
  age = 18,
  fromLanguage = 'en',
  timezone = 'UTC',
  distinctId,
  signal,
  landingUrl = 'https://www.duolingo.com/learn',
  initialReferrer = '$direct',
  lastReferrer = '',
} = {}) {
  if (!signal || !signal.token || !signal.siteKey) {
    throw new Error('create registered account: signal.token and signal.siteKey are required (reCAPTCHA Enterprise)');
  }
  const body = {
    distinctId: distinctId || (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`),
    signal: {
      siteKey: signal.siteKey,
      token: signal.token,
      vendor: Number(signal.vendor ?? 2),
    },
    timezone,
    fromLanguage,
    age: String(age),
    email,
    identifier: '',
    name,
    password,
    username: username || null,
    landingUrl,
    initialReferrer,
    lastReferrer,
  };
  const res = await call('POST', `${WEB}/2017-06-30/users?fields=id,username,email,creationDate,fromLanguage,learningLanguage,streak,totalXp,gems,inviteURL,timezone`, {
    body,
  });
  const data = unwrap(res, 'create registered account');
  return {
    data,
    jwt: res.jwt,
    cookies: res.setCookie,
    headers: res.headers,
    status: res.status,
    id: data?.id,
    username: data?.username,
    creationDate: data?.creationDate,
    email: data?.email || email,
    mode: 'registered',
  };
}

export async function patchProfile(jwt, sub, patch, fields = 'id,username,name,location,timezone,coachOutfit,motivation,fromLanguage,learningLanguage') {
  const res = await call('PATCH', `${WEB}/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent(fields)}`, {
    jwt,
    body: patch,
  });
  return unwrap(res, 'patch profile');
}

export async function setCredentials(jwt, sub, { username, password, name } = {}) {
  // Best-effort: Duolingo accepts username/password on PATCH for profile consistency,
  // but this does NOT guarantee email/password login works (landing account flow).
  const body = {};
  if (username) body.username = username;
  if (password) body.password = password;
  if (name) body.name = name;
  if (Object.keys(body).length === 0) return null;
  const res = await call('PATCH', `${WEB}/2017-06-30/users/${encodeURIComponent(sub)}?fields=id,username,name,email,creationDate`, {
    jwt,
    body,
  });
  return unwrap(res, 'set credentials');
}

export async function getUser(jwt, sub, fields = 'id,username,name,creationDate,fromLanguage,learningLanguage,streak,totalXp,gems,lingots,hasPlus,timezone,location,coachOutfit,motivation,inviteURL,streakData') {
  const res = await call('GET', `${WEB}/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent(fields)}`, { jwt });
  return unwrap(res, 'get user');
}

async function getCourseUser(jwt, sub) {
  return getUser(jwt, sub, 'id,fromLanguage,learningLanguage,streak,streakData,gems,totalXp,hasPlus');
}

async function createSession(jwt, fromLanguage, learningLanguage) {
  const res = await call('POST', `${WEB}/2017-06-30/sessions`, {
    jwt,
    body: {
      challengeTypes: ['assist', 'dialogue', 'form', 'select', 'translate'],
      fromLanguage,
      isFinalLevel: false,
      isV2: true,
      juicy: true,
      learningLanguage,
      smartTipsVersion: 2,
      type: 'GLOBAL_PRACTICE',
    },
  });
  return unwrap(res, 'create session');
}

async function completeSession(jwt, session, { startTime, endTime } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const end = Number.isFinite(endTime) ? endTime : now;
  const start = Number.isFinite(startTime) ? startTime : end - 120;
  const body = {
    ...session,
    heartsLeft: 0,
    startTime: start,
    enableBonusPoints: false,
    endTime: end,
    failed: false,
    maxInLessonStreak: 9,
    shouldLearnThings: true,
  };
  const res = await call('PUT', `${WEB}/2017-06-30/sessions/${encodeURIComponent(session.id)}`, { jwt, body });
  return unwrap(res, 'complete session');
}

function addDays(dateString, delta) {
  const d = new Date(`${dateString}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
function dateAtNoonUtc(dateString) {
  return Math.floor(Date.parse(`${dateString}T12:00:00.000Z`) / 1000);
}
function todayUtc() { return new Date().toISOString().slice(0, 10); }

export async function farmXp(jwt, sub, targetXp, { onProgress, fromLanguage, learningLanguage } = {}) {
  const target = Math.max(0, Number(targetXp) || 0);
  if (target <= 0) return { xp: 0, lessons: 0, target: 0 };
  let user = { fromLanguage, learningLanguage };
  if (!user.fromLanguage || !user.learningLanguage) user = await getCourseUser(jwt, sub);
  let xp = 0;
  let lessons = 0;
  while (xp < target && lessons < 500) {
    const session = await createSession(jwt, user.fromLanguage || 'en', user.learningLanguage || 'es');
    const done = await completeSession(jwt, session);
    const gain = Number(done?.xpGain) || 0;
    xp += gain;
    lessons += 1;
    onProgress?.({ xp, target, lessons, gain });
  }
  return { xp, lessons, target };
}

export async function addStreak(jwt, sub, days, { onProgress, fromLanguage, learningLanguage } = {}) {
  const count = Math.max(0, Number(days) || 0);
  if (count <= 0) return { added: 0, startDate: null };
  let user = { fromLanguage, learningLanguage, streakData: null };
  const profile = await getCourseUser(jwt, sub).catch(() => null);
  if (profile) user = { ...user, ...profile };
  const startDate = user?.streakData?.currentStreak?.startDate || todayUtc();
  let added = 0;
  for (let i = 1; i <= count; i++) {
    const day = addDays(startDate, -i);
    const endTime = dateAtNoonUtc(day) + 300;
    const session = await createSession(jwt, user.fromLanguage || 'en', user.learningLanguage || 'es');
    await completeSession(jwt, session, { startTime: endTime - 300, endTime });
    added++;
    onProgress?.({ completed: i, total: count, day });
  }
  return { added, startDate };
}

export async function addStreakFreeze(jwt, sub, count = 1, { fromLanguage, learningLanguage } = {}) {
  let user = { fromLanguage, learningLanguage };
  if (!user.fromLanguage || !user.learningLanguage) {
    const profile = await getCourseUser(jwt, sub).catch(() => ({}));
    user = { ...user, ...profile };
  }
  let added = 0;
  for (let i = 0; i < count; i++) {
    unwrap(await call('POST', `${WEB}/2017-06-30/users/${encodeURIComponent(sub)}/shop-items`, {
      jwt,
      body: {
        itemName: 'streak_freeze',
        isFree: true,
        consumed: true,
        fromLanguage: user.fromLanguage || 'en',
        learningLanguage: user.learningLanguage || 'en',
      },
    }), 'add streak freeze');
    added++;
  }
  return { added };
}

export async function claimGems(jwt, sub, { fromLanguage, learningLanguage } = {}) {
  let user = { fromLanguage, learningLanguage };
  if (!user.fromLanguage || !user.learningLanguage) {
    const profile = await getCourseUser(jwt, sub).catch(() => ({}));
    user = { ...user, ...profile };
  }
  const bundles = unwrap(await call('GET', `${WEB}/2017-06-30/users/${encodeURIComponent(sub)}?fields=gems,rewardBundles`, { jwt }), 'get rewards');
  const pending = [];
  for (const bundle of bundles?.rewardBundles || []) {
    for (const reward of bundle?.rewards || []) {
      if (!reward || reward.consumed || !reward.id) continue;
      if (reward.currency === 'GEMS' && Number(reward.amount) > 0) pending.push({ id: reward.id, amount: Number(reward.amount) });
      else for (const item of reward.items || []) {
        if (item?.itemType === 'GEM' && Number(item.amount) > 0) { pending.push({ id: reward.id, amount: Number(item.amount) }); break; }
      }
    }
  }
  let total = 0;
  for (const reward of pending.slice(0, 100)) {
    try {
      unwrap(await call('PUT', `${WEB}/rewards/users/${encodeURIComponent(sub)}/consume/${encodeURIComponent(reward.id)}`, {
        jwt,
        body: { fromLanguage: user.fromLanguage || 'en', learningLanguage: user.learningLanguage || 'en', timezone: 'UTC' },
      }), 'claim gem');
      total += reward.amount;
    } catch { /* continue */ }
  }
  return { total, count: pending.length };
}

export async function claimMonthlyBadge(jwt, sub, { year, month } = {}) {
  const now = new Date();
  const y = year ?? now.getUTCFullYear();
  const m = month ?? (now.getUTCMonth() + 1);
  const schema = unwrap(await call('GET', `https://goals-api.duolingo.com/schema?ui_language=en`, { jwt }), 'goals schema');
  const prefix = `${y}_${String(m).padStart(2, '0')}`;
  const goal = (schema?.goals || []).find((g) => String(g?.goalId).startsWith(prefix) && String(g?.goalId).includes('monthly'));
  if (!goal) return { ok: false, reason: 'no monthly goal' };
  const quantity = (Number(goal.threshold) || 0) + 1;
  const timestamp = `${y}-${String(m).padStart(2, '0')}-15T12:00:00.000Z`;
  unwrap(await call('POST', `https://goals-api.duolingo.com/users/${encodeURIComponent(sub)}/progress/batch`, {
    jwt,
    body: { metric_updates: [{ metric: goal.metric || 'QUESTS', quantity }], timestamp, timezone: 'UTC' },
  }), 'badge progress');
  return { ok: true, goal: goal.goalId, badgeId: goal.badgeId };
}

export async function maximizeAchievements(jwt, sub, { fromLanguage = 'en', learningLanguage = 'es', onProgress } = {}) {
  // best-effort: Duolingo validates unlocks; we only claim tiers it reports as claimable.
  let claimed = 0;
  for (let round = 0; round < 5; round++) {
    const list = unwrap(await call('GET', `https://duolingo-achievements-prod.duolingo.com/users/${encodeURIComponent(sub)}/achievements?fromLanguage=${encodeURIComponent(fromLanguage)}&learningLanguage=${encodeURIComponent(learningLanguage)}&hasPlus=0&isAgeRestricted=0&isProfilePublic=1&isSchools=0`, { jwt }), 'list achievements');
    const batch = (list?.achievements || []).filter((a) => a && a.name && a.tier > 0 && a.shouldShowUnlock);
    if (batch.length === 0) break;
    let roundClaimed = 0;
    for (const a of batch) {
      try {
        const r = await call('POST', `https://duolingo-achievements-prod.duolingo.com/users/${encodeURIComponent(sub)}/${encodeURIComponent(a.name)}/${a.tier}/claim`, { jwt, body: {} });
        if (r.ok) { claimed++; roundClaimed++; onProgress?.({ name: a.name, tier: a.tier }); }
      } catch { /* continue */ }
    }
    if (roundClaimed === 0) break;
  }
  return { claimed };
}
