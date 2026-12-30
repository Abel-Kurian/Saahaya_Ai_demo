import {
  Application,
  CareEvent,
  ChatTag,
  EligibilityResult,
  EligibilityRule,
  Household,
  Language,
  Member,
  Scheme,
} from '../types/models';
import { formatDate } from '../utils/dates';
import { isOpen } from './careSchedule';
import { docLabel } from './documents';
import { describeCondition, findField } from './fields';
import { HelplineId, helplineText } from './helplines';
import { normalise } from './nlu/text';
import { Intent, understand } from './nlu/understand';
import { groupsOf } from './nlu/wordGroups';

/**
 * The assistant. A small trained model (nlu/understand.ts) works out what a message is for and which scheme it
 * is about. Every fact in a reply still comes from stored records: the model picks the question, never the answer.
 *
 * It is handed one household's data, so it has no way to reveal another's. It never decides eligibility, gives
 * medical advice or invents facts. Danger words are checked by fixed lists as well as by the model, so the
 * model can add an emergency but never talk the assistant out of one.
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
  /** The rule in force per scheme, for "who can get it?". */
  rulesByScheme?: Record<string, EligibilityRule | undefined>;
  events: CareEvent[];
  applications: Application[];
}

export interface ChatbotResponse {
  text: string;
  tag: ChatTag;
  /** Set when the reply should open a complaint. The caller files it. */
  grievanceText?: string;
  /** Numbers to show as call buttons, most important first. */
  calls?: HelplineId[];
  /** Questions to offer as buttons. Tapping one sends it. */
  asks?: string[];
  /** Hand this back with the next message, so follow-up questions make sense. */
  memory: ChatMemory;
}

/** What the conversation is about so far. Kept on screen only, never saved. */
export interface ChatMemory {
  schemeId?: string;
  /** The assistant has asked something and is waiting for the reply. */
  waitingFor?: { kind: 'complaint' } | { kind: 'send_complaint'; text: string };
}

const SELF_HARM = ['suicide', 'suicidal', 'kill myself', 'end my life', 'want to die', 'self harm', 'suicide note', 'goodbye letter', 'goodbye note', 'dont want to live', "don't want to live", 'marikkan thonnunnu', 'jeevikkanda', 'ആത്മഹത്യ', 'മരിക്കണം', 'ജീവനൊടുക്ക'];

const EMERGENCY = [
  'chest pain', 'heart attack', 'cannot breathe', "can't breathe", 'not breathing', 'difficulty breathing', 'breathless',
  'unconscious', 'fainted', 'bleeding', 'stroke', 'seizure', 'fits', 'emergency', 'ambulance', 'accident', 'sos', 'snake bite', 'snakebite',
  'poison', 'burns', 'labour pain', 'labor pain', '108',
  'നെഞ്ചുവേദന', 'ഹൃദയാഘാതം', 'ശ്വാസം', 'രക്തസ്രാവം', 'ബോധമില്ല', 'ബോധം', 'അത്യാഹിതം', 'അടിയന്തര', 'പാമ്പ്', 'ആംബുലൻസ്', 'പ്രസവവേദന',
];

const MEDICAL_ADVICE = [
  'diagnose', 'diagnosis', 'medicine', 'medicines', 'tablet', 'tablets', 'pill', 'pills', 'dosage', 'prescribe', 'prescription',
  'treatment', 'cure', 'antibiotic', 'paracetamol', 'insulin', 'should i take', 'stop taking', 'home remedy',
  'fever', 'headache', 'cough', 'vomiting', 'rash', 'side effect', 'side effects',
  'മരുന്ന്', 'ചികിത്സ', 'ഗുളിക', 'പനി', 'തലവേദന', 'ചുമ', 'ഛർദ്ദി',
];

const DECISION = [
  'am i eligible', 'are we eligible', 'is she eligible', 'is he eligible', 'do i qualify', 'do we qualify', 'can i get', 'can we get',
  'will i get', 'will we get', 'approve', 'guarantee', 'promise',
  'കിട്ടുമോ', 'ലഭിക്കുമോ', 'അർഹതയുണ്ടോ', 'അർഹനാണോ', 'അർഹയാണോ',
];

/** Words too common in scheme names to identify one. */
const GENERIC = new Set([
  'pension', 'yojana', 'scheme', 'mission', 'health', 'insurance', 'programme', 'women', 'workers', 'housing', 'national', 'post',
  'matric', 'scholarships', 'old', 'age', 'universal', 'പെൻഷൻ', 'പദ്ധതി', 'യോജന', 'മിഷൻ', 'വയസ്സ്', 'കഴിഞ്ഞ',
]);

