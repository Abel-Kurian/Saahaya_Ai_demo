import { Language } from '../types/models';

/**
 * Numbers the assistant may offer. Checked on 30 December 2026 against government pages: 108 and 1056
 * (ernakulam.nic.in), 112, 181 and 1098 (india.gov.in, ncw.gov.in), 14416 (pib.gov.in).
 */
export const HELPLINES = {
  ambulance: { number: '108', en: 'Ambulance', ml: 'ആംബുലൻസ്' },
  emergency: { number: '112', en: 'Police, fire or any emergency', ml: 'പോലീസ്, ഫയർ, അടിയന്തര സഹായം' },
  women: { number: '181', en: 'Women’s helpline (Mitra)', ml: 'വനിതാ ഹെൽപ്പ്‌ലൈൻ (മിത്ര)' },
  child: { number: '1098', en: 'Child helpline', ml: 'ചൈൽഡ് ഹെൽപ്പ്‌ലൈൻ' },
  mind: { number: '14416', en: 'Tele-MANAS, someone to talk to', ml: 'ടെലി-മനസ്, സംസാരിക്കാൻ ഒരാൾ' },
  health: { number: '1056', en: 'DISHA health advice', ml: 'ദിശ ആരോഗ്യ ഉപദേശം' },
} as const;

export type HelplineId = keyof typeof HELPLINES;

export const helplineText = (id: HelplineId, lang: Language) => `${HELPLINES[id][lang]}: ${HELPLINES[id].number}`;
