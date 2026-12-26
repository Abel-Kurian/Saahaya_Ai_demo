import {
  Application,
  EligibilityResult,
  Language,
  Member,
  Scheme,
  VaccinationRecord,
} from '../types/models';

export interface ChatbotContext {
  language: Language;
  schemes: Scheme[];
  selectedMember?: Member;
  selectedMemberResults?: EligibilityResult[];
  vaccinations: VaccinationRecord[];
  applications: Application[];
  onLogGrievance?: (text: string) => void;
}

export interface ChatbotResponse {
  text: string;
  tag: 'DB-GROUNDED' | 'REFUSED-POLICY' | 'EMERGENCY-108' | 'GRIEVANCE-LOGGED' | 'SMS-KEYWORD';
}

const EMERGENCY_KEYWORDS = [
  'chest pain',
  'heart attack',
  'breathing',
  'unconscious',
  'bleeding',
  'suicide',
  'stroke',
  'seizure',
  'emergency',
  '108',
  'ഹൃദയാഘാതം',
  'ശ്വാസം',
  'രക്തസ്രാവം',
  'അത്യാഹിതം',
];

const MEDICAL_ADVICE_KEYWORDS = [
  'diagnose',
  'diagnosis',
  'medicine',
  'medicines',
  'tablet',
  'pill',
  'dosage',
  'prescribe',
  'prescription',
  'what should i take',
  'cure',
  'മരുന്ന്',
  'ചികിത്സ',
  'ഗുളിക',
];

const ELIGIBILITY_DECISION_KEYWORDS = [
  'am i eligible',
  'do i qualify',
  'can i get',
  'promise',
  'approve me',
  'decide my eligibility',
  'will i get',
  'എനിക്ക് കിട്ടുമോ',
  'അർഹതയുണ്ടോ എന്ന് തീരുമാനിക്കൂ',
];

const GENERIC_SCHEME_TOKENS = new Set([
  'pension',
  'yojana',
  'scheme',
  'mission',
  'health',
  'insurance',
  'programme',
  'women',
  'workers',
  'housing',
  'national',
  'post',
  'matric',
  'scholarships',
]);