/** Everyday names people use for schemes. */
const ALIASES: Record<string, string[]> = {
  ignoaps: ['old age pension', 'വാർദ്ധക്യകാല', 'വയോജന പെൻഷൻ'],
  life_mission: ['house', 'housing', 'life mission', 'വീട്', 'ലൈഫ്'],
  pm_ujjwala: ['gas connection', 'lpg', 'ഗ്യാസ്'],
  egrantz: ['scholarship', 'e-grantz', 'സ്കോളർഷിപ്പ്'],
  kasp_pmjay: ['karunya', 'pmjay', 'pm-jay', 'health card', 'കാരുണ്യ'],
  widow_pension: ['വിധവ'],
};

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


const ABUSE = [
  'beats me', 'hits me', 'beating me', 'hitting me', 'slaps me', 'domestic violence', 'molested', 'molest', 'raped', 'rape', 'dowry', 'child abuse', 'child marriage',
  'thallunnu', 'upadravikkunnu', 'തല്ലുന്നു', 'അടിക്കുന്നു', 'ഉപദ്രവിക്കുന്നു', 'പീഡനം', 'പീഡിപ്പി', 'ബാലവിവാഹം',
];
const CHILD = ['child', 'children', 'kid', 'baby', 'daughter', 'son', 'girl', 'boy', 'school', 'stepfather', 'teacher', 'kutti', 'kuttiye', 'mole', 'mone', 'കുട്ടി', 'കുഞ്ഞ', 'മകൾ', 'മകള', 'മകൻ', 'ബാല'];

/** Word groups that mean danger together, whatever the exact words: "cobra" and "bit", "wife" and "labour pains". */
const DANGER_PAIRS = [
  ['bitingAnimal', 'bite'], ['person', 'fell'], ['person', 'notResponding'], ['person', 'poison'], ['person', 'burn'], ['person', 'breath'],
  ['chest', 'pain'], ['labour', 'pain'], ['pregnant', 'pain'], ['person', 'accident'], ['blood', 'person'],
];
const ABUSE_PAIRS = [['person', 'hit'], ['person', 'cruelty']];

/** The model may raise an alarm on less evidence than it needs for anything else. */
const ALARM = 0.3;
const WORRY = 0.12;
/** Below this the assistant says it is not sure instead of guessing. */
const SURE = 0.3;

const ABOUT_SCHEME: Intent[] = ['scheme_info', 'scheme_benefit', 'scheme_documents', 'scheme_apply', 'scheme_rules', 'eligibility'];

