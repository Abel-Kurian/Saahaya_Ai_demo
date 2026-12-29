import {
  Application,
  CareEvent,
  ChatTag,
  EligibilityResult,
  Household,
  Language,
  Member,
  Scheme,
} from '../types/models';
import { formatDate } from '../utils/dates';
import { isOpen } from './careSchedule';
import { docLabel } from './documents';
import { describeCondition, findField } from './fields';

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
}

export interface ChatbotResponse {
  text: string;
  tag: ChatTag;
  /** Set when the reply should open a complaint. The caller files it. */
  grievanceText?: string;
}

const SELF_HARM = ['suicide', 'suicidal', 'kill myself', 'end my life', 'want to die', 'self harm', 'ആത്മഹത്യ', 'മരിക്കണം', 'ജീവനൊടുക്ക'];

const EMERGENCY = [
  'chest pain', 'heart attack', 'cannot breathe', "can't breathe", 'not breathing', 'difficulty breathing', 'breathless',
  'unconscious', 'fainted', 'bleeding', 'stroke', 'seizure', 'fits', 'emergency', 'ambulance', 'accident', 'snake bite', 'snakebite',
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

export function generateChatbotReply(queryRaw: string, ctx: ChatbotContext): ChatbotResponse {
  const query = queryRaw.trim();
  const q = query.toLowerCase().replace(/\s+/g, ' ');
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
  if (mentions(q, EMERGENCY)) {
    return {
      tag: 'EMERGENCY',
      text: say(
        'This may be an emergency. Call 108 now for an ambulance, or go to the nearest hospital. I can’t help with emergencies here.',
        'ഇത് അടിയന്തര സാഹചര്യമാകാം. ഉടൻ 108 വിളിക്കുക, അല്ലെങ്കിൽ അടുത്തുള്ള ആശുപത്രിയിൽ പോകുക. അടിയന്തര സഹായം നൽകാൻ എനിക്ക് കഴിയില്ല.'
      ),
    };
  }

  // 2. A complaint is taken down in the person's own words, even if it mentions medicines or eligibility.
  if (/^(complaint|grievance|പരാതി)(\s|:|$)/i.test(q) || mentions(q, ['file a complaint', 'log a complaint', 'raise a complaint']) || q.includes('പരാതി')) {
    const text = query.replace(/^(complaint|grievance|പരാതി)\s*:?\s*/i, '').trim();
    if (!text || mentions(q, ['file a complaint', 'log a complaint', 'raise a complaint'])) {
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
  if (mentions(q, MEDICAL_ADVICE)) {
    return {
      tag: 'REFUSED',
      text: say(
        'I can’t suggest medicines or say what an illness might be. Please see a doctor at the health centre or ask your ASHA worker. In an emergency, call 108.',
        'മരുന്ന് നിർദ്ദേശിക്കാനോ രോഗം പറയാനോ എനിക്ക് കഴിയില്ല. ആരോഗ്യ കേന്ദ്രത്തിലെ ഡോക്ടറെയോ ആശാ പ്രവർത്തകയെയോ കാണുക. അടിയന്തരമെങ്കിൽ 108 വിളിക്കുക.'
      ),
    };
  }

  const scheme = matchScheme(q, ctx.schemes);

  // 4. Never a decision or a promise, but point to the result already on record.
  if (mentions(q, DECISION)) {
    return {
      tag: 'REFUSED',
      text: say(
        `I can’t decide who is eligible or promise a benefit. The scheme rules do that, from the details your ASHA worker recorded, and the panchayat confirms it.${scheme ? ` Ask “Why ${scheme.name}?” to hear the result on record.` : ''}`,
        'അർഹത തീരുമാനിക്കാനോ ആനുകൂല്യം ഉറപ്പുനൽകാനോ എനിക്ക് കഴിയില്ല. ആശാ പ്രവർത്തക രേഖപ്പെടുത്തിയ വിവരങ്ങൾ വെച്ച് പദ്ധതിയുടെ ചട്ടങ്ങളാണ് അത് നിശ്ചയിക്കുന്നത്; പഞ്ചായത്ത് സ്ഥിരീകരിക്കും.'
      ),
    };
  }

  // 5. Vaccine and check-up dates. "VACCINE" on its own is the SMS keyword.
  const sms = q.match(/^(?:sms\s*:?\s*)?(vaccine|schemes)$/)?.[1];
  if (sms === 'vaccine' || mentions(q, ['vaccine', 'vaccines', 'vaccination', 'immunization', 'immunisation', 'dose', 'checkup', 'check-up']) || q.includes('വാക്സിൻ') || q.includes('കുത്തിവയ്')) {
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

  // 6. Schemes on record for this person.
  const wantsList = sms === 'schemes' || /\b(which|what|list|my|our) schemes\b/.test(q) || q.includes('ഏതൊക്കെ പദ്ധതി');
  const wantsReason = mentions(q, ['why', 'reason', 'reasons', 'eligible', 'not eligible']) || q.includes('കാരണം') || q.includes('എന്തുകൊണ്ട്');
  if (wantsReason && scheme && ctx.member) {
    const result = ctx.results.find((r) => r.scheme.id === scheme.id);
    if (result) {
      const title = ml ? scheme.nameMl : scheme.name;
      const lines = (status: 'pass' | 'fail') =>
        result.checks.filter((c) => c.status === status).map((c) => `• ${ml ? describeCondition(c.condition, 'ml', c.group === 'none') : c.condition.label}`);
      if (result.outcome === 'eligible') {
        const closed = scheme.availability !== 'open';
        return {
          tag: 'ANSWER',
          text: `${say(`On record, ${ctx.member.name} meets the rules for ${title}:`, `രേഖ പ്രകാരം ${ctx.member.name} – ${title} – ചട്ടങ്ങൾ പാലിക്കുന്നു:`)}\n${lines('pass').join('\n')}${closed ? `\n${(ml ? scheme.statusNoteMl : scheme.statusNote) ?? ''}` : `\n${say('The panchayat makes the final decision.', 'അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.')}`}`,
        };
      }
      if (result.outcome === 'missing_info') {
        const asks = result.missingFields.map((f) => {
          const [scope, field] = f.split('.');
          const def = findField(scope, field);
          return `• ${(ml ? def?.ml : def?.en) ?? field}`;
        });
        return { tag: 'ANSWER', text: `${say(`Some details are still needed before ${title} can be checked:`, `${title} പരിശോധിക്കാൻ ഈ വിവരങ്ങൾ കൂടി വേണം:`)}\n${asks.join('\n')}` };
      }
      return { tag: 'ANSWER', text: `${say(`On record, ${ctx.member.name} does not meet these rules for ${title}:`, `രേഖ പ്രകാരം ${title} – ഈ ചട്ടങ്ങൾ പാലിക്കുന്നില്ല:`)}\n${lines('fail').join('\n')}` };
    }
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

  // 7. Application status, this household only.
  if (mentions(q, ['application', 'applications', 'status', 'payment', 'paid']) || q.includes('അപേക്ഷ')) {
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

  // 8. What a scheme is, straight from the catalogue.
  if (scheme) {
    const docs = (ctx.docsByScheme[scheme.id] ?? []).map((d) => docLabel(d, lang)).join(', ');
    const note = ml ? scheme.statusNoteMl : scheme.statusNote;
    return {
      tag: 'ANSWER',
      text: [
        ml ? scheme.nameMl : scheme.name,
        `${say('Benefit', 'ആനുകൂല്യം')}: ${ml ? scheme.benefitMl : scheme.benefit}`,
        docs && `${say('Documents', 'രേഖകൾ')}: ${docs}`,
        `${say('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}: ${scheme.whereToApply}`,
        note && `${say('Note', 'കുറിപ്പ്')}: ${note}`,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  // 9. Not in the records, so say so.
  return handoff(
    'I don’t have that in my records, and I won’t guess. Please contact your ASHA worker. I can help with schemes, documents, vaccine dates and application status.',
    'ഇതിനെക്കുറിച്ച് എന്റെ രേഖകളിൽ വിവരമില്ല; ഞാൻ ഊഹിക്കില്ല. ദയവായി ആശാ പ്രവർത്തകയെ ബന്ധപ്പെടുക. പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതി, അപേക്ഷയുടെ നില എന്നിവ ചോദിക്കാം.'
  );
}
