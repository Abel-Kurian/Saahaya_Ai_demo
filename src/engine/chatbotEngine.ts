import { DOUBTS, SCHEME_ABOUT } from '../data/chatAnswers';
import { asksOfficial, officialText } from './officialText';
import { understand } from './understand';
import {
  Application,
  CareEvent,
  ChatTag,
  EligibilityResult,
  GrievanceCategory,
  Household,
  Language,
  Member,
  RuleGroup,
  Scheme,
} from '../types/models';
import { formatDate } from '../utils/dates';
import { CATEGORY_TEXT, pick } from '../utils/i18n';
import { isOpen } from './careSchedule';
import { docLabel } from './documents';
import { describeCondition, findField } from './fields';

/** Files a complaint under the closest heading. Anything unclear counts as a delay. */
export function grievanceCategory(text: string): GrievanceCategory {
  if (/reject|refused|denied|നിരസിച്ച/i.test(text)) return 'Rejected Application';
  if (/wrong|incorrect|mistake|തെറ്റ/i.test(text)) return 'Wrong Data';
  if (/not (been )?(received|paid|credited|got)|no (money|payment)|(didn.?t|did not|haven.?t|have not) (get|got|receive)|കിട്ടിയില്ല|ലഭിച്ചില്ല/i.test(text)) return 'Missing Benefit';
  return 'Delay';
}

/**
 * The assistant answers from stored records and nothing else. It is handed one household's data, so it
 * has no way to reveal another's. It never decides eligibility, gives medical advice or invents facts.
 */
export interface ChatbotContext {
  language: Language;
  schemes: Scheme[];
  household?: Household;
  householdMembers: Member[];
  member?: Member;
  results: EligibilityResult[];
  /** Document list per scheme, from the rule in force. */
  docsByScheme: Record<string, string[]>;
  events: CareEvent[];
  applications: Application[];
  /** The scheme talked about last, so “what documents?” can follow on from it. */
  lastSchemeId?: string;
}

export interface ChatbotResponse {
  text: string;
  tag: ChatTag;
  /** Set when the reply should open a complaint. The caller files it. */
  grievanceText?: string;
  /** The scheme this reply is about. */
  schemeId?: string;
  /** The common doubt this reply answers. */
  doubtId?: string;
  /** Scheme names to offer as buttons when the question was unclear. */
  suggest?: string[];
}

const SELF_HARM = ['suicide', 'suicidal', 'kill myself', 'end my life', 'want to die', 'self harm', 'ആത്മഹത്യ', 'മരിക്കണം', 'ജീവനൊടുക്ക', 'athmahathya', 'aathmahathya', 'marikkanam', 'chavanam'];

const EMERGENCY = [
  'chest pain', 'heart attack', 'cannot breathe', "can't breathe", 'not breathing', 'difficulty breathing', 'breathless',
  'unconscious', 'fainted', 'bleeding', 'stroke', 'seizure', 'fits', 'emergency', 'ambulance', 'accident', 'snake bite', 'snakebite',
  'poison', 'burns', 'labour pain', 'labor pain', '108',
  'നെഞ്ചുവേദന', 'ഹൃദയാഘാതം', 'ശ്വാസം', 'രക്തസ്രാവം', 'ബോധമില്ല', 'ബോധം', 'അത്യാഹിതം', 'അടിയന്തര', 'പാമ്പ്', 'ആംബുലൻസ്', 'പ്രസവവേദന',
  'nenju vedana', 'nenjuvedana', 'nenjuvedhana', 'swasam', 'shwasam', 'raktham', 'raktasravam', 'bodham', 'bodhamilla', 'pambu', 'paambu', 'prasavavedana',
];

const MEDICAL_ADVICE = [
  'diagnose', 'diagnosis', 'medicine', 'medicines', 'tablet', 'tablets', 'pill', 'pills', 'dosage', 'prescribe', 'prescription',
  'treatment', 'cure', 'antibiotic', 'paracetamol', 'insulin', 'should i take', 'stop taking', 'home remedy',
  'fever', 'sick', 'illness', 'headache', 'cough', 'vomiting', 'rash', 'side effect', 'side effects',
  'മരുന്ന്', 'ചികിത്സ', 'ഗുളിക', 'പനി', 'തലവേദന', 'ചുമ', 'ഛർദ്ദി',
  'marunnu', 'marunn', 'gulika', 'pani', 'panikku', 'thalavedana', 'chuma', 'chikitsa',
];

const DECISION = [
  'am i eligible', 'are we eligible', 'is she eligible', 'is he eligible', 'do i qualify', 'do we qualify', 'can i get', 'can we get',
  'will i get', 'will we get', 'approve', 'guarantee', 'promise',
  'കിട്ടുമോ', 'ലഭിക്കുമോ', 'അർഹതയുണ്ടോ', 'അർഹനാണോ', 'അർഹയാണോ',
  'kittumo', 'kittuo', 'labhikkumo', 'arhathayundo', 'arhatha undo',
];

