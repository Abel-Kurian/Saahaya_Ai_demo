import { createContext, useContext } from 'react';
import {
  ApplicationStatus,
  CareStatus,
  GrievanceCategory,
  GrievanceStatus,
  Language,
  RankFactor,
  SchemeCategory,
  UserRole,
} from '../types/models';

type Pair = readonly [en: string, ml: string];

export const LanguageContext = createContext<Language>('en');

/** Returns the current language and tr(english, malayalam). Both texts sit together so neither is forgotten. */
export function useLanguage() {
  const lang = useContext(LanguageContext);
  return { lang, tr: (en: string, ml: string) => (lang === 'ml' ? ml : en) };
}

export const pick = (lang: Language, pair: Pair) => pair[lang === 'ml' ? 1 : 0];

export const STAGE_TEXT: Record<ApplicationStatus, Pair> = {
  recommended: ['Recommended', 'ശുപാർശ'],
  applied: ['Applied', 'അപേക്ഷിച്ചു'],
  verified: ['Verified', 'പരിശോധിച്ചു'],
  sanctioned: ['Sanctioned', 'അനുവദിച്ചു'],
  paid: ['Paid', 'തുക ലഭിച്ചു'],
};

export const CARE_TEXT: Record<CareStatus, Pair> = {
  Scheduled: ['Scheduled', 'നിശ്ചയിച്ചു'],
  Due: ['Due', 'സമയമായി'],
  Overdue: ['Overdue', 'വൈകി'],
  Escalated: ['Escalated', 'മേൽനടപടി'],
  Given: ['Done', 'പൂർത്തിയായി'],
  Closed: ['Ask health centre', 'ആരോഗ്യകേന്ദ്രത്തിൽ ചോദിക്കുക'],
};

export const ROLE_TEXT: Record<UserRole, Pair> = {
  ASHA: ['Field officer', 'ഫീൽഡ് ഓഫീസർ'],
  HI: ['Health Inspector', 'ഹെൽത്ത് ഇൻസ്പെക്ടർ'],
  ADMIN: ['Panchayat admin', 'പഞ്ചായത്ത് അഡ്മിൻ'],
  CITIZEN: ['Citizen', 'പൗരൻ'],
};

export const CATEGORY_TEXT: Record<SchemeCategory, Pair> = {
  Elderly: ['Elderly', 'വയോജനങ്ങൾ'],
  Women: ['Women', 'സ്ത്രീകൾ'],
  Disability: ['Disability', 'ഭിന്നശേഷി'],
  Health: ['Health', 'ആരോഗ്യം'],
  'Mother & Child': ['Mother & child', 'അമ്മയും കുഞ്ഞും'],
  'Housing & Fuel': ['Housing & fuel', 'വീടും ഇന്ധനവും'],
  Livelihood: ['Livelihood', 'ഉപജീവനം'],
  Education: ['Education', 'വിദ്യാഭ്യാസം'],
};

export const GRIEVANCE_TEXT: Record<GrievanceCategory, Pair> = {
  Delay: ['Delay', 'കാലതാമസം'],
  'Missing Benefit': ['Benefit not received', 'ആനുകൂല്യം ലഭിച്ചില്ല'],
  'Wrong Data': ['Wrong details', 'തെറ്റായ വിവരം'],
  'Rejected Application': ['Application rejected', 'അപേക്ഷ നിരസിച്ചു'],
};

export const GRIEVANCE_STATUS_TEXT: Record<GrievanceStatus, Pair> = {
  Open: ['Open', 'തുറന്നത്'],
  Assigned: ['Assigned', 'ഏൽപ്പിച്ചു'],
  Resolved: ['Resolved', 'പരിഹരിച്ചു'],
};

/** Reasons behind the order of schemes: [when it moved the scheme up, when it moved it down]. */
export const FACTOR_TEXT: Record<RankFactor['factor'], { up: Pair; down: Pair }> = {
  value: { up: ['Higher benefit value', 'കൂടുതൽ മൂല്യമുള്ള ആനുകൂല്യം'], down: ['Lower benefit value', 'കുറഞ്ഞ മൂല്യം'] },
  urgency: { up: ['More urgent scheme', 'കൂടുതൽ അടിയന്തരം'], down: ['Less urgent scheme', 'അടിയന്തരമല്ല'] },
  documents: { up: ['Documents are ready', 'രേഖകൾ തയ്യാർ'], down: ['Documents still needed', 'രേഖകൾ ബാക്കിയുണ്ട്'] },
  missing: { up: ['All details known', 'എല്ലാ വിവരങ്ങളും ലഭ്യം'], down: ['Details still missing', 'വിവരങ്ങൾ കുറവാണ്'] },
  vulnerability: { up: ['Person needs extra support', 'കൂടുതൽ പിന്തുണ ആവശ്യം'], down: ['No added vulnerability', 'പ്രത്യേക പരിഗണന ഇല്ല'] },
  income: { up: ['Low household income', 'കുറഞ്ഞ കുടുംബ വരുമാനം'], down: ['Higher household income', 'ഉയർന്ന വരുമാനം'] },
  age: { up: ['Age', 'പ്രായം'], down: ['Age', 'പ്രായം'] },
};
