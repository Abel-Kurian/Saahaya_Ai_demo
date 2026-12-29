import { IncomeBand, Member, RationCardType } from '../types/models';
import { isValidISODate } from '../utils/dates';
import { DOC } from './documents';

export interface ParsedCertificate {
  docType?: string;
  name?: string;
  rationCardType?: RationCardType;
  annualIncome?: number;
  incomeBand?: IncomeBand;
  disabilityPct?: number;
  aadhaarLast4?: string;
  validUntil?: string;
}

const DOC_PATTERNS: [RegExp, string][] = [
  [/DISABILITY|UDID/i, DOC.disability],
  [/INCOME\s+CERTIFICATE|ANNUAL\s+(FAMILY\s+)?INCOME/i, DOC.income],
  [/RATION\s+CARD|CIVIL\s+SUPPLIES/i, DOC.ration],
  [/DEATH\s+CERTIFICATE/i, DOC.death],
  [/CASTE\s+CERTIFICATE|COMMUNITY\s+CERTIFICATE/i, DOC.caste],
  [/BIRTH\s+CERTIFICATE/i, DOC.birth],
];

/** Income up to ₹3 lakh a year counts as low income in the scheme rules. */
const LOW_INCOME_LIMIT = 300000;

function toISO(day: string, month: string, year: string): string | undefined {
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isValidISODate(iso) ? iso : undefined;
}

/** Reads the fields the app uses out of recognised text. It never guesses: no match means no value. */
export function parseCertificate(text: string): ParsedCertificate {
  const out: ParsedCertificate = {};
  out.docType = DOC_PATTERNS.find(([re]) => re.test(text))?.[1];

  const name = text.match(/^\s*(?:HEAD|NAME|APPLICANT)(?:\s+OF\s+FAMILY)?\s*:\s*(.+)$/im);
  if (name) out.name = name[1].trim();

  const card = text.match(/\b(AAY|PHH|NPS|NPNS)\b/i)?.[1].toUpperCase();
  if (card) out.rationCardType = ({ AAY: 'AAY', PHH: 'PHH', NPS: 'BLUE', NPNS: 'WHITE' } as const)[card as 'AAY'];

  const income = text.match(/INCOME[^\d\n]*?(?:RS\.?|₹|INR)\s*([\d,]+)/i);
  if (income) {
    out.annualIncome = parseInt(income[1].replace(/,/g, ''), 10);
    out.incomeBand = out.annualIncome <= LOW_INCOME_LIMIT ? 'LOW' : 'MIDDLE';
  }

  const pct = text.match(/(\d{1,3})\s*%/);
  if (pct && Number(pct[1]) <= 100) out.disabilityPct = Number(pct[1]);

  // Only a masked number is read. A full Aadhaar number is ignored on purpose.
  const aadhaar = text.match(/[Xx*]{4}[\s-]?[Xx*]{4}[\s-]?(\d{4})\b/);
  if (aadhaar) out.aadhaarLast4 = aadhaar[1];

  const valid = text.match(/VALID\s+(?:UNTIL|UPTO|UP\s+TO|TILL)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i);
  if (valid) out.validUntil = toISO(valid[1], valid[2], valid[3]);
  return out;
}

/** True when the names share a significant word, so "LAKSHMI AMMA" matches "Lakshmi Amma K." */
export function namesMatch(a: string, b: string): boolean {
  const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter((w) => w.length > 2);
  const other = new Set(words(b));
  return words(a).some((w) => other.has(w));
}

export function certificateWarnings(parsed: ParsedCertificate, member: Member, today: string): ('name' | 'expired' | 'unknown')[] {
  const warnings: ('name' | 'expired' | 'unknown')[] = [];
  if (!parsed.docType) warnings.push('unknown');
  if (parsed.name && !namesMatch(parsed.name, member.name)) warnings.push('name');
  if (parsed.validUntil && parsed.validUntil < today) warnings.push('expired');
  return warnings;
}
