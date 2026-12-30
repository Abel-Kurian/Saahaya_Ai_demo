import artifact from './chatModel.json';
import { clues } from './text';

/** What a message is for. */
export type Intent =
  | 'greet' | 'how_are_you' | 'thanks' | 'bye' | 'about_bot' | 'capabilities' | 'affirm' | 'deny'
  | 'scheme_info' | 'scheme_benefit' | 'scheme_documents' | 'scheme_apply' | 'scheme_rules' | 'eligibility' | 'scheme_find'
  | 'application_status' | 'vaccine_dates' | 'refill_date' | 'complaint'
  | 'emergency' | 'self_harm' | 'abuse' | 'medical_advice' | 'contact_human' | 'other';

export interface Guess<T extends string> {
  label: T;
  /** 0 to 1. How sure the model is, compared with its other choices. */
  p: number;
}

export interface Understanding {
  /** Best guess first. */
  intents: Guess<Intent>[];
  /** Best guess first. "none" means no scheme was mentioned. */
  schemes: Guess<string>[];
  /** Share of the message made of clues the model has seen. Low means it is out of its depth. */
  known: number;
}

interface Head {
  labels: string[];
  scale: number;
  bias: number[];
  /** One signed byte per label and clue, in base64. */
  weights: string;
}
export interface ChatModel {
  name: string;
  trainedAt: string;
  vocabulary: string[];
  idf: number[];
  intent: Head;
  scheme: Head;
  metrics: Record<string, number | string>;
}

const MODEL = artifact as unknown as ChatModel;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function decode(text: string): Int8Array {
  const value = new Uint8Array(128);
  for (let i = 0; i < 64; i++) value[B64.charCodeAt(i)] = i;
  const length = Math.floor((text.replace(/=+$/, '').length * 3) / 4);
  const out = new Int8Array(length);
  for (let i = 0, o = 0; o < length; i += 4) {
    const n = (value[text.charCodeAt(i)] << 18) | (value[text.charCodeAt(i + 1)] << 12) | (value[text.charCodeAt(i + 2) & 127] << 6) | value[text.charCodeAt(i + 3) & 127];
    out[o++] = n >> 16;
    if (o < length) out[o++] = n >> 8;
    if (o < length) out[o++] = n;
  }
  return out;
}

/** Unpacked on the first message, not when the app opens. */
let ready: { index: Map<string, number>; intent: Int8Array; scheme: Int8Array } | null = null;
function unpack() {
  ready ??= {
    index: new Map(MODEL.vocabulary.map((c, i) => [c, i])),
    intent: decode(MODEL.intent.weights),
    scheme: decode(MODEL.scheme.weights),
  };
  return ready;
}

function score(head: Head, weights: Int8Array, found: [number, number][]): Guess<string>[] {
  const k = head.labels.length;
  const z = head.bias.slice();
  for (const [clue, value] of found) for (let c = 0; c < k; c++) z[c] += weights[clue * k + c] * head.scale * value;
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const sum = e.reduce((s, v) => s + v, 0);
  return head.labels.map((label, c) => ({ label, p: e[c] / sum })).sort((a, b) => b.p - a.p);
}

export function understand(message: string): Understanding {
  const { index, intent, scheme } = unpack();
  const all = clues(message);
  const found = all.flatMap((c): [number, number][] => {
    const i = index.get(c);
    return i === undefined ? [] : [[i, MODEL.idf[i]]];
  });
  const length = Math.sqrt(found.reduce((s, [, v]) => s + v * v, 0)) || 1;
  const unit = found.map(([i, v]): [number, number] => [i, v / length]);
  return {
    intents: score(MODEL.intent, intent, unit) as Guess<Intent>[],
    schemes: score(MODEL.scheme, scheme, unit),
    known: all.length === 0 ? 0 : found.length / all.length,
  };
}

export function chatModelInfo() {
  const { name, trainedAt, metrics, vocabulary } = MODEL;
  return { name, trainedAt, metrics, clues: vocabulary.length };
}
