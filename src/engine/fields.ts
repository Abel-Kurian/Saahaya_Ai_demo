import { Language, RuleCondition, RuleOperator, RuleValue } from '../types/models';

export interface FieldOption {
  value: string;
  en: string;
  ml: string;
}

/** Everything the app knows about a fact: how to ask for it, label it and compare it. */
export interface FieldDef {
  scope: 'member' | 'household';
  field: string;
  kind: 'number' | 'boolean' | 'choice' | 'text';
  en: string;
  ml: string;
  /** Asked when the fact is missing. */
  askEn: string;
  askMl: string;
  options?: FieldOption[];
  /** Worked out by the app, so it can be used in rules but never asked for. */
  derived?: boolean;
}

const o = (value: string, en: string, ml: string): FieldOption => ({ value, en, ml });

export const FIELD_OPTIONS = {
  gender: [o('female', 'Female', 'സ്ത്രീ'), o('male', 'Male', 'പുരുഷൻ'), o('transgender', 'Transgender', 'ട്രാൻസ്ജെൻഡർ')],
  maritalStatus: [
    o('married', 'Married', 'വിവാഹിത/ൻ'),
    o('widowed', 'Widowed', 'വിധവ / വിഭാര്യൻ'),
    o('deserted', 'Deserted', 'ഉപേക്ഷിക്കപ്പെട്ടത്'),
    o('unmarried', 'Never married', 'അവിവാഹിത/ൻ'),
    o('single', 'Child / not applicable', 'കുട്ടി / ബാധകമല്ല'),
  ],
  casteCategory: [o('SC', 'SC', 'SC'), o('ST', 'ST', 'ST'), o('OBC', 'OBC', 'OBC'), o('GENERAL', 'General', 'ജനറൽ')],
  occupation: [
    o('farmer', 'Farmer', 'കർഷകൻ'),
    o('agri_worker', 'Farm worker', 'കർഷകത്തൊഴിലാളി'),
    o('unorganised', 'Unorganised worker', 'അസംഘടിത തൊഴിലാളി'),
    o('govt_employee', 'Government employee', 'സർക്കാർ ജീവനക്കാർ'),
    o('unemployed', 'Unemployed', 'തൊഴിൽരഹിതർ'),
    o('homemaker', 'Homemaker', 'വീട്ടമ്മ'),
    o('student', 'Student', 'വിദ്യാർത്ഥി'),
    o('none', 'Not applicable', 'ബാധകമല്ല'),
  ],
  educationLevel: [
    o('school', 'School (up to class 10)', 'സ്കൂൾ (പത്താം ക്ലാസ് വരെ)'),
    o('higher_secondary', 'Higher secondary', 'ഹയർ സെക്കൻഡറി'),
    o('diploma', 'Diploma / ITI', 'ഡിപ്ലോമ / ITI'),
    o('degree', 'Degree', 'ബിരുദം'),
    o('postgraduate', 'Postgraduate', 'ബിരുദാനന്തരം'),
  ],
  areaType: [o('rural', 'Rural', 'ഗ്രാമം'), o('urban', 'Urban', 'നഗരം')],
  rationCardType: [
    o('AAY', 'Yellow (AAY)', 'മഞ്ഞ (AAY)'),
    o('PHH', 'Pink (PHH)', 'പിങ്ക് (PHH)'),
    o('BLUE', 'Blue', 'നീല'),
    o('WHITE', 'White', 'വെള്ള'),
    o('NONE', 'No card', 'കാർഡ് ഇല്ല'),
  ],
  incomeBand: [
    o('BPL', 'Below poverty line', 'ദാരിദ്ര്യരേഖയ്ക്ക് താഴെ'),
    o('LOW', 'Low', 'താഴ്ന്നത്'),
    o('MIDDLE', 'Middle', 'ഇടത്തരം'),
    o('HIGH', 'High', 'ഉയർന്നത്'),
  ],
  houseType: [
    o('homeless', 'No house', 'വീടില്ല'),
    o('kacha', 'Kacha', 'ഓല / മൺവീട്'),
    o('semi_pucca', 'Semi-pucca', 'ഭാഗികമായി ഉറപ്പുള്ളത്'),
    o('pucca', 'Pucca', 'ഉറപ്പുള്ള വീട്'),
  ],
};

