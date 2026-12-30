import React from 'react';
import { View } from 'react-native';
import { IMMUNIZATION_SCHEDULE } from '../engine/careSchedule';
import { FIELD_OPTIONS } from '../engine/fields';
import { useStore } from '../store/AppStore';
import { CasteCategory, ChronicCondition, DoseGiven, EducationLevel, Gender, MaritalStatus, Member, Occupation } from '../types/models';
import { addDays, addMonths, ageInYears, daysBetween, isValidISODate } from '../utils/dates';
import { useLanguage } from '../utils/i18n';
import { Chips, Divider, Field, Input, Option, Text, YesNo } from './ui';

/** Form state. Numbers and dates stay as typed text until they are saved. */
export interface MemberDraft {
  name: string;
  dob: string;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  relation: string;
  caste?: CasteCategory;
  fisher: boolean;
  occupation?: Occupation;
  income: string;
  taxPayer?: boolean;
  epf?: boolean;
  servicePension?: boolean;
  otherPension?: boolean;
  disability: string;
  bedridden: boolean;
  carer: string;
  pregnant: boolean;
  edd: string;
  children: string;
  hospitalBirth?: boolean;
  chronic: ChronicCondition[];
  studying: boolean;
  education?: EducationLevel;
  aadhaar: string;
  doses: string[];
}

export function emptyMember(): MemberDraft {
  return { name: '', dob: '', relation: '', fisher: false, income: '', disability: '', bedridden: false, carer: '', pregnant: false, edd: '', children: '', chronic: [], studying: false, aadhaar: '', doses: [] };
}

const show = (d: string | undefined) => (d ? d.split('-').reverse().join('/') : '');

/** Reads 14/05/1958 (or 14-05-1958) into 1958-05-14. */
export function readDate(value: string): string | undefined {
  const m = value.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isValidISODate(iso) ? iso : undefined;
}

export function draftFromMember(m: Member): MemberDraft {
  return {
    name: m.name, dob: show(m.dob), gender: m.gender, maritalStatus: m.maritalStatus, relation: m.relationToHead, caste: m.casteCategory, fisher: m.isFisherFamily,
    occupation: m.occupation, income: m.monthlyIncome === undefined ? '' : String(m.monthlyIncome), taxPayer: m.isTaxPayer, epf: m.hasEpfEsi,
    servicePension: m.hasServicePension, otherPension: m.onOtherPension, disability: m.disabilityPct ? String(m.disabilityPct) : '', bedridden: m.isBedridden,
    carer: m.carerName ?? '', pregnant: m.isPregnant, edd: show(m.edd), children: m.livingChildrenCount === undefined ? '' : String(m.livingChildrenCount),
    hospitalBirth: m.institutionalDeliveryPlanned, chronic: m.chronicConditions, studying: m.isStudying, education: m.educationLevel,
    aadhaar: m.aadhaarLast4, doses: m.doses.map((d) => d.doseId),
  };
}

export type MemberErrors = Partial<Record<'name' | 'dob' | 'gender' | 'maritalStatus' | 'caste' | 'occupation' | 'income' | 'disability' | 'edd' | 'children' | 'aadhaar', true>>;

export function memberErrors(d: MemberDraft, today: string): MemberErrors {
  const e: MemberErrors = {};
  const dob = readDate(d.dob);
  const age = dob ? ageInYears(dob, today) : -1;
  if (!d.name.trim()) e.name = true;
  if (!dob || dob > today || age > 120) e.dob = true;
  if (!d.gender) e.gender = true;
  if (age >= 18 && !d.maritalStatus) e.maritalStatus = true;
  if (!d.caste) e.caste = true;
  if (age >= 18 && !d.occupation) e.occupation = true;
  if (d.income !== '' && !/^\d+$/.test(d.income)) e.income = true;
  if (d.disability !== '' && (!/^\d+$/.test(d.disability) || Number(d.disability) > 100)) e.disability = true;
  if (d.children !== '' && !/^\d{1,2}$/.test(d.children)) e.children = true;
  if (d.aadhaar !== '' && !/^\d{4}$/.test(d.aadhaar)) e.aadhaar = true;
  if (d.pregnant && canBePregnant(d, today)) {
    const edd = readDate(d.edd);
    // A due date can be at most about 40 weeks ahead, or a little behind if the birth is late.
    if (!edd || daysBetween(today, edd) > 285 || daysBetween(today, edd) < -21) e.edd = true;
  }
  return e;
}