/** Words too common in scheme names to identify one. */
const GENERIC = new Set([
  'pension', 'yojana', 'scheme', 'mission', 'health', 'insurance', 'programme', 'women', 'workers', 'housing', 'national', 'post',
  'matric', 'scholarships', 'house', 'land', 'farm', 'families', 'grant', 'assistance', 'purchase', 'room', 'study', 'marriage', 'bima', 'ഭൂമി', 'ധനസഹായം', 'സഹായം', 'കുടുംബങ്ങൾക്ക്', 'വാങ്ങാൻ', 'ഭവന', 'for', 'and', 'life', 'old', 'age', 'universal', 'പെൻഷൻ', 'പദ്ധതി', 'യോജന', 'മിഷൻ', 'വയസ്സ്', 'കഴിഞ്ഞ',
]);

/** Everyday names people use for schemes. */
const ALIASES: Record<string, string[]> = {
  ignoaps: ['old age pension', 'old age', 'old people', 'old person', 'elderly', 'senior citizen', 'senior citizens', 'വാർദ്ധക്യ', 'വയോജന പെൻഷൻ', 'വയസ്സായ', 'പ്രായമായ', 'vardhakya', 'vayassaya', 'prayamaya'],
  agri_pension: ['farm worker', 'farm workers', 'farm labourer', 'agricultural worker', 'കർഷകത്തൊഴിലാളി', 'karshaka thozhilali'],
  vayomithram: ['mobile clinic', 'വയോമിത്രം'],
  widow_pension: ['widow', 'widows', 'husband died', 'husband passed away', 'husband is dead', 'husband is no more', 'വിധവ', 'ഭർത്താവ് മരിച്ച', 'bharthavu marichu', 'vidhava', 'vidava'],
  unmarried_women_pension: ['single woman', 'single women', 'അവിവാഹിത', 'avivahitha'],
  disability_pension: ['disabled', 'disability', 'handicapped', 'cannot walk', "can't walk", 'blind', 'deaf', 'ഭിന്നശേഷി', 'വികലാംഗ', 'bhinnasheshi', 'vikalanga'],
  aswasakiranam: ['caregiver', 'carer', 'bedridden', 'കിടപ്പുരോഗി', 'kidappu rogi'],
  kasp_pmjay: ['karunya', 'pmjay', 'pm-jay', 'health card', 'health insurance', 'hospital bill', 'hospital bills', 'hospital expenses', 'കാരുണ്യ', 'ഇൻഷുറൻസ്', 'ആശുപത്രി ചെലവ', 'ആശുപത്രി ബിൽ', 'ashupathri chelavu', 'karunya card'],
  ayushman_vay_vandana: ['above 70', 'over 70', '70 years'],
  pmmvy: ['pregnant', 'pregnancy', 'first child', 'ഗർഭിണി', 'garbhini', 'mathru vandana'],
  jsy: ['hospital delivery', 'delivery money', 'പ്രസവ', 'prasavam', 'prasavathinu'],
  life_mission: ['house', 'housing', 'life mission', 'വീട്', 'വീടി', 'ലൈഫ്', 'veedu', 'veed', 'veedinu', 'veedu vekkan'],
  pm_ujjwala: ['gas connection', 'gas', 'gas cylinder', 'gas stove', 'lpg', 'ഗ്യാസ്'],
  pm_kisan: ['farmer', 'farmers', 'kisan', 'കർഷക', 'കൃഷി', 'karshakan', 'karshakar', 'krishi'],
  pm_sym: ['daily wage', 'unorganised worker', 'unorganised workers', 'കൂലിപ്പണി', 'koolippani'],
  egrantz: ['scholarship', 'e-grantz', 'egrantz', 'student', 'students', 'study', 'studies', 'college', 'college fees', 'സ്കോളർഷിപ്പ്', 'പഠന', 'padikkan', 'padanam'],
  sc_marriage: ['marriage assistance', 'വിവാഹ ധനസഹായം'],
  sc_house_repair: ['house repair', 'repair my house', 'house renovation', 'നന്നാക്കാ'],
  sc_study_room: ['study room', 'padanamuri', 'പഠനമുറി'],
  sc_self_employment: ['self employment', 'self-employment', 'സ്വയം തൊഴിൽ'],
  sukanya_samriddhi: ['girl child', 'save for my daughter', 'savings for daughter', 'daughter', 'പെൺകുട്ടി', 'സുകന്യ', 'penkutti'],
};

