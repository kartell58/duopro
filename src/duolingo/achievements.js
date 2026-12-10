/**
 * duolingo-achievements-prod.duolingo.com client.
 *
 * The web client:
 *   GET  /users/{id}/achievements?fromLanguage=…&learningLanguage=…&hasPlus=…&…
 *   POST /users/{id}/{name}/{tier}/claim
 *
 * Tiers are validated server-side (`NOT_CLAIMABLE` when the tier was not
 * earned), so this can only claim what the account already unlocked.
 */

const ACHIEVEMENTS_BASE = 'https://duolingo-achievements-prod.duolingo.com';

export function createAchievementsClient({ config, fetchImpl = globalThis.fetch }) {
  const { userAgent, timeoutMs } = config.duolingo;

  async function call(path, { method = 'GET', jwt, query, body } = {}) {
    const url = new URL(`${ACHIEVEMENTS_BASE}${path}`);
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }

    const response = await fetchImpl(url, {
      method,
      headers: {
        'user-agent': userAgent,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json, text };
  }

  return {
    call,

    list(jwt, sub, {
      fromLanguage,
      learningLanguage,
      hasPlus = false,
      isAgeRestricted = false,
      isProfilePublic = true,
      isSchools = false,
    } = {}) {
      return call(`/users/${encodeURIComponent(sub)}/achievements`, {
        jwt,
        query: {
          fromLanguage,
          learningLanguage,
          hasPlus: hasPlus ? 1 : 0,
          isAgeRestricted: isAgeRestricted ? 1 : 0,
          isProfilePublic: isProfilePublic ? 1 : 0,
          isSchools: isSchools ? 1 : 0,
        },
      });
    },

    claim(jwt, sub, { name, tier }) {
      if (!name || !Number.isInteger(tier)) throw new Error('name and tier are required');
      return call(
        `/users/${encodeURIComponent(sub)}/${encodeURIComponent(name)}/${tier}/claim`,
        { method: 'POST', jwt, body: {} },
      );
    },
  };
}

/**
 * Normalizes the achievements payload into one row per achievement with the
 * progress towards the next tier. `tierCounts` holds the count needed for each
 * tier, so `maxTier` is its length.
 */
export function summarizeAchievements(list) {
  if (!Array.isArray(list)) return [];

  return list
    .filter((entry) => entry && typeof entry.name === 'string')
    .map((entry) => {
      const tierCounts = Array.isArray(entry.tierCounts) ? entry.tierCounts : [];
      const tier = Number.isInteger(entry.tier) ? entry.tier : 0;
      const count = Number(entry.count) || 0;
      const maxTier = tierCounts.length;
      const nextAt = tier < maxTier ? tierCounts[tier] : null;

      return {
        name: entry.name,
        tier,
        maxTier,
        count,
        nextAt,
        maxed: maxTier > 0 && tier >= maxTier,
        claimable: Boolean(entry.shouldShowUnlock) && tier > 0,
      };
    });
}

export function claimableAchievements(list) {
  return (Array.isArray(list) ? list : []).filter(
    (entry) => entry && entry.name && Number.isInteger(entry.tier) && entry.tier > 0 && entry.shouldShowUnlock,
  );
}