function findBestMatchingScheme(qLower: string, schemes: Scheme[]): Scheme | undefined {
  let bestScheme: Scheme | undefined;
  let bestScore = 0;

  for (const s of schemes) {
    let score = 0;
    const nameLower = s.name.toLowerCase();
    const idPhrase = s.id.replace(/_/g, ' ');
    if (qLower.includes(nameLower) || (s.nameMl && qLower.includes(s.nameMl))) {
      score += 100;
    }
    if (qLower.includes(idPhrase) || qLower.includes(s.id)) {
      score += 50;
    }

    const tokens = nameLower.split(/[\s/()\-]+/).filter((t) => t.length >= 3);
    for (const tok of tokens) {
      if (qLower.includes(tok)) {
        score += GENERIC_SCHEME_TOKENS.has(tok) ? 1 : 10;
      }
    }

    if (s.nameMl) {
      const mlTokens = s.nameMl.split(/[\s/()\-]+/).filter((t) => t.length >= 3);
      for (const tok of mlTokens) {
        if (qLower.includes(tok)) {
          score += 10;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestScheme = s;
    }
  }

  return bestScore >= 5 ? bestScheme : undefined;
}

export function generateChatbotReply(queryRaw: string, ctx: ChatbotContext): ChatbotResponse {
  const query = queryRaw.trim();
  const qLower = query.toLowerCase();
  const isMl = ctx.language === 'ml' || /[\u0D00-\u0D7F]/.test(query);

  // 1. Emergency guardrail -> ALWAYS "call 108"
  if (EMERGENCY_KEYWORDS.some((kw) => qLower.includes(kw))) {
    return {
      tag: 'EMERGENCY-108',
      text: isMl
        ? '⚠️ അടിയന്തര സാഹചര്യം: ദയവായി ഉടൻ 108 ആംബുലൻസിനെ വിളിക്കുക അല്ലെങ്കിൽ അടുത്തുള്ള PHC / താലൂക്ക് ആശുപത്രിയിൽ പോവുക. Sahaaya AI-യ്ക്ക് അടിയന്തര ചികിത്സ നൽകാൻ കഴിയില്ല.'
        : '⚠️ Emergency detected: Please call 108 immediately or go to the nearest PHC / hospital. Sahaaya AI does not handle medical emergencies.',
    };
  }

  // 2. Medical advice refusal
  if (MEDICAL_ADVICE_KEYWORDS.some((kw) => qLower.includes(kw))) {
    return {
      tag: 'REFUSED-POLICY',
      text: isMl
        ? '🚫 നയം അനുസരിച്ച് എനിക്ക് രോഗനിർണ്ണയം നടത്താനോ മരുന്നുകൾ നിർദ്ദേശിക്കാനോ കഴിയില്ല. ദയവായി ഡോക്ടറെയോ വാർഡ് ആശാ വർക്കറെയോ സമീപിക്കുക. (അടിയന്തരമാണെങ്കിൽ 108 വിളിക്കുക.)'
        : '🚫 Policy Guardrail: Sahaaya AI cannot diagnose conditions or suggest medicines. Please consult a doctor at your PHC or contact your ASHA worker. (Call 108 for emergencies.)',
    };
  }

  // 3. Eligibility decision refusal (chatbot never decides eligibility; only reads stored rules results)
  if (ELIGIBILITY_DECISION_KEYWORDS.some((kw) => qLower.includes(kw))) {
    return {
      tag: 'REFUSED-POLICY',
      text: isMl
        ? '🚫 നയം അനുസരിച്ച് ചാറ്റ്ബോട്ടിന് അർഹത തീരുമാനിക്കാനോ ആനുകൂല്യം ഉറപ്പുനൽകാനോ കഴിയില്ല. ആശാ വർക്കർ വഴി രേഖപ്പെടുത്തിയ വിവരങ്ങൾ റൂൾസ് എഞ്ചിൻ പരിശോധിച്ച ശേഷമേ അർഹത നിശ്ചയിക്കൂ.'
        : '🚫 Policy Guardrail: The chatbot never decides eligibility or promises a benefit. Eligibility is determined strictly by the versioned Rules Engine from verified household data, or contact your ASHA worker.',
    };
  }

  // 4. SMS keyword simulation (VACCINE / SCHEMES)
  if (qLower === 'vaccine' || qLower.startsWith('sms: vaccine') || qLower === 'sms vaccine') {
    const due = ctx.vaccinations.filter((v) => v.status !== 'Given').slice(0, 3);
    const lines = due.map((v) => `${v.memberName}: ${v.vaccine} (${v.status}, due ${v.dueDate})`);
    return {
      tag: 'SMS-KEYWORD',
      text:
        due.length > 0
          ? `[SMS Reply - VACCINE]\n${lines.join('\n')}\nContact ASHA Ward 4 for free dose.`
          : '[SMS Reply - VACCINE]\nNo overdue vaccines found in current record.',
    };
  }

  if (qLower === 'schemes' || qLower.startsWith('sms: schemes') || qLower === 'sms schemes') {
    const eligible = (ctx.selectedMemberResults || [])
      .filter((r) => r.outcome === 'eligible')
      .slice(0, 4);
    if (eligible.length > 0 && ctx.selectedMember) {
      return {
        tag: 'SMS-KEYWORD',
        text: `[SMS Reply - SCHEMES for ${ctx.selectedMember.name}]\n${eligible
          .map((e, idx) => `${idx + 1}. ${e.scheme.name} (${e.scheme.benefit})`)
          .join('\n')}`,
      };
    }
    return {
      tag: 'SMS-KEYWORD',
      text: '[SMS Reply - SCHEMES]\nSelect a household member in Households tab or reply with member ID to list matched schemes.',
    };
  }

  // 5. Log grievance
  if (
    qLower.startsWith('complaint:') ||
    qLower.startsWith('grievance:') ||
    qLower.includes('log grievance') ||
    qLower.includes('file complaint') ||
    qLower.includes('പരാതി')
  ) {
    const textToLog = query.replace(/^(complaint:|grievance:)/i, '').trim() || 'Citizen reported delay via chatbot';
    ctx.onLogGrievance?.(textToLog);
    return {
      tag: 'GRIEVANCE-LOGGED',
      text: isMl
        ? `✅ നിങ്ങളുടെ പരാതി ("${textToLog}") പഞ്ചായത്ത് / ആശാ വർക്കർക്കായി രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്. Ward & Rules ടാബിൽ തത്സമയ സ്റ്റാറ്റസ് കാണാം.`
        : `✅ Grievance ticket logged for the Panchayat & ASHA worker: "${textToLog}". You can track its status to closure in the Ward & Rules tab.`,
    };
  }

  // 6. Why is member eligible / not eligible (from stored rule reasons)
  if (
    (qLower.includes('why') || qLower.includes('reason') || qLower.includes('eligible') || qLower.includes('കാരണം')) &&
    ctx.selectedMember &&
    ctx.selectedMemberResults
  ) {
    const mentionedScheme = findBestMatchingScheme(qLower, ctx.schemes);
    if (mentionedScheme) {
      const res = ctx.selectedMemberResults.find((r) => r.scheme.id === mentionedScheme.id);
      if (res) {
        const reasons =
          res.outcome === 'eligible'
            ? res.matchedReasons.join('; ')
            : res.outcome === 'missing_info'
            ? `Missing fields: ${res.missingFields.join(', ')}`
            : res.failedReasons.join('; ');
        return {
          tag: 'DB-GROUNDED',
          text: isMl
            ? `📋 ${ctx.selectedMember.name} — ${res.scheme.nameMl}:\nനില: ${res.outcome.toUpperCase()} (Rule v${res.ruleVersion})\nകാരണങ്ങൾ: ${reasons}\nആവശ്യമായ രേഖകൾ: ${res.docsRequired.join(', ')}`
            : `📋 Stored Rule Output for ${ctx.selectedMember.name} — ${res.scheme.name} (Rule v${res.ruleVersion}):\nStatus: ${res.outcome.toUpperCase()}\nReasons: ${reasons}\nRequired Docs: ${res.docsRequired.join(', ')}`,
        };
      }
    }
    const eligibleList = ctx.selectedMemberResults.filter((r) => r.outcome === 'eligible');
    return {
      tag: 'DB-GROUNDED',
      text: isMl
        ? `📋 ${ctx.selectedMember.name}-ന് റൂൾസ് എഞ്ചിൻ കണ്ടെത്തിയ ${eligibleList.length} അർഹമായ പദ്ധതികൾ:\n${eligibleList
            .slice(0, 4)
            .map((r) => `• ${r.scheme.nameMl}: ${r.matchedReasons.join(', ')}`)
            .join('\n')}`
        : `📋 Stored Eligibility Reasons for ${ctx.selectedMember.name} (${eligibleList.length} eligible):\n${eligibleList
            .slice(0, 4)
            .map((r) => `• ${r.scheme.name} (v${r.ruleVersion}): ${r.matchedReasons.join(', ')}`)
            .join('\n')}`,
    };
  }

  // 7. Next vaccine due date lookup
  if (qLower.includes('vaccine') || qLower.includes('immunization') || qLower.includes('dose') || qLower.includes('വാക്സിൻ')) {
    const openVaccines = ctx.vaccinations.filter((v) => v.status !== 'Given');
    if (openVaccines.length === 0) {
      return {
        tag: 'DB-GROUNDED',
        text: isMl
          ? '💉 നിലവിൽ കുടിശ്ശികയുള്ള വാക്സിനുകളൊന്നുമില്ല.'
          : '💉 All recorded childhood vaccines are currently up to date.',
      };
    }
    return {
      tag: 'DB-GROUNDED',
      text: isMl
        ? `💉 അടുത്ത വാക്സിൻ വിവരങ്ങൾ:\n${openVaccines
            .slice(0, 3)
            .map((v) => `• ${v.memberName}: ${v.vaccine} (തീയതി: ${v.dueDate}, നില: ${v.status})`)
            .join('\n')}`
        : `💉 Upcoming / Overdue Vaccines from DB:\n${openVaccines
            .slice(0, 3)
            .map((v) => `• ${v.memberName}: ${v.vaccine} (Due: ${v.dueDate} — ${v.status}, L${v.escalationLevel})`)
            .join('\n')}`,
    };
  }

  // 8. Application status lookup
  if (qLower.includes('application') || qLower.includes('status') || qLower.includes('payment') || qLower.includes('അപേക്ഷ')) {
    const apps = ctx.applications.slice(0, 4);
    return {
      tag: 'DB-GROUNDED',
      text: isMl
        ? `📄 അപേക്ഷകളുടെ തത്സമയ നില:\n${apps
            .map((a) => `• ${a.memberName} — ${a.schemeName}: ${a.status.toUpperCase()}`)
            .join('\n')}`
        : `📄 Application Status from Tracker:\n${apps
            .map((a) => `• ${a.memberName} — ${a.schemeName}: ${a.status.toUpperCase()}${a.stuckReason ? ` (Note: ${a.stuckReason})` : ''}`)
            .join('\n')}`,
    };
  }

  // 9. Scheme explanation lookup (English or Malayalam)
  const matchedScheme = findBestMatchingScheme(qLower, ctx.schemes);

  if (matchedScheme) {
    return {
      tag: 'DB-GROUNDED',
      text: isMl
        ? `🏛️ ${matchedScheme.nameMl} (${matchedScheme.level})\n• ആനുകൂല്യം: ${matchedScheme.benefitMl}\n• ആവശ്യമായ രേഖകൾ: ${matchedScheme.docsRequired.join(', ')}\n• അപേക്ഷിക്കേണ്ട സ്ഥലം: ${matchedScheme.whereToApply}${matchedScheme.statusNote ? `\n• കുറിപ്പ്: ${matchedScheme.statusNote}` : ''}`
        : `🏛️ ${matchedScheme.name} (${matchedScheme.level} — ${matchedScheme.category})\n• Benefit: ${matchedScheme.benefit}\n• Required Documents: ${matchedScheme.docsRequired.join(', ')}\n• Where to Apply: ${matchedScheme.whereToApply}${matchedScheme.statusNote ? `\n• Note: ${matchedScheme.statusNote}` : ''}`,
    };
  }

  // 10. Strict fallback (never invent schemes, amounts, or dates)
  return {
    tag: 'DB-GROUNDED',
    text: isMl
      ? 'ℹ️ സാക്ഷ്യപ്പെടുത്തിയ ഡാറ്റാബേസിൽ ഇതിന് ഉത്തരം ലഭ്യമല്ല. തെറ്റായ വിവരങ്ങൾ നൽകാതിരിക്കാൻ ദയവായി നിങ്ങളുടെ വാർഡ് ആശാ വർക്കറെ ബന്ധപ്പെടുക. (സഹായത്തിനായി "Widow Pension", "LIFE Mission", "Vaccine", "SMS: VACCINE" എന്നിവ ചോദിക്കാം.)'
      : 'ℹ️ Not found in the verified Sahaaya database. I will not guess schemes, amounts, or dates — please contact your ASHA worker.\nTry asking about: "Widow Pension", "LIFE Mission", "PMMVY", "Why is member eligible?", "Next vaccine due", or "SMS: VACCINE".',
  };
}
