/**
 * Text normalisation used when matching challenge answers against on-screen
 * tokens. Duolingo renders the same token with different punctuation and
 * typographic quotes depending on the language, so both sides go through this
 * before being compared.
 */
export function normalizeTokenText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, '')
    .replace(/[.,?!;:'"`¡¿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sameToken(a, b) {
  return normalizeTokenText(a) === normalizeTokenText(b);
}

/**
 * Removes <rt>/<rp> (furigana, romaji, pinyin) from a cloned node so token
 * matching compares what the learner sees as the main text.
 */
export function stripRuby(element) {
  if (!element || typeof element.cloneNode !== 'function') return '';
  const clone = element.cloneNode(true);
  clone.querySelectorAll?.('rt, rp').forEach((node) => node.remove());
  return (clone.textContent || '').trim();
}
