/**
 * Pure response patches used by the userscript hooks.
 *
 * - patchUserPayload: makes the client believe Super/Max is active.
 * - shortenSession: replaces a lesson session with a single trivial challenge.
 * - shortenStory: drops every story element except the header.
 */

const GOLD_SUBSCRIPTION = Object.freeze({
  itemName: 'gold_subscription',
  subscriptionInfo: {
    vendor: 'STRIPE',
    renewing: true,
    isFamilyPlan: true,
    expectedExpiration: 9999999999000,
  },
});

const clone = (value) => JSON.parse(JSON.stringify(value));

export function patchUserPayload(user, { now = Date.now() } = {}) {
  if (!user || typeof user !== 'object' || Array.isArray(user)) return user;
  const patched = clone(user);

  patched.hasPlus = true;
  if (!patched.trackingProperties || typeof patched.trackingProperties !== 'object') {
    patched.trackingProperties = {};
  }
  patched.trackingProperties.has_item_gold_subscription = true;

  const expiration = now + 31536000000;
  patched.shopItems = {
    ...(patched.shopItems && typeof patched.shopItems === 'object' ? patched.shopItems : {}),
    gold_subscription: {
      ...GOLD_SUBSCRIPTION,
      subscriptionInfo: { ...GOLD_SUBSCRIPTION.subscriptionInfo, expectedExpiration: expiration },
    },
  };

  return patched;
}

const ASSIST_CHARACTER = Object.freeze({
  url: 'https://d2pur3iezf4d1j.cloudfront.net/images/61e19bb4a1ff1d94e58d58b33db58c36',
  image: {
    pdf: 'https://d2pur3iezf4d1j.cloudfront.net/images/61e19bb4a1ff1d94e58d58b33db58c36',
    svg: 'https://d2pur3iezf4d1j.cloudfront.net/images/52a5a774c4de18f4a4e8c91d91788347',
  },
  gender: 'MALE',
  correctAnimation: 'https://simg-ssl.duolingo.com/lottie/Vikram_CORRECT_Cropped_SpiritFingers.json',
  incorrectAnimation: 'https://simg-ssl.duolingo.com/lottie/Dan_INCORRECT_Cropped.json',
  idleAnimation: 'https://simg-ssl.duolingo.com/lottie/Vikram_IDLE_Cropped.json',
  name: 'VIKRAM',
});

export function buildAssistChallenge({
  fromLanguage = 'en',
  learningLanguage = 'en',
  prompt = 'Sessão encurtada pelo DuoPRO Open.',
  answer = 'https://github.com/kartell58/duopro',
} = {}) {
  return {
    character: { ...ASSIST_CHARACTER, image: { ...ASSIST_CHARACTER.image } },
    prompt,
    choices: [answer],
    correctIndex: 0,
    options: [{ text: answer }],
    type: 'assist',
    id: 'duopro-assist',
    newWords: [],
    progressUpdates: [],
    canBeSkipped: false,
    metadata: {
      learning_language: learningLanguage,
      ui_language: fromLanguage,
      from_language: fromLanguage,
      type: 'assist',
      specific_type: 'assist',
      other_options: [],
    },
  };
}

const MATCH_TYPES = new Set(['listenMatch', 'extendedListenMatch', 'match', 'extendedMatch', 'characterMatch']);

function pickMatchPair(challenge) {
  const pairs = Array.isArray(challenge?.pairs) ? challenge.pairs : [];
  const pair = pairs.find((p) => p && typeof p === 'object');
  return pair ? clone(pair) : null;
}

function buildMatchChallenge(from, { fromLanguage = 'en', learningLanguage = 'en' } = {}) {
  const pair = pickMatchPair(from);
  if (!pair) return null;
  const base = clone(from);
  base.pairs = [pair];
  // Keep the original type so the session UI renders the expected match/listen layout.
  base.type = from.type || 'listenMatch';
  base.metadata = {
    ...(base.metadata && typeof base.metadata === 'object' ? base.metadata : {}),
    learning_language: learningLanguage,
    from_language: fromLanguage,
    ui_language: fromLanguage,
  };
  return base;
}

function findMatchChallenge(session) {
  const lists = [session?.challenges, session?.adaptiveChallenges, session?.adaptiveInterleavedChallenges?.challenges];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const ch of list) {
      if (!ch || typeof ch !== 'object') continue;
      if (!MATCH_TYPES.has(String(ch.type || ''))) continue;
      if (pickMatchPair(ch)) return ch;
    }
  }
  return null;
}

export function shortenSession(session, { challenge } = {}) {
  if (!session || typeof session !== 'object') return session;
  const patched = clone(session);

  const fromLanguage = session.fromLanguage || 'en';
  const learningLanguage = session.learningLanguage || 'en';

  let chosen = challenge || null;
  if (!chosen) {
    const matchSource = findMatchChallenge(session);
    if (matchSource) {
      chosen = buildMatchChallenge(matchSource, { fromLanguage, learningLanguage });
    }
  }
  if (!chosen) {
    chosen = buildAssistChallenge({ fromLanguage, learningLanguage });
  }

  const count = String(session.type || '').startsWith('LEGENDARY') ? 2 : 1;

  patched.challenges = Array.from({ length: count }, () => clone(chosen));
  patched.adaptiveChallenges = [];
  patched.adaptiveInterleavedChallenges = { challenges: [], speakOrListenReplacementIndices: [] };

  return patched;
}

export function shortenStory(story) {
  if (!story || typeof story !== 'object' || !Array.isArray(story.elements)) return story;
  return { ...story, elements: story.elements.filter((element) => element?.type === 'HEADER') };
}