function canBePregnant(d: MemberDraft, today: string): boolean {
  const dob = readDate(d.dob);
  const age = dob ? ageInYears(dob, today) : -1;
  return d.gender !== 'male' && age >= 15 && age <= 50;
}

export function memberFromDraft(d: MemberDraft, id: string, householdId: string, old?: Member): Member {
  const num = (s: string) => (s === '' ? undefined : Number(s));
  const child = !d.maritalStatus;
  const doses: DoseGiven[] = d.doses.map((doseId) => old?.doses.find((x) => x.doseId === doseId) ?? { doseId });
  return {
    id, householdId, name: d.name.trim(), dob: readDate(d.dob)!, gender: d.gender!, maritalStatus: d.maritalStatus ?? 'single',
    relationToHead: d.relation.trim() || 'Member', casteCategory: d.caste!, isFisherFamily: d.fisher, occupation: d.occupation ?? (d.studying ? 'student' : 'none'),
    // Children have none of these, so there is nothing to ask.
    monthlyIncome: child ? 0 : num(d.income), isTaxPayer: child ? false : d.taxPayer, hasEpfEsi: child ? false : d.epf,
    hasServicePension: child ? false : d.servicePension, onOtherPension: child ? false : d.otherPension,
    disabilityType: old?.disabilityType ?? '', disabilityPct: num(d.disability) ?? 0, isBedridden: d.bedridden, carerName: d.carer.trim() || undefined,
    isPregnant: d.pregnant, edd: d.pregnant ? readDate(d.edd) : undefined, ancVisits: d.pregnant ? old?.ancVisits ?? [] : [],
    livingChildrenCount: num(d.children), secondChildIsGirl: old?.secondChildIsGirl, institutionalDeliveryPlanned: d.pregnant ? d.hospitalBirth : false,
    chronicConditions: d.chronic, isStudying: d.studying, educationLevel: d.studying ? d.education : undefined, courseLevel: old?.courseLevel,
    aadhaarLast4: d.aadhaar, documents: old?.documents ?? [], schemesReceived: old?.schemesReceived ?? [], doses,
  };
}

interface Props {
  draft: MemberDraft;
  onChange: (d: MemberDraft) => void;
  showErrors: boolean;
  hideName?: boolean;
}