export const FIELDS: FieldDef[] = [
  { scope: 'member', field: 'age', kind: 'number', en: 'Age', ml: 'പ്രായം', askEn: 'Date of birth', askMl: 'ജനനത്തീയതി', derived: true },
  { scope: 'member', field: 'gender', kind: 'choice', en: 'Gender', ml: 'ലിംഗം', askEn: 'Gender', askMl: 'ലിംഗം', options: FIELD_OPTIONS.gender },
  { scope: 'member', field: 'maritalStatus', kind: 'choice', en: 'Marital status', ml: 'വൈവാഹിക നില', askEn: 'Marital status', askMl: 'വൈവാഹിക നില', options: FIELD_OPTIONS.maritalStatus },
  { scope: 'member', field: 'casteCategory', kind: 'choice', en: 'Caste category', ml: 'ജാതി വിഭാഗം', askEn: 'Caste category', askMl: 'ജാതി വിഭാഗം', options: FIELD_OPTIONS.casteCategory },
  { scope: 'member', field: 'isFisherFamily', kind: 'boolean', en: 'Fisher family', ml: 'മത്സ്യത്തൊഴിലാളി കുടുംബം', askEn: 'Is this a fisher family?', askMl: 'മത്സ്യത്തൊഴിലാളി കുടുംബമാണോ?' },
  { scope: 'member', field: 'occupation', kind: 'choice', en: 'Occupation', ml: 'തൊഴിൽ', askEn: 'Occupation', askMl: 'തൊഴിൽ', options: FIELD_OPTIONS.occupation },
  { scope: 'member', field: 'monthlyIncome', kind: 'number', en: 'Monthly income (₹)', ml: 'മാസ വരുമാനം (₹)', askEn: 'Monthly income in rupees', askMl: 'മാസ വരുമാനം (രൂപ)' },
  { scope: 'member', field: 'isTaxPayer', kind: 'boolean', en: 'Pays income tax', ml: 'ആദായനികുതി അടയ്ക്കുന്നു', askEn: 'Do they pay income tax?', askMl: 'ആദായനികുതി അടയ്ക്കുന്നുണ്ടോ?' },
  { scope: 'member', field: 'hasEpfEsi', kind: 'boolean', en: 'Covered by EPF or ESI', ml: 'EPF / ESI ഉണ്ട്', askEn: 'Are they covered by EPF or ESI?', askMl: 'EPF അല്ലെങ്കിൽ ESI ഉണ്ടോ?' },
  { scope: 'member', field: 'hasServicePension', kind: 'boolean', en: 'Gets a service pension', ml: 'സർവീസ് പെൻഷൻ ലഭിക്കുന്നു', askEn: 'Do they get a service pension?', askMl: 'സർവീസ് പെൻഷൻ ലഭിക്കുന്നുണ്ടോ?' },
  { scope: 'member', field: 'onOtherPension', kind: 'boolean', en: 'Gets another social pension', ml: 'മറ്റൊരു ക്ഷേമ പെൻഷൻ ലഭിക്കുന്നു', askEn: 'Do they already get a social security pension?', askMl: 'നിലവിൽ ക്ഷേമ പെൻഷൻ ലഭിക്കുന്നുണ്ടോ?' },
  { scope: 'member', field: 'disabilityPct', kind: 'number', en: 'Disability (%)', ml: 'ഭിന്നശേഷി (%)', askEn: 'Disability percentage on the certificate', askMl: 'സർട്ടിഫിക്കറ്റിലെ ഭിന്നശേഷി ശതമാനം' },
  { scope: 'member', field: 'isBedridden', kind: 'boolean', en: 'Bedridden', ml: 'കിടപ്പുരോഗി', askEn: 'Are they bedridden?', askMl: 'കിടപ്പുരോഗിയാണോ?' },
  { scope: 'member', field: 'carerName', kind: 'text', en: 'Carer named', ml: 'പരിചരിക്കുന്നയാൾ', askEn: 'Name of the person caring for them', askMl: 'പരിചരിക്കുന്നയാളുടെ പേര്' },
  { scope: 'member', field: 'isPregnant', kind: 'boolean', en: 'Pregnant', ml: 'ഗർഭിണി', askEn: 'Is she pregnant?', askMl: 'ഗർഭിണിയാണോ?' },
  { scope: 'member', field: 'livingChildrenCount', kind: 'number', en: 'Living children', ml: 'ജീവിച്ചിരിക്കുന്ന കുട്ടികൾ', askEn: 'How many living children?', askMl: 'എത്ര കുട്ടികളുണ്ട്?' },
  { scope: 'member', field: 'secondChildIsGirl', kind: 'boolean', en: 'Second child is a girl', ml: 'രണ്ടാമത്തെ കുട്ടി പെൺകുട്ടി', askEn: 'Is the second child a girl? (answer after the birth)', askMl: 'രണ്ടാമത്തെ കുട്ടി പെൺകുട്ടിയാണോ? (പ്രസവശേഷം)' },
  { scope: 'member', field: 'institutionalDeliveryPlanned', kind: 'boolean', en: 'Hospital delivery planned', ml: 'ആശുപത്രി പ്രസവം', askEn: 'Is a hospital delivery planned?', askMl: 'ആശുപത്രിയിൽ പ്രസവം ആസൂത്രണം ചെയ്തിട്ടുണ്ടോ?' },
  { scope: 'member', field: 'isStudying', kind: 'boolean', en: 'Studying', ml: 'പഠിക്കുന്നു', askEn: 'Are they studying?', askMl: 'പഠിക്കുന്നുണ്ടോ?' },
  { scope: 'member', field: 'educationLevel', kind: 'choice', en: 'Level of study', ml: 'പഠനനില', askEn: 'What are they studying?', askMl: 'എന്താണ് പഠിക്കുന്നത്?', options: FIELD_OPTIONS.educationLevel },
  { scope: 'household', field: 'areaType', kind: 'choice', en: 'Area', ml: 'പ്രദേശം', askEn: 'Rural or urban', askMl: 'ഗ്രാമമോ നഗരമോ', options: FIELD_OPTIONS.areaType },
  { scope: 'household', field: 'rationCardType', kind: 'choice', en: 'Ration card', ml: 'റേഷൻ കാർഡ്', askEn: 'Ration card colour', askMl: 'റേഷൻ കാർഡിന്റെ നിറം', options: FIELD_OPTIONS.rationCardType },
  { scope: 'household', field: 'incomeBand', kind: 'choice', en: 'Household income', ml: 'കുടുംബ വരുമാനം', askEn: 'Household income', askMl: 'കുടുംബ വരുമാനം', options: FIELD_OPTIONS.incomeBand },
  { scope: 'household', field: 'incomeUpTo1Lakh', kind: 'boolean', en: 'Family income ₹1 lakh a year or less', ml: 'കുടുംബ വരുമാനം വർഷം ₹1 ലക്ഷമോ അതിൽ കുറവോ', askEn: 'Is the family’s income ₹1 lakh a year or less?', askMl: 'കുടുംബത്തിന്റെ വാർഷിക വരുമാനം ₹1 ലക്ഷമോ അതിൽ കുറവോ ആണോ?' },
  { scope: 'household', field: 'landCents', kind: 'number', en: 'Land owned (cents)', ml: 'ഭൂമി (സെന്റ്)', askEn: 'Land owned, in cents', askMl: 'സ്വന്തം ഭൂമി (സെന്റ്)' },
  { scope: 'household', field: 'houseType', kind: 'choice', en: 'House type', ml: 'വീടിന്റെ തരം', askEn: 'House type', askMl: 'വീടിന്റെ തരം', options: FIELD_OPTIONS.houseType },
  { scope: 'household', field: 'hasLpg', kind: 'boolean', en: 'Has an LPG connection', ml: 'LPG കണക്ഷൻ ഉണ്ട്', askEn: 'Is there an LPG connection?', askMl: 'LPG കണക്ഷൻ ഉണ്ടോ?' },
  { scope: 'household', field: 'hasPmJaySecc', kind: 'boolean', en: 'On the SECC / RSBY / CHIS list', ml: 'SECC / RSBY / CHIS പട്ടികയിലുണ്ട്', askEn: 'Is the family on the SECC, RSBY or CHIS list?', askMl: 'കുടുംബം SECC, RSBY അല്ലെങ്കിൽ CHIS പട്ടികയിലുണ്ടോ?' },
  { scope: 'household', field: 'hasGovtEmployee', kind: 'boolean', en: 'Has a government employee', ml: 'സർക്കാർ ജീവനക്കാരുണ്ട്', askEn: '', askMl: '', derived: true },
];