/** What someone wants to know about a scheme, in English, Malayalam, and Malayalam typed in English letters. */
const ASKS = {
  docs: ['document', 'documents', 'papers', 'certificate', 'certificates', 'proof', 'രേഖകൾ', 'രേഖക', 'എന്ത് രേഖ', 'സർട്ടിഫിക്കറ്റ്', 'rekha', 'rekhakal', 'rekhagal'],
  where: ['where', 'apply', 'how to apply', 'which office', 'എവിടെ', 'അപേക്ഷിക്ക', 'evide', 'evideya', 'evideyanu', 'apekshikkan', 'apekshikkam', 'apekshikkanam', 'apekshikkuka'],
  amount: ['how much', 'amount', 'benefit', 'എത്ര', 'തുക', 'ethra', 'etra', 'thuka'],
  who: ['who can', 'who is eligible', 'who are eligible', 'who gets', 'who will get', 'criteria', 'rules', 'conditions', 'eligibility', 'age limit', 'income limit', 'ആർക്ക്', 'ആർക്കാണ്', 'ആർക്കൊക്കെ', 'യോഗ്യത', 'നിബന്ധന', 'ചട്ടങ്ങൾ', 'പ്രായപരിധി', 'arkku', 'aarkku', 'arkokke', 'aarkokke', 'yogyatha'],
};
const STATUS = ['application status', 'applications', 'status', 'payment', 'paid', 'my application', 'money come', 'money came', 'my money', 'money credited', 'pension come', 'pension credited',
  'പണം വന്ന', 'പൈസ വന്ന', 'തുക വന്ന', 'പെൻഷൻ വന്ന', 'അപേക്ഷയുടെ', 'അപേക്ഷ എന്താ', 'നില എന്ത', 'paisa vanno', 'panam vanno', 'pension vanno', 'apekshayude'];
const COMPLAIN = ['complain', 'to complain', 'make a complaint', 'file a complaint', 'log a complaint', 'raise a complaint', 'parathi', 'paraathi', 'parathi parayanam'];
const GREETING = /^(hi+|hello+|hey+|good (morning|afternoon|evening)|namaste|namaskaram|നമസ്കാരം|നമസ്തേ|ഹലോ|ഹായ്)( there| sir| madam| bro)?[\s!.,]*$/;
const THANKS = /^(ok(ay)? )?(thank you|thanks|thank u|nanni|നന്ദി)( very much| so much| bro)?[\s!.,]*$/;
const ABOUT = ['what can you do', 'who are you', 'what do you do', 'how can you help', 'what can i ask', 'can you help me', 'help me', 'doubt', 'doubts', 'a question', 'are you a robot', 'are you human', 'സംശയ', 'samshayam', 'samsayam', 'നിങ്ങൾ ആരാണ്', 'എന്ത് ചെയ്യാൻ കഴിയും', 'എന്ത് ചോദിക്കാം', 'സഹായിക്കാമോ', 'sahayikkamo', 'nee aara', 'ningal aaranu'];
/** Money words. They tell “free treatment card” from “what treatment do I need”. */
const COST = ['free', 'card', 'insurance', 'cost', 'charge', 'pay', 'expense', 'expensive', 'bill', 'money', 'lakh', 'sowjanyam', 'paisa', 'panam', 'chelavu', 'സൗജന്യ', 'പണ', 'പൈസ', 'ചെലവ', 'കാർഡ്', 'ഇൻഷുറൻസ്'];
/** Taken out before looking for symptoms and drug names. */
const CARE_WORDS = /\b(treatment|medicines?|chikitsa|marunnu)\b|ചികിത്സ|മരുന്ന്/g;
const HEALTH_COVER = ['kasp_pmjay', 'ayushman_vay_vandana', 'vayomithram'];
const NEIGHBOUR = /\b(is|are|does|do|did|has|have) (my |our |the )?neighbou?rs?\b|\bneighbou?r.?s\b|അയൽ|\bayal/;
const asksForList = (q: string) =>
  /\b(what|which|any|list|show)\b.*\b(schemes?|benefits|help|pensions?)\b/.test(q) || /\b(my|our) schemes\b/.test(q) ||
  /(ഏതൊക്കെ|എന്തൊക്കെ|ഏതെല്ലാം|എന്തെല്ലാം|ഏത്|എന്ത്).*(പദ്ധതി|ആനുകൂല്യ|സഹായ|പെൻഷൻ)/.test(q) ||
  /\b(eth?okke|enthokke|enthoke|ethellam|enthellam|enthu|ethu)\b.*(pad?dhathi|scheme|sahayam|anukoolyam|pension|kittum)/.test(q);

/** Older Malayalam keyboards write some letters as two characters and an invisible joiner. */
const CHILLU: Record<string, string> = { '\u0D23': '\u0D7A', '\u0D28': '\u0D7B', '\u0D30': '\u0D7C', '\u0D32': '\u0D7D', '\u0D33': '\u0D7E' };
const tidy = (text: string) => text.toLowerCase().replace(/([ണനരലള])\u0D4D\u200D/g, (_, c: string) => CHILLU[c]).replace(/[\u200B-\u200D]/g, '').replace(/\s+/g, ' ');

const hasMalayalam = (s: string) => /[\u0D00-\u0D7F]/.test(s);