/** Only asks what applies: a child gets vaccine questions, a man is never asked about pregnancy. */
export function MemberFields({ draft: d, onChange, showErrors, hideName }: Props) {
  const { data, today } = useStore();
  // The server does not store Aadhaar digits, so with one they are not asked for.
  const noAadhaar = !!data.server;
  const { lang, tr } = useLanguage();
  const set = (patch: Partial<MemberDraft>) => onChange({ ...d, ...patch });
  const errors = showErrors ? memberErrors(d, today) : {};
  const need = tr('Please fill this in.', 'ഇത് പൂരിപ്പിക്കുക.');
  const digits = tr('Use numbers only.', 'അക്കങ്ങൾ മാത്രം.');
  const opts = <T extends string>(list: { value: string; en: string; ml: string }[]) => list.map((o) => ({ value: o.value as T, label: o[lang] })) as Option<T>[];

  const dob = readDate(d.dob);
  const age = dob ? ageInYears(dob, today) : -1;
  const adult = age >= 18;
  const child = age >= 0 && age <= 16;
  const mayBePregnant = canBePregnant(d, today);

  const dueDoses = dob && child
    ? IMMUNIZATION_SCHEDULE.filter((v) => (v.at.months ? addMonths(dob, v.at.months) : addDays(dob, (v.at.weeks ?? 0) * 7 + (v.at.days ?? 0))) <= today)
    : [];

  return (
    <View>
      {!hideName && (
        <>
          <Field label={tr('Full name', 'മുഴുവൻ പേര്')} error={errors.name && need}>
            <Input label={tr('Full name', 'പേര്')} value={d.name} onChange={(name) => set({ name })} invalid={errors.name} />
          </Field>
          <Field label={tr('Relation to head of household', 'കുടുംബനാഥനുമായുള്ള ബന്ധം')}>
            <Input label={tr('Relation', 'ബന്ധം')} placeholder={tr('Wife, son, mother', 'ഭാര്യ, മകൻ, അമ്മ')} value={d.relation} onChange={(relation) => set({ relation })} />
          </Field>
        </>
      )}
      <Field label={tr('Date of birth', 'ജനനത്തീയതി')} hint={age >= 0 ? tr(`Age ${age}`, `പ്രായം ${age}`) : tr('Day / month / year, for example 14/05/1958', 'ദിവസം / മാസം / വർഷം, ഉദാ: 14/05/1958')} error={errors.dob && tr('Enter a real date, like 14/05/1958.', 'ശരിയായ തീയതി നൽകുക, ഉദാ: 14/05/1958.')}>
        <Input label={tr('Date of birth', 'ജനനത്തീയതി')} placeholder="DD/MM/YYYY" value={d.dob} onChange={(v) => set({ dob: v })} invalid={errors.dob} />
      </Field>
      <Field label={tr('Gender', 'ലിംഗം')} error={errors.gender && need}>
        <Chips options={opts<Gender>(FIELD_OPTIONS.gender)} value={d.gender} onChange={(gender) => set({ gender })} />
      </Field>
      <Field label={tr('Caste category', 'ജാതി വിഭാഗം')} hint={tr('Used only where a scheme’s own rule asks for it.', 'പദ്ധതിയുടെ ചട്ടം ആവശ്യപ്പെടുന്നിടത്ത് മാത്രം ഉപയോഗിക്കുന്നു.')} error={errors.caste && need}>
        <Chips options={opts<CasteCategory>(FIELD_OPTIONS.casteCategory)} value={d.caste} onChange={(caste) => set({ caste })} />
      </Field>
      {!noAadhaar && <Field label={tr('Aadhaar, last 4 digits', 'ആധാർ, അവസാന 4 അക്കം')} hint={tr('Never write down the full number.', 'മുഴുവൻ നമ്പർ എഴുതരുത്.')} error={errors.aadhaar && tr('Enter exactly 4 digits.', 'കൃത്യം 4 അക്കം.')}>
        <Input label="Aadhaar" keyboard="numeric" maxLength={4} value={d.aadhaar} onChange={(aadhaar) => set({ aadhaar })} invalid={errors.aadhaar} />
      </Field>}

      {adult && (
        <>
          <Divider />
          <Text v="heading" style={{ marginVertical: 14 }}>{tr('Family and work', 'കുടുംബവും തൊഴിലും')}</Text>
          <Field label={tr('Marital status', 'വൈവാഹിക നില')} error={errors.maritalStatus && need}>
            <Chips options={opts<MaritalStatus>(FIELD_OPTIONS.maritalStatus.filter((o) => o.value !== 'single'))} value={d.maritalStatus} onChange={(maritalStatus) => set({ maritalStatus })} />
          </Field>
          <Field label={tr('Occupation', 'തൊഴിൽ')} error={errors.occupation && need}>
            <Chips options={opts<Occupation>(FIELD_OPTIONS.occupation)} value={d.occupation} onChange={(occupation) => set({ occupation, studying: occupation === 'student' ? true : d.studying })} />
          </Field>
          <Field label={tr('Own monthly income (₹)', 'സ്വന്തം മാസ വരുമാനം (₹)')} hint={tr('Leave empty if you have not asked.', 'ചോദിച്ചിട്ടില്ലെങ്കിൽ ഒഴിച്ചിടുക.')} error={errors.income && digits}>
            <Input label={tr('Monthly income', 'മാസ വരുമാനം')} keyboard="numeric" value={d.income} onChange={(income) => set({ income })} invalid={errors.income} />
          </Field>
          <Field label={tr('Living children', 'ജീവിച്ചിരിക്കുന്ന കുട്ടികൾ')} error={errors.children && digits}>
            <Input label={tr('Living children', 'കുട്ടികൾ')} keyboard="numeric" maxLength={2} value={d.children} onChange={(children) => set({ children })} invalid={errors.children} />
          </Field>
          <Field label={tr('Pays income tax', 'ആദായനികുതി അടയ്ക്കുന്നു')}><YesNo label="tax" value={d.taxPayer} onChange={(taxPayer) => set({ taxPayer })} /></Field>
          <Field label={tr('Covered by EPF or ESI', 'EPF / ESI ഉണ്ട്')}><YesNo label="EPF" value={d.epf} onChange={(epf) => set({ epf })} /></Field>
          <Field label={tr('Gets a service pension', 'സർവീസ് പെൻഷൻ')}><YesNo label="service pension" value={d.servicePension} onChange={(servicePension) => set({ servicePension })} /></Field>
          <Field label={tr('Already gets a social security pension', 'നിലവിൽ ക്ഷേമ പെൻഷൻ ലഭിക്കുന്നു')}><YesNo label="social pension" value={d.otherPension} onChange={(otherPension) => set({ otherPension })} /></Field>
        </>
      )}

      {age >= 5 && (
        <>
          <Field label={tr('Studying now', 'ഇപ്പോൾ പഠിക്കുന്നു')}><YesNo label="studying" allowUnknown={false} value={d.studying} onChange={(v) => set({ studying: !!v })} /></Field>
          {d.studying && (
            <Field label={tr('Level of study', 'പഠനനില')}>
              <Chips options={opts<EducationLevel>(FIELD_OPTIONS.educationLevel)} value={d.education} onChange={(education) => set({ education })} />
            </Field>
          )}
        </>
      )}

      {age >= 0 && (
        <>
          <Divider />
          <Text v="heading" style={{ marginVertical: 14 }}>{tr('Health', 'ആരോഗ്യം')}</Text>
        </>
      )}
      {mayBePregnant && (
        <>
          <Field label={tr('Pregnant', 'ഗർഭിണി')}><YesNo label="pregnant" allowUnknown={false} value={d.pregnant} onChange={(v) => set({ pregnant: !!v })} /></Field>
          {d.pregnant && (
            <>
              <Field label={tr('Expected delivery date', 'പ്രസവ തീയതി')} error={errors.edd && tr('Enter the date on the MCP card, within the next 40 weeks.', 'MCP കാർഡിലെ തീയതി നൽകുക (അടുത്ത 40 ആഴ്ചയ്ക്കുള്ളിൽ).')}>
                <Input label="EDD" placeholder="DD/MM/YYYY" value={d.edd} onChange={(edd) => set({ edd })} invalid={errors.edd} />
              </Field>
              <Field label={tr('Hospital delivery planned', 'ആശുപത്രി പ്രസവം ആസൂത്രണം ചെയ്തു')}><YesNo label="hospital" value={d.hospitalBirth} onChange={(hospitalBirth) => set({ hospitalBirth })} /></Field>
            </>
          )}
        </>
      )}
      {adult && (
        <Field label={tr('Long-term conditions', 'ദീർഘകാല രോഗങ്ങൾ')}>
          <Chips
            options={[{ value: 'BP', label: tr('High blood pressure', 'രക്തസമ്മർദ്ദം') }, { value: 'DM', label: tr('Diabetes', 'പ്രമേഹം') }] as Option<ChronicCondition>[]}
            value={d.chronic}
            onChange={(c) => set({ chronic: d.chronic.includes(c) ? d.chronic.filter((x) => x !== c) : [...d.chronic, c] })}
          />
        </Field>
      )}
      {age >= 0 && (
        <>
          <Field label={tr('Disability on certificate (%)', 'സർട്ടിഫിക്കറ്റിലെ ഭിന്നശേഷി (%)')} hint={tr('Leave empty if none.', 'ഇല്ലെങ്കിൽ ഒഴിച്ചിടുക.')} error={errors.disability && tr('Enter a number from 0 to 100.', '0 മുതൽ 100 വരെ.')}>
            <Input label={tr('Disability', 'ഭിന്നശേഷി')} keyboard="numeric" maxLength={3} value={d.disability} onChange={(disability) => set({ disability })} invalid={errors.disability} />
          </Field>
          <Field label={tr('Bedridden', 'കിടപ്പുരോഗി')}><YesNo label="bedridden" allowUnknown={false} value={d.bedridden} onChange={(v) => set({ bedridden: !!v })} /></Field>
          {d.bedridden && (
            <Field label={tr('Who cares for them?', 'ആരാണ് പരിചരിക്കുന്നത്?')}>
              <Input label={tr('Carer', 'പരിചാരക')} value={d.carer} onChange={(carer) => set({ carer })} />
            </Field>
          )}
        </>
      )}
      {dueDoses.length > 0 && (
        <Field label={tr('Vaccines already given', 'നൽകിയ വാക്സിനുകൾ')} hint={tr('Tick what the mother and child card shows. Reminders start for the rest.', 'കാർഡിൽ കാണുന്നവ തിരഞ്ഞെടുക്കുക. ബാക്കിയുള്ളവയ്ക്ക് ഓർമ്മപ്പെടുത്തൽ തുടങ്ങും.')}>
          <Chips
            options={[{ value: '*', label: tr('All of these', 'ഇവയെല്ലാം') }, ...dueDoses.map((v) => ({ value: v.id, label: v.name }))]}
            value={dueDoses.every((v) => d.doses.includes(v.id)) ? ['*', ...d.doses] : d.doses}
            onChange={(id) => {
              const all = dueDoses.map((v) => v.id);
              if (id === '*') return set({ doses: all.every((x) => d.doses.includes(x)) ? [] : all });
              set({ doses: d.doses.includes(id) ? d.doses.filter((x) => x !== id) : [...d.doses, id] });
            }}
          />
        </Field>
      )}
    </View>
  );
}