export function findField(scope: string, field: string): FieldDef | undefined {
  return FIELDS.find((f) => f.scope === scope && f.field === field);
}

export function optionLabel(def: FieldDef | undefined, value: unknown, lang: Language): string {
  const opt = def?.options?.find((x) => x.value === value);
  return opt ? opt[lang] : String(value);
}

export const OPERATORS_BY_KIND: Record<FieldDef['kind'], RuleOperator[]> = {
  number: ['>=', '<=', '>', '<', '='],
  boolean: ['='],
  choice: ['in', 'not_in'],
  text: ['!='],
};

const OP_TEXT: Record<RuleOperator, { en: string; ml: string }> = {
  '>=': { en: 'at least', ml: 'കുറഞ്ഞത്' },
  '<=': { en: 'at most', ml: 'പരമാവധി' },
  '>': { en: 'more than', ml: 'ഇതിൽ കൂടുതൽ:' },
  '<': { en: 'less than', ml: 'ഇതിൽ കുറവ്:' },
  '=': { en: 'is', ml: '' },
  '!=': { en: 'is not', ml: 'അല്ല:' },
  in: { en: 'is one of', ml: 'ഇവയിലൊന്ന്:' },
  not_in: { en: 'is not', ml: 'ഇവയല്ല:' },
};

