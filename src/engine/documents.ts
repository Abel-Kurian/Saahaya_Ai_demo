import { HeldDocument } from '../types/models';

/** The one list of document names. Rules, member records and scans all use these. */
export const DOC = {
  aadhaar: 'Aadhaar card',
  ration: 'Ration card',
  income: 'Income certificate',
  bank: 'Bank passbook',
  death: 'Death certificate of husband',
  notRemarried: 'Non-remarriage certificate',
  unmarried: 'Unmarried certificate',
  selfDeclaration: 'Self-declaration',
  disability: 'Disability certificate',
  bedridden: 'Medical certificate (bedridden)',
  carerAadhaar: 'Carer’s Aadhaar card',
  welfareBoard: 'Agricultural welfare board ID',
  pmjay: 'PM-JAY / SECC family ID',
  mcp: 'Mother and child protection card',
  birth: 'Birth certificate',
  mcpOrBirth: 'Mother and child card or birth certificate',
  caste: 'Caste certificate',
  bplOrCaste: 'Ration card or caste certificate',
  landless: 'Landless / homeless certificate',
  land: 'Land tax receipt',
  bonafide: 'Student bonafide certificate',
  parentAadhaar: 'Parent’s Aadhaar card',
  projectReport: 'Approved project report',
  noLandHelp: 'Certificate of no earlier land help',
} as const;

const DOC_ML: Record<string, string> = {
  [DOC.aadhaar]: 'ആധാർ കാർഡ്',
  [DOC.ration]: 'റേഷൻ കാർഡ്',
  [DOC.income]: 'വരുമാന സർട്ടിഫിക്കറ്റ്',
  [DOC.bank]: 'ബാങ്ക് പാസ്ബുക്ക്',
  [DOC.death]: 'ഭർത്താവിന്റെ മരണ സർട്ടിഫിക്കറ്റ്',
  [DOC.notRemarried]: 'പുനർവിവാഹം ചെയ്തിട്ടില്ലെന്ന സർട്ടിഫിക്കറ്റ്',
  [DOC.unmarried]: 'അവിവാഹിത സർട്ടിഫിക്കറ്റ്',
  [DOC.selfDeclaration]: 'സത്യപ്രസ്താവന',
  [DOC.disability]: 'ഭിന്നശേഷി സർട്ടിഫിക്കറ്റ്',
  [DOC.bedridden]: 'കിടപ്പുരോഗി മെഡിക്കൽ സർട്ടിഫിക്കറ്റ്',
  [DOC.carerAadhaar]: 'പരിചാരകയുടെ ആധാർ കാർഡ്',
  [DOC.welfareBoard]: 'കർഷകത്തൊഴിലാളി ക്ഷേമനിധി കാർഡ്',
  [DOC.pmjay]: 'PM-JAY / SECC കുടുംബ ഐഡി',
  [DOC.mcp]: 'മാതൃ-ശിശു സംരക്ഷണ കാർഡ്',
  [DOC.birth]: 'ജനന സർട്ടിഫിക്കറ്റ്',
  [DOC.mcpOrBirth]: 'മാതൃ-ശിശു കാർഡ് അല്ലെങ്കിൽ ജനന സർട്ടിഫിക്കറ്റ്',
  [DOC.caste]: 'ജാതി സർട്ടിഫിക്കറ്റ്',
  [DOC.bplOrCaste]: 'റേഷൻ കാർഡ് അല്ലെങ്കിൽ ജാതി സർട്ടിഫിക്കറ്റ്',
  [DOC.landless]: 'ഭൂരഹിത / ഭവനരഹിത സർട്ടിഫിക്കറ്റ്',
  [DOC.land]: 'ഭൂനികുതി രസീത്',
  [DOC.bonafide]: 'ബോണഫൈഡ് സർട്ടിഫിക്കറ്റ്',
  [DOC.parentAadhaar]: 'രക്ഷിതാവിന്റെ ആധാർ കാർഡ്',
  [DOC.projectReport]: 'അംഗീകരിച്ച പ്രോജക്ട് റിപ്പോർട്ട്',
  [DOC.noLandHelp]: 'മുമ്പ് ഭൂമി സഹായം ലഭിച്ചിട്ടില്ലെന്ന സാക്ഷ്യപത്രം',
};

/** Requirements that more than one document can satisfy. */
const ALTERNATIVES: Record<string, string[]> = {
  [DOC.mcpOrBirth]: [DOC.mcp, DOC.birth],
  [DOC.bplOrCaste]: [DOC.ration, DOC.caste],
};

/** Documents a person can physically hold (leaves out the "either/or" requirements). */
export const HOLDABLE_DOCS: string[] = Object.values(DOC).filter((d) => !(d in ALTERNATIVES));

export function docLabel(type: string, lang: 'en' | 'ml'): string {
  return lang === 'ml' ? DOC_ML[type] ?? type : type;
}

export type DocState = 'held' | 'expired' | 'missing';

export function documentState(required: string, held: HeldDocument[], today: string): DocState {
  const accepted = ALTERNATIVES[required] ?? [required];
  const matches = held.filter((d) => accepted.includes(d.type));
  if (matches.length === 0) return 'missing';
  return matches.some((d) => !d.validUntil || d.validUntil >= today) ? 'held' : 'expired';
}