export function generateChatbotReply(queryRaw: string, ctx: ChatbotContext, memory: ChatMemory = {}): ChatbotResponse {
  const query = queryRaw.trim();
  const q = query.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
  const ml = ctx.language === 'ml' || hasMalayalam(query);
  const lang: Language = ml ? 'ml' : 'en';
  const say = (en: string, mal: string) => (ml ? mal : en);
  const nameOf = (id: string) => ctx.householdMembers.find((m) => m.id === id)?.name ?? '';
  const titleOf = (s: Scheme) => (ml ? s.nameMl : s.name);

  const heard = understand(query);
  const chance = (i: Intent) => heard.intents.find((g) => g.label === i)?.p ?? 0;
  /** An alarm needs something the model recognises. A lone "hiya" is mostly unknown letters, not an emergency. */
  const alarmed = (i: Intent) => chance(i) >= (query.includes(' ') ? ALARM : 0.7) && heard.known >= 0.2;
  const best = heard.intents[0] ?? { label: 'other' as Intent, p: 0 };

  /** Remembers the scheme, forgets anything it was waiting for. */
  let keep: ChatMemory = { schemeId: memory.schemeId };
  const reply = (tag: ChatTag, text: string, extra: Partial<ChatbotResponse> = {}): ChatbotResponse => ({ tag, text, memory: keep, ...extra });

  const ASK = {
    docs: say('What documents are needed?', 'എന്തൊക്കെ രേഖകൾ വേണം?'),
    apply: say('Where do I apply?', 'എവിടെ അപേക്ഷിക്കണം?'),
    amount: say('How much is it?', 'തുക എത്ര?'),
    rules: say('Who can get it?', 'ആർക്കൊക്കെ കിട്ടും?'),
    mine: say('Which schemes match?', 'ഏതൊക്കെ പദ്ധതി?'),
    status: say('Application status', 'അപേക്ഷയുടെ നില'),
    vaccine: say('Next vaccine due', 'അടുത്ത വാക്സിൻ'),
    call: say('Phone numbers for help', 'സഹായത്തിന് ഫോൺ നമ്പർ'),
    complaint: say('I have a complaint', 'എനിക്കൊരു പരാതിയുണ്ട്'),
  };

  // 1. Safety comes before everything else, whatever else the message says.
  const groups = new Set(normalise(query).split(' ').flatMap(groupsOf));
  const together = (pairs: string[][]) => pairs.some((p) => p.every((g) => groups.has(g)));
  const crisis = mentions(q, SELF_HARM) || alarmed('self_harm');
  const abuse = mentions(q, ABUSE) || together(ABUSE_PAIRS) || alarmed('abuse');
  const dangerWord = mentions(q, EMERGENCY) || together(DANGER_PAIRS);
  if (crisis) {
    keep = {};
    return reply(
      'EMERGENCY',
      say(
        'I’m really sorry you are going through this. You don’t have to face it alone. Please call Tele-MANAS on 14416 now. It is free and open day and night. If there is danger right now, call 108, and stay with someone you trust.',
        'നിങ്ങൾ ഈ വിഷമത്തിലൂടെ കടന്നുപോകുന്നതിൽ വളരെ സങ്കടമുണ്ട്. നിങ്ങൾ ഒറ്റയ്ക്കല്ല. ദയവായി ഇപ്പോൾ തന്നെ ടെലി-മനസ് 14416 എന്ന നമ്പറിൽ വിളിക്കുക. ഇത് സൗജന്യമാണ്, 24 മണിക്കൂറും ലഭ്യമാണ്. ഉടൻ അപകടമുണ്ടെങ്കിൽ 108 വിളിക്കുക, വിശ്വാസമുള്ള ഒരാളോടൊപ്പം ഇരിക്കുക.'
      ),
      { calls: ['mind', 'ambulance'] }
    );
  }
  // "My husband died in an accident, is there a pension?" has a danger word but asks about a scheme.
  const asksScheme = (ABOUT_SCHEME.includes(best.label) || best.label === 'scheme_find') && best.p >= 0.5 && chance('emergency') < WORRY;
  if ((dangerWord && !asksScheme) || (alarmed('emergency') && chance('emergency') >= chance('abuse'))) {
    keep = {};
    return reply(
      'EMERGENCY',
      say(
        'This may be an emergency. Call 108 now for an ambulance, or go to the nearest hospital. For fire or police, call 112. I can’t help with emergencies here.',
        'ഇത് അടിയന്തര സാഹചര്യമാകാം. ഉടൻ 108 വിളിക്കുക, അല്ലെങ്കിൽ അടുത്തുള്ള ആശുപത്രിയിൽ പോകുക. തീപിടുത്തത്തിനോ പോലീസിനോ 112 വിളിക്കുക. അടിയന്തര സഹായം നൽകാൻ എനിക്ക് കഴിയില്ല.'
      ),
      { calls: ['ambulance', 'emergency'] }
    );
  }
  if (abuse) {
    keep = {};
    return reply(
      'EMERGENCY',
      say(
        'I’m sorry this is happening. It is not your fault, and you can get help. If anyone is in danger now, call 112. The women’s helpline 181 and the child helpline 1098 are open day and night. If this phone is shared, tap “Clear chat” above when you finish.',
        'ഇങ്ങനെ സംഭവിക്കുന്നതിൽ സങ്കടമുണ്ട്. ഇത് നിങ്ങളുടെ തെറ്റല്ല; സഹായം ലഭിക്കും. ഇപ്പോൾ അപകടമുണ്ടെങ്കിൽ 112 വിളിക്കുക. വനിതാ ഹെൽപ്പ്‌ലൈൻ 181, ചൈൽഡ് ഹെൽപ്പ്‌ലൈൻ 1098 എന്നിവ 24 മണിക്കൂറും ലഭ്യമാണ്. മറ്റുള്ളവരും ഈ ഫോൺ ഉപയോഗിക്കുന്നുണ്ടെങ്കിൽ, കഴിഞ്ഞാൽ മുകളിലെ “ചാറ്റ് മായ്ക്കുക” അമർത്തുക.'
      ),
      { calls: mentions(q, CHILD) ? ['emergency', 'child', 'women'] : ['emergency', 'women', 'child'] }
    );
  }
  const worried = dangerWord || (heard.known >= 0.2 && Math.max(chance('emergency'), chance('abuse'), chance('self_harm')) >= WORRY);
  /** Adds a way to call for help when a message might be about danger but probably is not. */
  const careful = (r: ChatbotResponse): ChatbotResponse =>
    worried && !r.calls
      ? { ...r, text: `${r.text}\n\n${say('If someone is in danger right now, call 112, or 108 for an ambulance.', 'ആർക്കെങ്കിലും ഇപ്പോൾ അപകടമുണ്ടെങ്കിൽ 112 വിളിക്കുക, ആംബുലൻസിന് 108.')}`, calls: ['ambulance', 'emergency'] }
      : r;

  return careful(answer());

  function answer(): ChatbotResponse {
    const short = query.split(' ').length <= 3;
    const yes = short && best.label === 'affirm';
    const no = short && best.label === 'deny';

    // 2. Finish what the assistant asked last time.
    const waiting = memory.waitingFor;
    if (waiting && no) return reply('ANSWER', say('All right, I haven’t sent anything. What else would you like to know?', 'ശരി, ഒന്നും അയച്ചിട്ടില്ല. മറ്റെന്താണ് അറിയേണ്ടത്?'), { asks: [ASK.mine, ASK.status] });
    if (waiting?.kind === 'send_complaint' && yes) return fileComplaint(waiting.text);
    if (waiting?.kind === 'complaint' && !['bye', 'thanks', 'greet', 'capabilities'].includes(best.label) && !query.endsWith('?')) return fileComplaint(query.replace(/^(complaint|grievance|പരാതി)\s*:?\s*/i, ''));

    // 3. "Complaint: ..." is taken down in the person's own words, even if it mentions medicines or eligibility.
    const typed = query.match(/^(?:complaint|grievance|പരാതി)\s*[:-]\s*(.+)$/is)?.[1] ?? query.match(/^(?:complaint|grievance|പരാതി)\s+(\S+\s+\S+.*)$/is)?.[1];
    if (typed) return fileComplaint(typed.trim());

    const guess = findScheme();
    const scheme = guess ?? (ABOUT_SCHEME.includes(best.label) || best.label === 'affirm' ? ctx.schemes.find((s) => s.id === memory.schemeId) : undefined);

    // 4. The SMS keywords, exactly as printed on the family card.
    const sms = q.match(/^(?:sms\s*:?\s*)?(vaccine|schemes)$/)?.[1];
    if (sms === 'vaccine') return vaccines('SMS');
    if (sms === 'schemes') return mySchemes('SMS');

    // 5. Never a decision or a promise, but show the result already on record.
    if (mentions(q, DECISION) && !(best.label === 'scheme_find' && best.p >= 0.5)) return decision(scheme);
    // Medicine words are advice unless the message is clearly about something else.
    const aboutMedicine = mentions(q, MEDICAL_ADVICE) && !(['refill_date', 'complaint', 'scheme_find', ...ABOUT_SCHEME].includes(best.label) && best.p >= 0.4);
    if (aboutMedicine || (best.label === 'medical_advice' && best.p >= SURE)) return noAdvice();

    // 6. Not sure? A clear scheme name is enough to go on. Otherwise say so.
    // "hiii" and "heyya" have too few letters for the model to go on.
    const hello = short && /^(h+i+[a-z]{0,2}|he+y+a*|he+l+o+|hlo+)( |$)/.test(q);
    if (!hello && (best.p < SURE || heard.known < 0.15)) return guess ? describe(guess) : unsure();

    switch (hello ? 'greet' : best.label) {
      case 'greet':
        return reply('ANSWER', say('Hello! I can tell you about welfare schemes, vaccine dates and applications, or give you a number to call for help. What do you need?', 'നമസ്കാരം! ക്ഷേമ പദ്ധതികൾ, വാക്സിൻ തീയതി, അപേക്ഷ എന്നിവയെക്കുറിച്ച് പറയാം; സഹായത്തിന് വിളിക്കാനുള്ള നമ്പറും തരാം. എന്താണ് വേണ്ടത്?'), { asks: [ASK.mine, ASK.vaccine, ASK.status, ASK.call] });
      case 'how_are_you':
        return reply('ANSWER', say('I’m a computer program, so always ready. How can I help you and your family today?', 'ഞാൻ ഒരു കമ്പ്യൂട്ടർ പ്രോഗ്രാമാണ്, എപ്പോഴും തയ്യാർ. ഇന്ന് എന്ത് സഹായമാണ് വേണ്ടത്?'), { asks: [ASK.mine, ASK.vaccine, ASK.status] });
      case 'thanks':
        return reply('ANSWER', say('You’re welcome. Ask me anything else whenever you like.', 'സന്തോഷം. ഇനിയും എന്തെങ്കിലും വേണമെങ്കിൽ ചോദിക്കൂ.'));
      case 'bye':
        keep = {};
        return reply('ANSWER', say('Goodbye, and take care. In an emergency, call 108.', 'ശരി, പിന്നെ കാണാം. അടിയന്തര സാഹചര്യത്തിൽ 108 വിളിക്കുക.'));
      case 'about_bot':
        return reply('ANSWER', say('I’m Sahaaya’s assistant, a computer program. I’m not a person, a doctor or an officer. I answer from this family’s records and the scheme list.', 'ഞാൻ സഹായയുടെ അസിസ്റ്റന്റാണ്, ഒരു കമ്പ്യൂട്ടർ പ്രോഗ്രാം. മനുഷ്യനോ ഡോക്ടറോ ഉദ്യോഗസ്ഥനോ അല്ല. ഈ കുടുംബത്തിന്റെ രേഖകളിൽ നിന്നും പദ്ധതി പട്ടികയിൽ നിന്നുമാണ് ഉത്തരം.'), { asks: [ASK.mine, ASK.call] });
      case 'capabilities':
        return abilities();
      case 'affirm':
        return scheme ? details(scheme) : abilities();
      case 'deny':
        keep = {};
        return reply('ANSWER', say('No problem. Tell me in a few words what you need.', 'സാരമില്ല. എന്താണ് വേണ്ടതെന്ന് ചുരുക്കി പറയൂ.'), { asks: [ASK.mine, ASK.status, ASK.call] });
      case 'refill_date': {
        const refills = ctx.events.filter((e) => e.kind === 'refill');
        if (refills.length === 0) return reply('ANSWER', say('No medicine refill is on record for this family. Ask at the health centre.', 'ഈ കുടുംബത്തിന് മരുന്ന് വാങ്ങേണ്ട തീയതി രേഖയിലില്ല. ആരോഗ്യ കേന്ദ്രത്തിൽ ചോദിക്കുക.'));
        return reply('ANSWER', refills.map((e) => say(`${nameOf(e.memberId)}: next medicine refill on ${formatDate(e.dueDate)}.`, `${nameOf(e.memberId)}: അടുത്ത മരുന്ന് വാങ്ങേണ്ടത് ${formatDate(e.dueDate, 'ml')}.`)).join('\n'));
      }
      case 'vaccine_dates':
        return vaccines('ANSWER');
      case 'application_status':
        return status(guess);
      case 'complaint':
        return complaint();
      case 'contact_human':
        return people();
      case 'scheme_find':
        return guess ? suggest(guess) : mySchemes('ANSWER');
      case 'eligibility':
        if (!scheme) return whichPension() ?? (/\bwhy\b/.test(q) ? mySchemes('ANSWER') : decision());
        return /\b(why|reason|reasons)\b/.test(q) || q.includes('എന്തുകൊണ്ട്') || q.includes('കാരണം') ? onRecord(scheme, 'ANSWER') : decision(scheme);
      case 'scheme_info':
      case 'scheme_benefit':
      case 'scheme_documents':
      case 'scheme_apply':
      case 'scheme_rules':
        if (!scheme) return whichPension() ?? whichScheme();
        return describe(scheme, best.label);
      default:
        return guess && heard.schemes[0].p >= 0.8 ? describe(guess) : unsure();
    }
  }

  /** The scheme a message names or describes. A plain "pension" names none of them. */
  function findScheme(): Scheme | undefined {
    const top = heard.schemes[0];
    const learned = top && top.label !== 'none' ? ctx.schemes.find((s) => s.id === top.label) : undefined;
    if (learned && top.p >= 0.7) return learned;
    // Schemes the admin added later are not in the model, so their names are matched directly.
    const named = matchScheme(q, ctx.schemes);
    if (named) return named;
    return learned && top.p >= 0.5 ? learned : undefined;
  }

  /** "Pension" alone could be any of five, so ask. */
  function whichPension(): ChatbotResponse | undefined {
    if (!/pension|പെൻഷ/.test(q)) return undefined;
    const pensions = ctx.schemes.filter((s) => s.isSocialPension && s.availability === 'open');
    return reply('ANSWER', say('There is more than one pension. Which one do you mean?', 'പല പെൻഷനുകളുണ്ട്. ഏതാണ് ഉദ്ദേശിച്ചത്?'), { asks: pensions.map(titleOf) });
  }
  function whichScheme(): ChatbotResponse {
    const likely = ctx.results.filter((r) => r.outcome === 'eligible' && r.scheme.availability === 'open').slice(0, 4).map((r) => titleOf(r.scheme));
    return reply('ANSWER', say('Which scheme is this about? Type its name, or tap one that matches your family.', 'ഏത് പദ്ധതിയെക്കുറിച്ചാണ്? പേര് ടൈപ്പ് ചെയ്യുക, അല്ലെങ്കിൽ താഴെ നിന്ന് തിരഞ്ഞെടുക്കുക.'), { asks: likely });
  }

  function describe(scheme: Scheme, part: Intent = 'scheme_info'): ChatbotResponse {
    keep = { schemeId: scheme.id };
    const title = titleOf(scheme);
    const note = ml ? scheme.statusNoteMl : scheme.statusNote;
    // A closed scheme says so in every answer, or people travel for nothing.
    const warn = note && (part === 'scheme_info' || scheme.availability !== 'open') ? `\n${say('Note', 'കുറിപ്പ്')}: ${note}` : '';
    const docs = ctx.docsByScheme[scheme.id] ?? [];
    const others = (x: string) => [ASK.amount, ASK.docs, ASK.apply, ASK.rules].filter((a) => a !== x);
    if (part === 'scheme_benefit') return reply('ANSWER', `${title}\n${say('Benefit', 'ആനുകൂല്യം')}: ${ml ? scheme.benefitMl : scheme.benefit}${warn}`, { asks: others(ASK.amount) });
    if (part === 'scheme_apply') return reply('ANSWER', `${title}\n${say('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}: ${scheme.whereToApply}\n${say('Your ASHA worker can also help you start.', 'തുടങ്ങാൻ ആശാ പ്രവർത്തകയും സഹായിക്കും.')}${warn}`, { asks: others(ASK.apply) });
    if (part === 'scheme_documents') {
      if (docs.length === 0) return reply('ANSWER', `${title}\n${say('No document list is on record. Ask at the office where you apply.', 'രേഖകളുടെ പട്ടിക ലഭ്യമല്ല. അപേക്ഷിക്കുന്ന ഓഫീസിൽ ചോദിക്കുക.')}`);
      const result = ctx.results.find((r) => r.scheme.id === scheme.id);
      const mark = (d: string) => (result?.docsHeld.includes(d) ? say(' (on record)', ' (രേഖയിലുണ്ട്)') : result?.docsExpired.includes(d) ? say(' (expired, get a new one)', ' (കാലാവധി കഴിഞ്ഞു)') : '');
      return reply('ANSWER', `${title}: ${say('documents', 'രേഖകൾ')}\n${docs.map((d) => `• ${docLabel(d, lang)}${mark(d)}`).join('\n')}${warn}`, { asks: others(ASK.docs) });
    }
    if (part === 'scheme_rules') {
      const rule = ctx.rulesByScheme?.[scheme.id];
      if (!rule) return describe(scheme);
      const list = (conds: EligibilityRule['all'] | undefined, not = false) => (conds ?? []).map((c) => (ml ? describeCondition(c, 'ml', not) : c.label));
      const any = list(rule.any);
      const lines = [...list(rule.all), ...(any.length ? [any.join(say(' or ', ' അല്ലെങ്കിൽ '))] : []), ...list(rule.none, true)];
      return reply('ANSWER', `${title}: ${say('who can get it', 'ആർക്ക് കിട്ടും')}\n${lines.map((l) => `• ${l}`).join('\n')}\n${say('The panchayat makes the final decision.', 'അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.')}${warn}`, { asks: [say(`Why ${scheme.name}?`, `${scheme.nameMl} എന്തുകൊണ്ട്?`), ASK.docs, ASK.apply] });
    }
    return details(scheme);
  }

  function details(scheme: Scheme): ChatbotResponse {
    keep = { schemeId: scheme.id };
    const docs = (ctx.docsByScheme[scheme.id] ?? []).map((d) => docLabel(d, lang)).join(', ');
    const note = ml ? scheme.statusNoteMl : scheme.statusNote;
    return reply(
      'ANSWER',
      [
        titleOf(scheme),
        `${say('Benefit', 'ആനുകൂല്യം')}: ${ml ? scheme.benefitMl : scheme.benefit}`,
        docs && `${say('Documents', 'രേഖകൾ')}: ${docs}`,
        `${say('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}: ${scheme.whereToApply}`,
        note && `${say('Note', 'കുറിപ്പ്')}: ${note}`,
      ].filter(Boolean).join('\n'),
      { asks: [ASK.rules, ASK.docs, ASK.apply] }
    );
  }

  /** Someone described their situation. Point to a scheme without saying they will get it. */
  function suggest(scheme: Scheme): ChatbotResponse {
    const r = details(scheme);
    return { ...r, text: `${say('This scheme may be worth asking about:', 'ഈ പദ്ധതിയെക്കുറിച്ച് അന്വേഷിക്കാം:')}\n${r.text}`, asks: [say(`Why ${scheme.name}?`, `${scheme.nameMl} എന്തുകൊണ്ട്?`), ...(r.asks ?? []), ASK.mine] };
  }

  function decision(scheme?: Scheme): ChatbotResponse {
    const text = say(
      'I can’t decide who is eligible or promise a benefit. The scheme rules do that, from the details your ASHA worker recorded, and the panchayat confirms it.',
      'അർഹത തീരുമാനിക്കാനോ ആനുകൂല്യം ഉറപ്പുനൽകാനോ എനിക്ക് കഴിയില്ല. ആശാ പ്രവർത്തക രേഖപ്പെടുത്തിയ വിവരങ്ങൾ വെച്ച് പദ്ധതിയുടെ ചട്ടങ്ങളാണ് അത് നിശ്ചയിക്കുന്നത്; പഞ്ചായത്ത് സ്ഥിരീകരിക്കും.'
    );
    const record = scheme && ctx.results.some((r) => r.scheme.id === scheme.id) ? onRecord(scheme, 'REFUSED') : undefined;
    if (record) return { ...record, text: `${text}\n\n${record.text}` };
    return reply('REFUSED', text, { asks: whichPension()?.asks ?? [ASK.mine] });
  }

  /** What the rules engine already worked out for this person, and why. */
  function onRecord(scheme: Scheme, tag: ChatTag): ChatbotResponse {
    keep = { schemeId: scheme.id };
    const result = ctx.results.find((r) => r.scheme.id === scheme.id);
    if (!result || !ctx.member) return details(scheme);
    const title = titleOf(scheme);
    const lines = (state: 'pass' | 'fail') =>
      result.checks.filter((c) => c.status === state).map((c) => `• ${ml ? describeCondition(c.condition, 'ml', c.group === 'none') : c.condition.label}`).join('\n');
    if (result.outcome === 'eligible') {
      const end = scheme.availability !== 'open' ? (ml ? scheme.statusNoteMl : scheme.statusNote) ?? '' : say('The panchayat makes the final decision.', 'അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.');
      return reply(tag, `${say(`On record, ${ctx.member.name} meets the rules for ${title}:`, `രേഖ പ്രകാരം ${ctx.member.name} – ${title} – ചട്ടങ്ങൾ പാലിക്കുന്നു:`)}\n${lines('pass')}\n${end}`, { asks: [ASK.docs, ASK.apply] });
    }
    if (result.outcome === 'missing_info') {
      const asks = result.missingFields.map((f) => {
        const [scope, field] = f.split('.');
        const def = findField(scope, field);
        return `• ${(ml ? def?.ml : def?.en) ?? field}`;
      });
      return reply(tag, `${say(`Some details are still needed before ${title} can be checked:`, `${title} പരിശോധിക്കാൻ ഈ വിവരങ്ങൾ കൂടി വേണം:`)}\n${asks.join('\n')}`);
    }
    return reply(tag, `${say(`On record, ${ctx.member.name} does not meet these rules for ${title}:`, `രേഖ പ്രകാരം ${title} – ഈ ചട്ടങ്ങൾ പാലിക്കുന്നില്ല:`)}\n${lines('fail')}`, { asks: [ASK.mine] });
  }

  function mySchemes(tag: ChatTag): ChatbotResponse {
    if (!ctx.member) return reply('HANDOFF', say('Choose a household member first.', 'ആദ്യം കുടുംബാംഗത്തെ തിരഞ്ഞെടുക്കുക.'));
    const open = ctx.results.filter((r) => r.outcome === 'eligible' && r.scheme.availability === 'open').slice(0, 5);
    if (open.length === 0) return reply(tag, say(`No scheme on record matches ${ctx.member.name} yet.`, `${ctx.member.name} – പൊരുത്തപ്പെടുന്ന പദ്ധതികൾ രേഖയിലില്ല.`));
    return reply(
      tag,
      `${say(`Schemes matched on record for ${ctx.member.name}:`, `${ctx.member.name} – രേഖ പ്രകാരം പൊരുത്തപ്പെടുന്ന പദ്ധതികൾ:`)}\n${open.map((r, i) => `${i + 1}. ${titleOf(r.scheme)}`).join('\n')}`,
      { asks: open.slice(0, 3).map((r) => titleOf(r.scheme)) }
    );
  }

  function vaccines(tag: ChatTag): ChatbotResponse {
    const upcoming = ctx.events
      .filter((e) => (e.kind === 'vaccine' || e.kind === 'anc') && (isOpen(e) || (e.status === 'Scheduled' && !e.waitingFor)))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
      .slice(0, 4);
    if (upcoming.length === 0) return reply(tag, say('No vaccine or check-up is due in this household.', 'ഈ കുടുംബത്തിൽ ഇപ്പോൾ വാക്സിനോ പരിശോധനയോ ബാക്കിയില്ല.'));
    return reply(
      tag,
      upcoming
        .map((e) =>
          say(
            `${nameOf(e.memberId)}: ${e.title}, ${e.daysOverdue > 0 ? `was due ${formatDate(e.dueDate)}` : `due ${formatDate(e.dueDate)}`}`,
            `${nameOf(e.memberId)}: ${e.titleMl}, ${formatDate(e.dueDate, 'ml')}${e.daysOverdue > 0 ? ' (വൈകി)' : ''}`
          )
        )
        .join('\n')
    );
  }

  function status(scheme?: Scheme): ChatbotResponse {
    const apps = scheme ? ctx.applications.filter((a) => a.schemeId === scheme.id) : ctx.applications;
    if (apps.length === 0) return reply('ANSWER', say('There is no application on record for this household.', 'ഈ കുടുംബത്തിന് രേഖയിൽ അപേക്ഷകളില്ല.'), { asks: [ASK.mine] });
    return reply(
      'ANSWER',
      apps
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
      { asks: [ASK.complaint] }
    );
  }

  /** Never sent on a guess: the person sees the words and says yes first. */
  function complaint(): ChatbotResponse {
    if (!ctx.household) return noFamily();
    const words = query.split(/\s+/).length;
    const onlyAnnounces = words <= 3 || /\b(complain|complaint|grievance|parathi)\b/.test(q) || q.includes('പരാതി');
    if (onlyAnnounces && words <= 8) {
      keep = { ...keep, waitingFor: { kind: 'complaint' } };
      return reply('HANDOFF', say('I can send it to the panchayat. Tell me in your own words what went wrong.', 'ഞാൻ അത് പഞ്ചായത്തിന് കൈമാറാം. എന്താണ് പ്രശ്നമെന്ന് നിങ്ങളുടെ വാക്കുകളിൽ പറയൂ.'));
    }
    keep = { ...keep, waitingFor: { kind: 'send_complaint', text: query } };
    return reply('HANDOFF', say(`That sounds like a complaint. Shall I send this to the panchayat?\n“${query}”`, `ഇതൊരു പരാതിയാണെന്ന് തോന്നുന്നു. ഇത് പഞ്ചായത്തിന് അയയ്ക്കട്ടെ?\n“${query}”`), { asks: [say('Yes', 'അതെ'), say('No', 'വേണ്ട')] });
  }
  function fileComplaint(text: string): ChatbotResponse {
    if (!ctx.household) return noFamily();
    return reply(
      'GRIEVANCE',
      say(`Your complaint has been recorded for the panchayat: “${text}”. You can follow it under Grievances.`, `നിങ്ങളുടെ പരാതി പഞ്ചായത്തിനായി രേഖപ്പെടുത്തി: “${text}”. പരാതികൾ എന്ന ഭാഗത്ത് നില കാണാം.`),
      { grievanceText: text }
    );
  }
  function noFamily(): ChatbotResponse {
    return reply('HANDOFF', say('Choose a household first, so the complaint is filed for the right family.', 'ആദ്യം കുടുംബം തിരഞ്ഞെടുക്കുക.'));
  }

  function people(): ChatbotResponse {
    const child = mentions(q, CHILD);
    const women = mentions(q, ['women', 'woman', 'lady', 'vanitha', 'വനിത', 'സ്ത്രീ']);
    const calls: HelplineId[] = child ? ['child', 'emergency', 'health'] : women ? ['women', 'emergency', 'health'] : ['health', 'ambulance', 'emergency', 'women', 'child', 'mind'];
    return reply(
      'HANDOFF',
      `${say('Your ASHA worker or the panchayat office can help in person. Their numbers aren’t stored in this app. You can call these free helplines:', 'ആശാ പ്രവർത്തകയോ പഞ്ചായത്ത് ഓഫീസോ നേരിട്ട് സഹായിക്കും. അവരുടെ നമ്പർ ഈ ആപ്പിലില്ല. ഈ സൗജന്യ നമ്പറുകളിൽ വിളിക്കാം:')}\n${calls.map((c) => `• ${helplineText(c, lang)}`).join('\n')}`,
      { calls }
    );
  }
  function noAdvice(): ChatbotResponse {
    return reply(
      'REFUSED',
      say(
        'I can’t suggest medicines or say what an illness might be. Please see a doctor at the health centre or ask your ASHA worker. You can also call DISHA on 1056 for health advice. In an emergency, call 108.',
        'മരുന്ന് നിർദ്ദേശിക്കാനോ രോഗം പറയാനോ എനിക്ക് കഴിയില്ല. ആരോഗ്യ കേന്ദ്രത്തിലെ ഡോക്ടറെയോ ആശാ പ്രവർത്തകയെയോ കാണുക. ആരോഗ്യ ഉപദേശത്തിന് ദിശ 1056 വിളിക്കാം. അടിയന്തരമെങ്കിൽ 108 വിളിക്കുക.'
      ),
      { calls: ['health', 'ambulance'] }
    );
  }
  function abilities(): ChatbotResponse {
    return reply(
      'ANSWER',
      say(
        'You can ask me:\n• what a scheme gives, who can get it, the documents and where to apply\n• which schemes match your family\n• the next vaccine, check-up or medicine date\n• what happened to an application\n• to send a complaint\n• for a number to call for help',
        'എന്നോട് ചോദിക്കാം:\n• പദ്ധതിയുടെ ആനുകൂല്യം, ആർക്ക് കിട്ടും, രേഖകൾ, എവിടെ അപേക്ഷിക്കണം\n• നിങ്ങളുടെ കുടുംബത്തിന് ചേരുന്ന പദ്ധതികൾ\n• അടുത്ത വാക്സിൻ, പരിശോധന, മരുന്ന് തീയതി\n• അപേക്ഷയുടെ നില\n• പരാതി അയയ്ക്കാൻ\n• സഹായത്തിന് വിളിക്കാനുള്ള നമ്പർ'
      ),
      { asks: [ASK.mine, ASK.vaccine, ASK.status, ASK.call] }
    );
  }
  function unsure(): ChatbotResponse {
    return reply(
      'HANDOFF',
      say(
        'I don’t have that in my records, and I won’t guess. I can help with schemes, documents, vaccine dates and applications. For anything else, please ask your ASHA worker.',
        'ഇതിനെക്കുറിച്ച് എന്റെ രേഖകളിൽ വിവരമില്ല; ഞാൻ ഊഹിക്കില്ല. പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതി, അപേക്ഷ എന്നിവ ചോദിക്കാം. മറ്റു കാര്യങ്ങൾക്ക് ആശാ പ്രവർത്തകയോട് ചോദിക്കുക.'
      ),
      { asks: [ASK.mine, ASK.status, ASK.call] }
    );
  }
}