export function operatorLabel(op: RuleOperator, lang: Language): string {
  return OP_TEXT[op][lang] || '=';
}

/** Plain-language text for a condition, built from its data so edited rules always read correctly. */
export function describeCondition(
  cond: Pick<RuleCondition, 'scope' | 'field' | 'op' | 'value'>,
  lang: Language,
  negate = false
): string {
  const def = findField(cond.scope, cond.field);
  const name = def ? def[lang] : cond.field;
  if (def?.kind === 'boolean') {
    const positive = (cond.value === true) !== negate;
    if (lang === 'ml') return `${name}: ${positive ? 'അതെ' : 'അല്ല'}`;
    return `${name}: ${positive ? 'yes' : 'no'}`;
  }
  if (def?.kind === 'text') return name;
  const values = (Array.isArray(cond.value) ? cond.value : [cond.value]) as (string | number | boolean)[];
  const text = values.map((v) => optionLabel(def, v, lang)).join(lang === 'ml' ? ', ' : ' or ');
  const single = values.length === 1 && cond.op === 'in';
  const not = negate ? (lang === 'ml' ? 'ആകരുത് – ' : 'must not be: ') : '';
  if (single) return `${name}: ${not}${text}`;
  if (cond.op === 'in') return `${name}: ${not}${text}`;
  return `${name}: ${not}${OP_TEXT[cond.op][lang]} ${text}`.replace(/\s+/g, ' ');
}

export function defaultValueFor(def: FieldDef): RuleValue {
  if (def.kind === 'number') return 0;
  if (def.kind === 'boolean') return true;
  if (def.kind === 'choice') return [def.options![0].value];
  return '';
}
