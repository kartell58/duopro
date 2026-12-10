/**
 * Pure request builders shared by the Node bridge and the userscript.
 *
 * Every function returns a plain object (or `{ path, body }`); nothing here
 * touches the network, the clock beyond an explicit default, or a cookie jar.
 */

export const CHALLENGE_TYPES = Object.freeze([
  'assist', 'characterIntro', 'characterMatch', 'characterPuzzle', 'characterSelect',
  'characterTrace', 'characterWrite', 'completeReverseTranslation', 'definition', 'dialogue',
  'extendedMatch', 'extendedListenMatch', 'form', 'freeResponse', 'gapFill', 'judge',
  'listen', 'listenComplete', 'listenMatch', 'match', 'name', 'listenComprehension',
  'listenIsolation', 'listenSpeak', 'listenTap', 'orderTapComplete', 'partialListen',
  'partialReverseTranslate', 'patternTapComplete', 'radioBinary', 'radioImageSelect',
  'radioListenMatch', 'radioListenRecognize', 'radioSelect', 'readComprehension',
  'reverseAssist', 'sameDifferent', 'select', 'selectPronunciation',
  'selectTranscription', 'svgPuzzle', 'syllableTap', 'syllableListenTap', 'speak',
  'tapCloze', 'tapClozeTable', 'tapComplete', 'tapCompleteTable', 'tapDescribe',
  'translate', 'transliterate', 'transliterationAssist', 'typeCloze',
  'typeClozeTable', 'typeComplete', 'typeCompleteTable', 'writeComprehension',
]);

export const SESSION_TYPE = 'GLOBAL_PRACTICE';

export function buildSessionRequest({
  fromLanguage,
  learningLanguage,
  challengeTypes = CHALLENGE_TYPES,
  type = SESSION_TYPE,
  isFinalLevel = false,
} = {}) {
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }
  return {
    challengeTypes: [...challengeTypes],
    fromLanguage,
    isFinalLevel,
    isV2: true,
    juicy: true,
    learningLanguage,
    smartTipsVersion: 2,
    type,
  };
}

/**
 * The reference flow posts the whole session object back with a handful of
 * fields overridden. Keeping the merge explicit (instead of mutating) makes the
 * result easy to assert in tests.
 */
export function buildSessionCompletion(
  session,
  { startTime, endTime, heartsLeft = 0, maxInLessonStreak = 9 } = {},
) {
  if (!session || typeof session !== 'object') {
    throw new Error('session is required');
  }
  const end = Number.isFinite(endTime) ? endTime : Math.floor(Date.now() / 1000);
  const start = Number.isFinite(startTime) ? startTime : end - 60;

  return {
    ...session,
    heartsLeft,
    startTime: start,
    enableBonusPoints: false,
    endTime: end,
    failed: false,
    maxInLessonStreak,
    shouldLearnThings: true,
  };
}

export function buildStoryCompletion({
  slug,
  fromLanguage,
  learningLanguage,
  happyHourBonusXp = 469,
  awardXp = true,
  completedBonusChallenge = true,
  isLegendaryMode = true,
  startTime,
  endTime,
  durationSeconds = 300,
} = {}) {
  if (!slug) throw new Error('slug is required');
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }

  const now = Math.floor(Date.now() / 1000);
  const start = Number.isFinite(startTime) ? startTime : now;
  const end = Number.isFinite(endTime) ? endTime : start + Math.max(1, durationSeconds);

  return {
    path: `/api2/stories/${encodeURIComponent(slug)}/complete`,
    body: {
      awardXp,
      completedBonusChallenge,
      fromLanguage,
      learningLanguage,
      hasXpBoost: false,
      illustrationFormat: 'svg',
      isFeaturedStoryInPracticeHub: true,
      isLegendaryMode,
      isV2Redo: false,
      isV2Story: false,
      masterVersion: true,
      maxScore: 0,
      score: 0,
      happyHourBonusXp,
      startTime: start,
      endTime: end,
    },
  };
}

export const SUPER_TRIAL = Object.freeze({
  itemName: 'immersive_subscription',
  productId: 'com.duolingo.immersive_free_trial_subscription',
});

export function buildShopPurchase({
  itemName,
  fromLanguage,
  learningLanguage,
  productId,
  isFree = true,
  consumed = true,
  extra = {},
} = {}) {
  if (!itemName) throw new Error('itemName is required');
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }
  return {
    itemName,
    isFree,
    consumed,
    fromLanguage,
    learningLanguage,
    ...(productId ? { productId } : {}),
    ...extra,
  };
}
