import { OFFICIAL_SOURCES } from '../data/officialSources';

/** What people ask about, and the words that mark the matching official line. */
const TOPICS: [question: RegExp, line: RegExp][] = [
  [/\b(income|earn|earns|salary|varumanam)\b|വരുമാന/, /\bincome (should|is|limit|up)|annual income|family income/i],
  [/\b(car|vehicle|jeep|vahanam)\b|വാഹന|കാറ/, /four-wheeler/i],
  [/\b(land|acres?|cents?|bhoomi|sthalam)\b|ഭൂമി|സ്ഥലമു/, /\bland\b/i],
  [/\b(house size|big house|own house|concrete house|square feet|valiya veedu)\b|വലിയ വീട/, /square feet/i],
  [/\b(tax|taxes|nikuthi)\b|നികുതി/, /\btax\b/i],
  [/\b(re-?marry|re-?married|marry again)\b|പുനർവിവാഹ/, /remarried/i],
  [/\b(two pensions|another pension|other pension|second pension|randu pension)\b|രണ്ട് പെൻഷ|മറ്റൊരു പെൻഷ|വേറെ പെൻഷ/, /two pensions|other government pension/i],
  [/\b(how old|age limit|what age|which age|ethra vayassu|prayam)\b|പ്രായ|എത്ര വയസ്സ/, /\bage\b|\baged\b/i],
  [/\b(resident|residence|years in kerala|live in kerala|living in kerala)\b|സ്ഥിരതാമസ/, /permanent resident/i],
  [/\b(husband (is )?missing|abandoned|deserted)\b|ഉപേക്ഷിച്ച/, /missing/i],
  [/\b(deposit|save)\b|നിക്ഷേപ/, /deposit/i],
  [/\b(last date|deadline|register|too late)\b|അവസാന തീയതി/, /270 days/i],
];

export interface OfficialText {
  lines: string[];
  publisher: string;
  url: string;
  checked: string;
  /** True when the lines answer what was asked, not just the scheme in general. */
  exact: boolean;
}

/** Finds the official lines that best fit a question about one scheme. */
export function officialText(schemeId: string, question: string): OfficialText | undefined {
  const source = OFFICIAL_SOURCES.find((s) => s.schemeIds.includes(schemeId));
  if (!source) return undefined;
  const q = question.toLowerCase();
  const found = source.lines.filter((line) => TOPICS.some(([ask, mark]) => ask.test(q) && mark.test(line)));
  const { publisher, url, checked } = source;
  return { lines: found.length > 0 ? found : source.lines.slice(0, 2), publisher, url, checked, exact: found.length > 0 };
}

/** True when the question is about something official lines cover, such as income or land. */
export const asksOfficial = (question: string) => TOPICS.some(([ask]) => ask.test(question.toLowerCase()));