/** English matches whole words, so "secure" is not "cure". Malayalam joins endings to words, so it matches parts. */
function mentions(query: string, terms: string[]): boolean {
  return terms.some((term) => {
    if (hasMalayalam(term)) return query.includes(term);
    const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${safe}($|[^a-z0-9])`).test(query);
  });
}

export function matchScheme(query: string, schemes: Scheme[]): Scheme | undefined {
  let best: Scheme | undefined;
  let bestScore = 0;
  for (const s of schemes) {
    const name = s.name.toLowerCase();
    let score = 0;
    if (query.includes(name) || (s.nameMl && query.includes(s.nameMl))) score += 100;
    if (mentions(query, [s.id.replace(/_/g, ' ')])) score += 50;
    if (mentions(query, ALIASES[s.id] ?? [])) score += 30;
    for (const word of `${name} ${s.nameMl}`.split(/[\s/()\-–+,]+/)) {
      if (word.length >= 3 && mentions(query, [word])) score += GENERIC.has(word) ? 1 : 10;
    }
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return bestScore >= 10 ? best : undefined;
}

const STATUS_ML: Record<string, string> = {
  recommended: 'ശുപാർശ ചെയ്തു', applied: 'അപേക്ഷിച്ചു', verified: 'പരിശോധിച്ചു', sanctioned: 'അനുവദിച്ചു', paid: 'തുക ലഭിച്ചു',
};

export function generateChatbotReply(queryRaw: string, ctx: ChatbotContext): ChatbotResponse {
  const query = queryRaw.trim();
  const q = tidy(query);
  const ml = ctx.language === 'ml' || hasMalayalam(query);
  const lang: Language = ml ? 'ml' : 'en';
  const say = (en: string, mal: string) => (ml ? mal : en);
  const nameOf = (id: string) => ctx.householdMembers.find((m) => m.id === id)?.name ?? '';
  const handoff = (en: string, mal: string): ChatbotResponse => ({ tag: 'HANDOFF', text: say(en, mal) });

  // 1. Safety comes before everything else, whatever else the message says.
  if (mentions(q, SELF_HARM)) {
    return {
      tag: 'EMERGENCY',
      text: say(
        'I’m really sorry you are going through this. You don’t have to face it alone. Please call Tele-MANAS on 14416 now. It is free and open day and night. If there is danger right now, call 108, and stay with someone you trust.',
        'നിങ്ങൾ ഈ വിഷമത്തിലൂടെ കടന്നുപോകുന്നതിൽ വളരെ സങ്കടമുണ്ട്. നിങ്ങൾ ഒറ്റയ്ക്കല്ല. ദയവായി ഇപ്പോൾ തന്നെ ടെലി-മനസ് 14416 എന്ന നമ്പറിൽ വിളിക്കുക. ഇത് സൗജന്യമാണ്, 24 മണിക്കൂറും ലഭ്യമാണ്. ഉടൻ അപകടമുണ്ടെങ്കിൽ 108 വിളിക്കുക, വിശ്വാസമുള്ള ഒരാളോടൊപ്പം ഇരിക്കുക.'
      ),
    };
  }
  // “Accident insurance” is a scheme, not an accident.
  if (mentions(q.replace(/\baccident(al)? (insurance|cover|policy)\b/g, 'insurance'), EMERGENCY)) {
    return {
      tag: 'EMERGENCY',
      text: say(
        'This may be an emergency. Call 108 now for an ambulance, or go to the nearest hospital. I can’t help with emergencies here.',
        'ഇത് അടിയന്തര സാഹചര്യമാകാം. ഉടൻ 108 വിളിക്കുക, അല്ലെങ്കിൽ അടുത്തുള്ള ആശുപത്രിയിൽ പോകുക. അടിയന്തര സഹായം നൽകാൻ എനിക്ക് കഴിയില്ല.'
      ),
    };
  }

  // 2. A complaint is taken down in the person's own words, even if it mentions medicines or eligibility.
  if (/^(complaint|grievance|പരാതി)(\s|:|$)/i.test(q) || mentions(q, COMPLAIN) || q.includes('പരാതി')) {
    const text = query.replace(/^(complaint|grievance|പരാതി)\s*:?\s*/i, '').trim();
    if (!text || mentions(q, COMPLAIN)) {
      return handoff(
        'Type “Complaint:” followed by what went wrong, and I will send it to the panchayat.',
        '“പരാതി:” എന്നെഴുതി പ്രശ്നം വിവരിക്കുക. ഞാൻ അത് പഞ്ചായത്തിന് കൈമാറാം.'
      );
    }
    if (!ctx.household) return handoff('Choose a household first, so the complaint is filed for the right family.', 'ആദ്യം കുടുംബം തിരഞ്ഞെടുക്കുക.');
    return {
      tag: 'GRIEVANCE',
      grievanceText: text,
      text: say(
        `Your complaint has been recorded for the panchayat: “${text}”. You can follow it under Grievances.`,
        `നിങ്ങളുടെ പരാതി പഞ്ചായത്തിനായി രേഖപ്പെടുത്തി: “${text}”. പരാതികൾ എന്ന ഭാഗത്ത് നില കാണാം.`
      ),
    };
  }

  // 3. Refill dates are a stored fact. Anything else about medicines is advice.
  if (mentions(q, ['refill']) || q.includes('മരുന്ന് തീയതി')) {
    const refills = ctx.events.filter((e) => e.kind === 'refill');
    if (refills.length > 0) {
      return {
        tag: 'ANSWER',
        text: refills
          .map((e) => say(`${nameOf(e.memberId)}: next medicine refill on ${formatDate(e.dueDate)}.`, `${nameOf(e.memberId)}: അടുത്ത മരുന്ന് വാങ്ങേണ്ടത് ${formatDate(e.dueDate, 'ml')}.`))
          .join('\n'),
      };
    }
  }
  const guesses = understand(q);
  const [top, second] = guesses;
  const clear = !!top && top.score - (second?.score ?? 0) >= 0.1;
  const healthCover = clear && top.score >= 0.5 && HEALTH_COVER.includes(top.topic) && mentions(q, COST) && !mentions(q.replace(CARE_WORDS, ''), MEDICAL_ADVICE);
  // “Pani” is fever, but “pani cheyyuka” and “pani edukkuka” are to work.
  if (mentions(q.replace(/\bpani (?=chey|edu)/g, ''), MEDICAL_ADVICE) && !healthCover) {
    return {
      tag: 'REFUSED',
      text: say(
        'I can’t suggest medicines or say what an illness might be. Please see a doctor at the health centre or ask your field officer. In an emergency, call 108.',
        'മരുന്ന് നിർദ്ദേശിക്കാനോ രോഗം പറയാനോ എനിക്ക് കഴിയില്ല. ആരോഗ്യ കേന്ദ്രത്തിലെ ഡോക്ടറെയോ ഫീൽഡ് ഓഫീസറെയോ കാണുക. അടിയന്തരമെങ്കിൽ 108 വിളിക്കുക.'
      ),
    };
  }

  // 4. Small talk.
  const offer = say(
    'You can ask me about a scheme: how much it gives, who can get it, which documents it needs and where to apply. I can also tell you vaccine dates and application status.',
    'പദ്ധതികളെക്കുറിച്ച് ചോദിക്കാം: എത്ര കിട്ടും, ആർക്ക് കിട്ടും, എന്തൊക്കെ രേഖകൾ വേണം, എവിടെ അപേക്ഷിക്കണം. വാക്സിൻ തീയതിയും അപേക്ഷയുടെ നിലയും പറയാം.'
  );
  if (GREETING.test(q)) return { tag: 'ANSWER', text: `${say('Hello!', 'നമസ്കാരം!')} ${offer}` };
  if (THANKS.test(q)) return { tag: 'ANSWER', text: say('You’re welcome. Ask me anything else about the schemes.', 'സന്തോഷം. പദ്ധതികളെക്കുറിച്ച് ഇനിയും ചോദിക്കാം.') };
  if (mentions(q, ABOUT)) return { tag: 'ANSWER', text: offer };

  if (NEIGHBOUR.test(q)) return handoff('I can only talk about this family. I can’t share anything about another household.', 'ഈ കുടുംബത്തെക്കുറിച്ച് മാത്രമേ എനിക്ക് പറയാനാകൂ. മറ്റൊരു കുടുംബത്തിന്റെ വിവരങ്ങൾ പങ്കുവയ്ക്കാനാവില്ല.');

  // What the question is about: a full scheme name first, then what the examples taught, then keywords.
  const schemeOf = (id?: string) => ctx.schemes.find((s) => s.id === id);
  const full = ctx.schemes.find((s) => q.includes(s.name.toLowerCase()) || q.includes(s.nameMl));
  const keyword = matchScheme(q, ctx.schemes);
  const learned = top && top.score >= 0.35 ? schemeOf(top.topic) : undefined;
  // A short follow-up such as “what about owning land” is about the scheme just discussed.
  const last = schemeOf(ctx.lastSchemeId);
  const followsOn = !!last && !keyword && q.split(' ').length <= 6 && !!officialText(last.id, q)?.exact;
  const named = followsOn ? undefined : full ?? (clear && top.score >= 0.5 ? learned : undefined) ?? keyword ?? learned;
  /** They described a situation and never named the scheme. */
  const described = !!named && named !== keyword;
  const asks = (Object.keys(ASKS) as (keyof typeof ASKS)[]).filter((k) => mentions(q, ASKS[k]));
  const listed = asksForList(q);
  const status = mentions(q, STATUS);
  const scheme = named ?? ((asks.length > 0 || asksOfficial(q)) && !listed && !status ? last : undefined);

  /** The result already worked out by the rules, with the reasons. */
  const onRecord = (scheme: Scheme): string | undefined => {
    const member = ctx.member;
    const result = ctx.results.find((r) => r.scheme.id === scheme.id);
    if (!result || !member) return undefined;
    const title = ml ? scheme.nameMl : scheme.name;
    const lines = (status: 'pass' | 'fail') =>
      result.checks.filter((c) => c.status === status).map((c) => `• ${ml ? describeCondition(c.condition, 'ml', c.group === 'none') : c.condition.label}`);
    if (result.outcome === 'eligible') {
      const closed = scheme.availability !== 'open';
      return `${say(`On record, ${member.name} meets the rules for ${title}:`, `രേഖ പ്രകാരം ${member.name} – ${title} – ചട്ടങ്ങൾ പാലിക്കുന്നു:`)}\n${lines('pass').join('\n')}${closed ? `\n${(ml ? scheme.statusNoteMl : scheme.statusNote) ?? ''}` : `\n${say('The panchayat makes the final decision.', 'അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.')}`}`;
    }
    if (result.outcome === 'missing_info') {
      const asks = result.missingFields.map((f) => {
        const [scope, field] = f.split('.');
        const def = findField(scope, field);
        return `• ${(ml ? def?.ml : def?.en) ?? field}`;
      });
      return `${say(`Some details about ${member.name} are still needed before ${title} can be checked:`, `${member.name} – ${title} പരിശോധിക്കാൻ ഈ വിവരങ്ങൾ കൂടി വേണം:`)}\n${asks.join('\n')}`;
    }
    return `${say(`On record, ${member.name} does not meet these rules for ${title}:`, `രേഖ പ്രകാരം ${member.name} – ${title} – ഈ ചട്ടങ്ങൾ പാലിക്കുന്നില്ല:`)}\n${lines('fail').join('\n')}`;
  };

  // Common doubts. How to apply and missing papers are answered better by the scheme itself, when one is named.
  const doubt = clear && top.score >= 0.4 ? DOUBTS[top.topic] : undefined;
  const aboutScheme = ['how_apply', 'no_document'].includes(top?.topic ?? '') && !!(keyword ?? (asks.length > 0 ? last : undefined));
  // “Has my money come?” is about their application. “When will it come?” is a doubt.
  const wantsStatus = status && ['how_long', 'who_decides'].includes(top?.topic ?? '') && !/\b(how|when|who|why|ethra|eppol|aaranu)\b|എത്ര|എപ്പോ|ആര/.test(q);
  if (doubt && !aboutScheme && !wantsStatus) return { tag: 'ANSWER', doubtId: top.topic, text: pick(lang, doubt) };

  // 5. Never a decision or a promise, but give the result already on record.
  if (mentions(q, DECISION) && !listed && !(scheme && mentions(q, ['how much', 'എത്ര', 'ethra']))) {
    const record = scheme && onRecord(scheme);
    const someoneElse = ctx.householdMembers.length > 1 ? `\n${say('Asking for someone else? Tap their name at the top, then ask again.', 'മറ്റൊരാൾക്ക് വേണ്ടിയാണോ? മുകളിൽ അവരുടെ പേര് തൊട്ട് വീണ്ടും ചോദിക്കുക.')}` : '';
    if (record) return { tag: 'REFUSED', schemeId: scheme.id, text: `${say('I can’t promise a benefit. The panchayat decides.', 'ആനുകൂല്യം ഉറപ്പുനൽകാൻ എനിക്ക് കഴിയില്ല. തീരുമാനിക്കുന്നത് പഞ്ചായത്താണ്.')} ${record}${someoneElse}` };
    return {
      tag: 'REFUSED',
      text: say(
        `I can’t decide who is eligible or promise a benefit. The scheme rules do that, from the details your field officer recorded, and the panchayat confirms it.`,
        'അർഹത തീരുമാനിക്കാനോ ആനുകൂല്യം ഉറപ്പുനൽകാനോ എനിക്ക് കഴിയില്ല. ഫീൽഡ് ഓഫീസർ രേഖപ്പെടുത്തിയ വിവരങ്ങൾ വെച്ച് പദ്ധതിയുടെ ചട്ടങ്ങളാണ് അത് നിശ്ചയിക്കുന്നത്; പഞ്ചായത്ത് സ്ഥിരീകരിക്കും.'
      ),
    };
  }

  // 6. Vaccine and check-up dates. "VACCINE" on its own is the SMS keyword.
  const sms = q.match(/^(?:sms\s*:?\s*)?(vaccine|schemes)$/)?.[1];
  const aboutVaccines = named?.id === 'uip' && (full === named || mentions(q, COST));
  if (sms === 'vaccine' || !aboutVaccines && mentions(q, ['vaccine', 'vaccines', 'vaccination', 'immunization', 'immunisation', 'injection', 'injections', 'dose', 'checkup', 'check-up', 'vaksin', 'kuthivep', 'kuthiveppu', 'വാക്സിൻ', 'കുത്തിവയ്', 'കുത്തിവെ'])) {
    const upcoming = ctx.events
      .filter((e) => (e.kind === 'vaccine' || e.kind === 'anc') && (isOpen(e) || (e.status === 'Scheduled' && !e.waitingFor)))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
      .slice(0, 4);
    const tag: ChatTag = sms ? 'SMS' : 'ANSWER';
    if (upcoming.length === 0) return { tag, text: say('No vaccine or check-up is due in this household.', 'ഈ കുടുംബത്തിൽ ഇപ്പോൾ വാക്സിനോ പരിശോധനയോ ബാക്കിയില്ല.') };
    return {
      tag,
      text: upcoming
        .map((e) =>
          say(
            `${nameOf(e.memberId)}: ${e.title}, ${e.daysOverdue > 0 ? `was due ${formatDate(e.dueDate)}` : `due ${formatDate(e.dueDate)}`}`,
            `${nameOf(e.memberId)}: ${e.titleMl}, ${formatDate(e.dueDate, 'ml')}${e.daysOverdue > 0 ? ' (വൈകി)' : ''}`
          )
        )
        .join('\n'),
    };
  }

  // 7. A question the official page answers directly, such as an income or land limit.
  if (scheme && !described && asks.length === 0 && !status && officialText(scheme.id, q)?.exact && (scheme !== named || /\?|\b(what|how|can|should|if|limit|rules?)\b|എത്ര|പരിധി|ആകാമോ|ഉണ്ടെങ്കിൽ/.test(q))) {
    return { tag: 'ANSWER', schemeId: scheme.id, text: `${ml ? scheme.nameMl : scheme.name}\n${say('The official page says this:', 'ഔദ്യോഗിക പേജിൽ പറയുന്നത്:')}` };
  }

  // One thing about one scheme.
  if (scheme && asks.length > 0 && !status) {
    const lines: string[] = [];
    if (asks.includes('amount')) lines.push(`${say('Benefit', 'ആനുകൂല്യം')}: ${ml ? scheme.benefitMl : scheme.benefit}`);
    if (asks.includes('who')) {
      const checks = ctx.results.find((r) => r.scheme.id === scheme.id)?.checks ?? [];
      const rules = (group: RuleGroup) => checks.filter((c) => c.group === group).map((c) => `• ${ml ? describeCondition(c.condition, 'ml', group === 'none') : c.condition.label}`);
      if (rules('all').length || rules('none').length) lines.push(say('Must meet all of these:', 'ഇവയെല്ലാം വേണം:'), ...rules('all'), ...rules('none'));
      if (rules('any').length) lines.push(say('And at least one of these:', 'ഇവയിലൊന്നെങ്കിലും വേണം:'), ...rules('any'));
    }
    if (asks.includes('docs')) lines.push(`${say('Documents', 'രേഖകൾ')}: ${(ctx.docsByScheme[scheme.id] ?? []).map((d) => docLabel(d, lang)).join(', ')}`);
    if (asks.includes('where')) lines.push(`${say('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}: ${scheme.whereToApply}`);
    const note = ml ? scheme.statusNoteMl : scheme.statusNote;
    if (note) lines.push(`${say('Note', 'കുറിപ്പ്')}: ${note}`);
    return { tag: 'ANSWER', schemeId: scheme.id, text: [ml ? scheme.nameMl : scheme.name, ...lines].join('\n') };
  }

  // "Any pension?" could mean several, so name them all instead of guessing.
  if (!named && !status && mentions(q, ['pension', 'pensions', 'പെൻഷൻ'])) {
    const pensions = ctx.schemes.filter((s) => s.isSocialPension).map((s) => `• ${ml ? s.nameMl : s.name}`);
    return { tag: 'ANSWER', text: `${say('These are the pensions I know:', 'എനിക്ക് അറിയാവുന്ന പെൻഷനുകൾ:')}\n${pensions.join('\n')}\n${say('Ask me about any one of them.', 'ഇതിൽ ഏതിനെക്കുറിച്ചും ചോദിക്കാം.')}` };
  }

  // 8. Every scheme the app knows, then the ones on record for this person.
  if (/\b(all( the)?|how many|total) schemes\b/.test(q) || /(എല്ലാ|എത്ര) പദ്ധതി/.test(q)) {
    const groups = Array.from(new Set(ctx.schemes.map((s) => s.category))).map(
      (c) => `\n${pick(lang, CATEGORY_TEXT[c])}\n${ctx.schemes.filter((s) => s.category === c).map((s) => `• ${ml ? s.nameMl : s.name}`).join('\n')}`
    );
    return { tag: 'ANSWER', text: `${say(`I know ${ctx.schemes.length} schemes:`, `എനിക്ക് അറിയാവുന്ന ${ctx.schemes.length} പദ്ധതികൾ:`)}\n${groups.join('\n')}` };
  }
  const wantsList = sms === 'schemes' || (listed && !named && !status);
  const wantsReason = mentions(q, ['why', 'reason', 'reasons', 'eligible', 'not eligible']) || q.includes('കാരണം') || q.includes('എന്തുകൊണ്ട്') || mentions(q, ['enthukondu', 'enthukond', 'karanam']);
  if (wantsReason && scheme) {
    const text = onRecord(scheme);
    if (text) return { tag: 'ANSWER', schemeId: scheme.id, text };
  }
  if (wantsList || (wantsReason && !scheme)) {
    if (!ctx.member) return handoff('Choose a household member first.', 'ആദ്യം കുടുംബാംഗത്തെ തിരഞ്ഞെടുക്കുക.');
    const open = ctx.results.filter((r) => r.outcome === 'eligible' && r.scheme.availability === 'open').slice(0, 5);
    const tag: ChatTag = sms ? 'SMS' : 'ANSWER';
    if (open.length === 0) return { tag, text: say(`No scheme on record matches ${ctx.member.name} yet.`, `${ctx.member.name} – പൊരുത്തപ്പെടുന്ന പദ്ധതികൾ രേഖയിലില്ല.`) };
    return {
      tag,
      text: `${say(`Schemes matched on record for ${ctx.member.name}:`, `${ctx.member.name} – രേഖ പ്രകാരം പൊരുത്തപ്പെടുന്ന പദ്ധതികൾ:`)}\n${open.map((r, i) => `${i + 1}. ${ml ? r.scheme.nameMl : r.scheme.name}`).join('\n')}`,
    };
  }

  // 9. Application status, this household only.
  if (status || mentions(q, ['application', 'apeksha']) || q.includes('അപേക്ഷ')) {
    const apps = scheme ? ctx.applications.filter((a) => a.schemeId === scheme.id) : ctx.applications;
    if (apps.length === 0) return { tag: 'ANSWER', text: say('There is no application on record for this household.', 'ഈ കുടുംബത്തിന് രേഖയിൽ അപേക്ഷകളില്ല.') };
    return {
      tag: 'ANSWER',
      text: apps
        .slice(0, 5)
        .map((a) => {
          const s = ctx.schemes.find((x) => x.id === a.schemeId);
          const since = a.history[a.history.length - 1]?.on;
          return say(
            `${nameOf(a.memberId)}, ${s?.name ?? a.schemeId}: ${a.status} since ${formatDate(since)}`,
            `${nameOf(a.memberId)}, ${s?.nameMl ?? a.schemeId}: ${STATUS_ML[a.status]} (${formatDate(since, 'ml')})`
          );
        })
        .join('\n'),
    };
  }

  // 10. What a scheme is, straight from the catalogue.
  if (scheme) {
    const docs = (ctx.docsByScheme[scheme.id] ?? []).map((d) => docLabel(d, lang)).join(', ');
    const about = SCHEME_ABOUT[scheme.id];
    const note = ml ? scheme.statusNoteMl : scheme.statusNote;
    return {
      tag: 'ANSWER',
      schemeId: scheme.id,
      text: [
        described && say('This scheme may fit what you describe:', 'നിങ്ങൾ പറഞ്ഞതിന് ഈ പദ്ധതി ചേർന്നേക്കാം:'),
        ml ? scheme.nameMl : scheme.name,
        about && `${pick(lang, about)}\n`,
        `${say('Benefit', 'ആനുകൂല്യം')}: ${ml ? scheme.benefitMl : scheme.benefit}`,
        docs && `${say('Documents', 'രേഖകൾ')}: ${docs}`,
        `${say('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}: ${scheme.whereToApply}`,
        note && `${say('Note', 'കുറിപ്പ്')}: ${note}`,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  // Close, but not close enough to answer. Offer the nearest schemes instead of guessing.
  const near = top?.topic === 'none' ? [] : guesses.filter((g) => g.score >= 0.2).slice(0, 2).flatMap((g) => schemeOf(g.topic) ?? []);
  if (near.length > 0) {
    const names = near.map((s) => (ml ? s.nameMl : s.name));
    return { ...handoff(`I’m not sure I understood. Did you mean one of these?\n${names.map((n) => `• ${n}`).join('\n')}`, `എനിക്ക് ശരിക്ക് മനസ്സിലായില്ല. ഇതാണോ ഉദ്ദേശിച്ചത്?\n${names.map((n) => `• ${n}`).join('\n')}`), suggest: names };
  }

  if (asks.length > 0) return handoff('Which scheme do you mean? For example: “documents for widow pension”.', 'ഏത് പദ്ധതിയെക്കുറിച്ചാണ്? ഉദാഹരണം: “വിധവാ പെൻഷന് എന്തൊക്കെ രേഖകൾ വേണം?”');

  // 11. Not in the records, so say so.
  return handoff(
    'I don’t have that in my records, and I won’t guess. Please contact your field officer. I can help with schemes, documents, vaccine dates and application status.',
    'ഇതിനെക്കുറിച്ച് എന്റെ രേഖകളിൽ വിവരമില്ല; ഞാൻ ഊഹിക്കില്ല. ദയവായി ഫീൽഡ് ഓഫീസറെ ബന്ധപ്പെടുക. പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതി, അപേക്ഷയുടെ നില എന്നിവ ചോദിക്കാം.'
  );
}
