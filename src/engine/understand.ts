import { CHAT_EXAMPLES } from '../data/chatExamples';

/**
 * A small text classifier. It learns from the example questions which words, and which pieces of words,
 * go with each topic. Pieces of words let it cope with spelling mistakes and Malayalam word endings.
 */
/** Words that say nothing about which topic is meant. “Pension” is here because seven schemes share it. */
const STOP = new Set('a an the is are am i my me we our us he she his her it to of for in on at and or do does did can will what how with be have has any this that there you your details about tell explain any pension pensions scheme schemes document documents kittumo enikku എനിക്ക് പെൻഷൻ കിട്ടുമോ പദ്ധതി'.split(' '));

function pieces(text: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (key: string, by: number) => out.set(key, (out.get(key) ?? 0) + by);
  for (const word of text.toLowerCase().split(/[^a-z0-9\u0D00-\u0D7F]+/)) {
    if (!word || STOP.has(word)) continue;
    add(word, 1);
    const padded = `_${word}_`;
    for (let i = 0; i + 4 <= padded.length; i++) add(`#${padded.slice(i, i + 4)}`, 0.5);
  }
  return out;
}

interface Learned {
  weight: Map<string, number>;
  examples: { topic: string; vector: Map<string, number> }[];
}

let learned: Learned | undefined;

function scale(raw: Map<string, number>, weight: Map<string, number>): Map<string, number> {
  const rare = Math.max(...weight.values());
  let size = 0;
  const out = new Map<string, number>();
  for (const [k, n] of raw) {
    const v = n * (weight.get(k) ?? rare);
    out.set(k, v);
    size += v * v;
  }
  for (const [k, v] of out) out.set(k, v / Math.sqrt(size));
  return out;
}

/** Learns once, the first time a question needs it. */
function learn(): Learned {
  const rows = Object.entries(CHAT_EXAMPLES).flatMap(([topic, list]) => list.map((text) => ({ topic, raw: pieces(text) })));
  const topicsWith = new Map<string, Set<string>>();
  for (const { topic, raw } of rows) for (const k of raw.keys()) topicsWith.set(k, (topicsWith.get(k) ?? new Set()).add(topic));
  const topics = Object.keys(CHAT_EXAMPLES).length;
  // Something seen under few topics says more than something seen under many.
  const weight = new Map(Array.from(topicsWith, ([k, s]) => [k, Math.log((topics + 1) / s.size)] as const));
  return { weight, examples: rows.map(({ topic, raw }) => ({ topic, vector: scale(raw, weight) })) };
}

export interface Guess {
  topic: string;
  /** 0 to 1. */
  score: number;
}

/** The topics closest to a question, best first. */
export function understand(question: string): Guess[] {
  learned ??= learn();
  const q = scale(pieces(question), learned.weight);
  const near = new Map<string, number[]>();
  for (const { topic, vector } of learned.examples) {
    let dot = 0;
    for (const [k, v] of q) dot += v * (vector.get(k) ?? 0);
    if (dot > 0) near.set(topic, [...(near.get(topic) ?? []), dot]);
  }
  return Array.from(near, ([topic, all]) => {
    const [a = 0, b = 0, c = 0] = all.sort((x, y) => y - x);
    return { topic, score: Math.min(1, a + 0.3 * b + 0.15 * c) };
  }).sort((x, y) => y.score - x.score);
}
