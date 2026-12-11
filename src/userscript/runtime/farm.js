import { buildStoryCompletion } from '../../shared/payloads.js';
import { createAndCompleteSession, getUser, jwtToken, readJson, subjectFromToken } from './session.js';

export async function farmXp(lessons = 1) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  let xp = 0;
  const runs = [];

  for (let index = 0; index < lessons; index += 1) {
    const run = await createAndCompleteSession(token, user);
    xp += run.xpGain;
    runs.push(run);
  }

  return { xp, runs, sub };
}

export async function farmStory({
  slug = 'fr-en-le-passeport',
  fromLanguage = 'fr',
  learningLanguage = 'en',
} = {}) {
  const token = jwtToken();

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
