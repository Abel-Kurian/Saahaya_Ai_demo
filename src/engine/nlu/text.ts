import { groupsOf } from './wordGroups';

/**
 * Turns a message into the clues the language model looks at. Training and the app both use this file, so
 * the two can never drift apart.
 */

/** Malayalam letters that keyboards may type in two ways. Both become the single modern letter. */
const CHILLU: [RegExp, string][] = [
  [/ന്\u200d/g, 'ൻ'], [/ര്\u200d/g, 'ർ'], [/ല്\u200d/g, 'ൽ'], [/ള്\u200d/g, 'ൾ'], [/ണ്\u200d/g, 'ൺ'],
];

/** Lower case, no punctuation, one spelling per letter, and "helloooo" becomes "helloo". */
export function normalise(raw: string): string {
  let s = raw.normalize('NFC').toLowerCase();
  for (const [from, to] of CHILLU) s = s.replace(from, to);
  return s
    .replace(/[\u200b-\u200d\ufeff'’`]/g, '')
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\u0d00-\u0d7f]+/g, ' ')
    .trim();
}

/**
 * Whole words, word pairs, pieces of words and word groups. The pieces are what lets it cope with spelling and
 * endings. The groups, alone and in pairs, are what lets it cope with words it was never taught.
 */
export function clues(raw: string): string[] {
  const words = normalise(raw).split(' ').filter(Boolean);
  const out = new Set<string>();
  words.forEach((word, i) => {
    out.add(`w:${word}`);
    out.add(`p:${words[i - 1] ?? '^'} ${word}`);
    const padded = `^${word}$`;
    for (let n = 3; n <= 5; n++) for (let j = 0; j + n <= padded.length; j++) out.add(`c:${padded.slice(j, j + n)}`);
  });
  if (words.length > 0) out.add(`p:${words[words.length - 1]} $`);
  const groups = [...new Set(words.flatMap(groupsOf))].sort();
  groups.forEach((a, i) => {
    out.add(`g:${a}`);
    for (const b of groups.slice(i + 1)) out.add(`g:${a}+${b}`);
  });
  return [...out];
}
