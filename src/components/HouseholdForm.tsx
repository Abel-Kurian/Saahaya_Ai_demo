import React, { useState } from 'react';
import { View } from 'react-native';
import { FIELD_OPTIONS } from '../engine/fields';
import { newId, saveHousehold, saveMember } from '../store/actions';
import { useStore } from '../store/AppStore';
import { AreaType, Household, HouseType, IncomeBand, Language, Member, RationCardType } from '../types/models';
import { useLanguage } from '../utils/i18n';
import { MemberFields, MemberDraft, draftFromMember, emptyMember, memberFromDraft, memberErrors } from './MemberFields';
import { Banner, Button, Check, Chips, Field, Input, Option, Sheet, Text, YesNo } from './ui';

const optionsFor = (list: { value: string; en: string; ml: string }[], lang: Language) => list.map((o) => ({ value: o.value, label: o[lang] }));

/** Registers a household in three short steps: the home, consent, then the head of the family. Editing one uses the first two. */
export function HouseholdForm({ household: old, onClose, onSaved }: { household?: Household; onClose: () => void; onSaved?: (householdId: string) => void }) {
  const { data, run, today, session } = useStore();
  const { lang, tr } = useLanguage();
  const [step, setStep] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  const [headName, setHeadName] = useState(old?.headName ?? '');
  // Most families registered on a device live in the same panchayat.
  const [panchayat, setPanchayat] = useState(old?.panchayat ?? data.households[0]?.panchayat ?? '');
  const [areaType, setAreaType] = useState<AreaType>(old?.areaType ?? 'rural');
  const [ration, setRation] = useState(old?.rationCardType);
  const [income, setIncome] = useState(old?.incomeBand);
  const [upTo1Lakh, setUpTo1Lakh] = useState(old?.incomeUpTo1Lakh);
  const [house, setHouse] = useState(old?.houseType);
  const [land, setLand] = useState(old?.landCents?.toString() ?? '');
  const [hasLpg, setHasLpg] = useState(old?.hasLpg);
  const [secc, setSecc] = useState(old?.hasPmJaySecc);
  const [phone, setPhone] = useState(old?.phone ?? '');
  const [phoneOwner, setPhoneOwner] = useState(old && old.phoneOwner !== old.headName ? old.phoneOwner : '');
  const [language, setLanguage] = useState<Language>(old?.preferredLanguage ?? 'ml');
  const [sms, setSms] = useState(old?.smsConsent ?? false);
  const [consent, setConsent] = useState(!!old);
  const [member, setMember] = useState<MemberDraft>(emptyMember());

  const last = old ? 1 : 2;
  const need = tr('Please fill this in.', 'ഇത് പൂരിപ്പിക്കുക.');
  const landBad = land !== '' && !/^\d+(\.\d+)?$/.test(land);
  const phoneBad = phone !== '' && !/^[6-9]\d{9}$/.test(phone);
  const errors = [
    !headName.trim() || !panchayat.trim() || !ration || !income || !house || landBad,
    !consent || phoneBad || (sms && !phone),
    Object.keys(memberErrors({ ...member, name: headName }, today)).length > 0,
  ];

  const next = () => {
    if (errors[step]) return setShowErrors(true);
    setShowErrors(false);
    if (step < last) return setStep(step + 1);
    const details = {
      headName: headName.trim(), panchayat: panchayat.trim(), areaType, rationCardType: ration!, incomeBand: income!, incomeUpTo1Lakh: income === 'BPL' || income === 'LOW' ? upTo1Lakh : false, landCents: land === '' ? undefined : Number(land), houseType: house!,
      hasLpg, hasPmJaySecc: secc, phone, phoneOwner: phoneOwner.trim() || headName.trim(), preferredLanguage: language, smsConsent: sms,
    };
    if (old) {
      run((d, t) => saveHousehold(d, t, { ...old, ...details }), tr('Household details saved', 'കുടുംബ വിവരങ്ങൾ സേവ് ചെയ്തു'));
      return onClose();
    }
    const id = newId('hh');
    const first: Member = { ...memberFromDraft({ ...member, name: headName }, newId('mem'), id), relationToHead: 'Head' };
    run(
      (d, t) =>
        saveHousehold(
          d, t,
          {
            ...details, id, ward: session.ward ?? '',
            dataConsent: true, consentDate: t, updatedAt: '', syncStatus: 'synced',
          },
          first
        ),
      tr(`${headName.trim()} registered`, `${headName.trim()} ചേർത്തു`)
    );
    onClose();
    onSaved?.(id);
  };

  const titles = [tr('The home', 'വീട്'), old ? tr('Contact', 'ഫോൺ') : tr('Consent and contact', 'സമ്മതവും ഫോണും'), tr('Head of the household', 'കുടുംബനാഥൻ / നാഥ')];
  return (
    <Sheet
      visible
      onClose={onClose}
      title={old ? tr('Edit household', 'കുടുംബ വിവരങ്ങൾ തിരുത്തുക') : tr('Register household', 'കുടുംബം ചേർക്കുക')}
      footer={
        <>
          {step > 0 && <Button grow kind="secondary" label={tr('Back', 'പിന്നോട്ട്')} onPress={() => setStep(step - 1)} />}
          <Button grow label={step < last ? tr('Continue', 'തുടരുക') : tr('Save household', 'സേവ് ചെയ്യുക')} onPress={next} />
        </>
      }
    >
      <Text v="small">{tr(`Step ${step + 1} of ${last + 1}`, `ഘട്ടം ${step + 1} / ${last + 1}`)}</Text>
      <Text v="heading" style={{ marginBottom: 16 }}>{titles[step]}</Text>
      {showErrors && errors[step] && <Banner tone="danger">{tr('Some answers are missing or need fixing.', 'ചില വിവരങ്ങൾ വിട്ടുപോയി അല്ലെങ്കിൽ തിരുത്തണം.')}</Banner>}

      {step === 0 && (
        <View>
          <Field label={tr('Head of household', 'കുടുംബനാഥൻ / നാഥയുടെ പേര്')} error={showErrors && !headName.trim() ? need : undefined}>
            <Input label={tr('Head of household', 'പേര്')} value={headName} onChange={setHeadName} invalid={showErrors && !headName.trim()} />
          </Field>
          <Field label={tr('Panchayat', 'പഞ്ചായത്ത്')} error={showErrors && !panchayat.trim() ? need : undefined}>
            <Input label={tr('Panchayat', 'പഞ്ചായത്ത്')} value={panchayat} onChange={setPanchayat} invalid={showErrors && !panchayat.trim()} />
          </Field>
          <Field label={tr('Ration card', 'റേഷൻ കാർഡ്')} error={showErrors && !ration ? need : undefined}>
            <Chips options={optionsFor(FIELD_OPTIONS.rationCardType, lang) as Option<RationCardType>[]} value={ration} onChange={setRation} />
          </Field>
          <Field label={tr('Household income', 'കുടുംബ വരുമാനം')} hint={tr('Low means up to ₹3 lakh a year.', 'താഴ്ന്നത്: വർഷം ₹3 ലക്ഷം വരെ.')} error={showErrors && !income ? need : undefined}>
            <Chips options={optionsFor(FIELD_OPTIONS.incomeBand, lang) as Option<IncomeBand>[]} value={income} onChange={setIncome} />
          </Field>
          {(income === 'BPL' || income === 'LOW') && (
            <Field label={tr('Family income ₹1 lakh a year or less', 'കുടുംബ വരുമാനം വർഷം ₹1 ലക്ഷമോ അതിൽ കുറവോ')} hint={tr('About ₹8,300 a month for the whole family. Decides the pensions.', 'കുടുംബത്തിന് മുഴുവൻ മാസം ഏകദേശം ₹8,300. പെൻഷനുകൾ ഇതനുസരിച്ചാണ്.')}>
              <YesNo label="1 lakh" value={upTo1Lakh} onChange={setUpTo1Lakh} />
            </Field>
          )}
          <Field label={tr('House type', 'വീടിന്റെ തരം')} error={showErrors && !house ? need : undefined}>
            <Chips options={optionsFor(FIELD_OPTIONS.houseType, lang) as Option<HouseType>[]} value={house} onChange={setHouse} />
          </Field>
          <Field label={tr('Area', 'പ്രദേശം')}>
            <Chips options={optionsFor(FIELD_OPTIONS.areaType, lang) as Option<AreaType>[]} value={areaType} onChange={setAreaType} />
          </Field>
          <Field label={tr('Land owned, in cents', 'ഭൂമി (സെന്റ്)')} hint={tr('Type 0 if none. Leave empty if you have not asked.', 'ഇല്ലെങ്കിൽ 0. ചോദിച്ചിട്ടില്ലെങ്കിൽ ഒഴിച്ചിടുക.')} error={landBad ? tr('Use numbers only.', 'അക്കങ്ങൾ മാത്രം.') : undefined}>
            <Input label={tr('Land owned', 'ഭൂമി')} keyboard="numeric" value={land} onChange={setLand} invalid={landBad} />
          </Field>
          <Field label={tr('LPG connection', 'LPG കണക്ഷൻ')}>
            <YesNo label="LPG" value={hasLpg} onChange={setHasLpg} />
          </Field>
          <Field label={tr('On the SECC, RSBY or CHIS list', 'SECC, RSBY അല്ലെങ്കിൽ CHIS പട്ടികയിലുണ്ട്')} hint={tr('Decides KASP health cover.', 'KASP ആരോഗ്യ പരിരക്ഷ ഇതനുസരിച്ചാണ്.')}>
            <YesNo label="SECC" value={secc} onChange={setSecc} />
          </Field>
        </View>
      )}

      {step === 1 && (
        <View>
          {!old && <Banner>{tr('Read this to the family: “We record only what the scheme rules need. We keep the last four digits of Aadhaar, never the full number. You can withdraw at any time.”', 'കുടുംബത്തോട് വായിക്കുക: “പദ്ധതികൾക്ക് ആവശ്യമായ വിവരങ്ങൾ മാത്രം രേഖപ്പെടുത്തുന്നു. ആധാറിന്റെ അവസാന നാല് അക്കം മാത്രം സൂക്ഷിക്കുന്നു. എപ്പോൾ വേണമെങ്കിലും പിൻവലിക്കാം.”')}</Banner>}
          {!old && <Check checked={consent} onChange={setConsent} label={tr('The family agrees to their details being recorded', 'വിവരങ്ങൾ രേഖപ്പെടുത്താൻ കുടുംബം സമ്മതിക്കുന്നു')} />}
          {showErrors && !consent && <Text v="small" color="#AE2A20">{tr('Without consent the household cannot be registered.', 'സമ്മതമില്ലാതെ ചേർക്കാനാവില്ല.')}</Text>}
          <Check checked={sms} onChange={setSms} label={tr('They agree to get SMS reminders', 'SMS ഓർമ്മപ്പെടുത്തലുകൾക്ക് സമ്മതം')} />
          <Text v="small" style={{ marginBottom: 16 }}>{tr('Without SMS, reminders come as a printed card.', 'SMS ഇല്ലെങ്കിൽ അച്ചടിച്ച കാർഡ് നൽകും.')}</Text>
          <Field
            label={tr('Mobile number', 'മൊബൈൽ നമ്പർ')}
            error={phoneBad ? tr('Enter a 10-digit Indian mobile number.', '10 അക്ക മൊബൈൽ നമ്പർ നൽകുക.') : showErrors && sms && !phone ? tr('A number is needed for SMS.', 'SMS-ന് നമ്പർ വേണം.') : undefined}
          >
            <Input label={tr('Mobile number', 'മൊബൈൽ')} keyboard="phone-pad" maxLength={10} value={phone} onChange={setPhone} invalid={phoneBad} />
          </Field>
          <Field label={tr('Whose phone is it?', 'ആരുടെ ഫോൺ?')} hint={tr('Leave empty if it belongs to the head of the household.', 'കുടുംബനാഥന്റേതെങ്കിൽ ഒഴിച്ചിടുക.')}>
            <Input label={tr('Phone owner', 'ഫോൺ ഉടമ')} value={phoneOwner} onChange={setPhoneOwner} />
          </Field>
          <Field label={tr('Language for messages', 'സന്ദേശങ്ങളുടെ ഭാഷ')}>
            <Chips options={[{ value: 'ml', label: 'മലയാളം' }, { value: 'en', label: 'English' }]} value={language} onChange={setLanguage} />
          </Field>
        </View>
      )}

      {step === 2 && <MemberFields draft={{ ...member, name: headName }} onChange={setMember} showErrors={showErrors} hideName />}
    </Sheet>
  );
}

/** Adds a member to a household, or edits one. */
export function MemberForm({ householdId, member, onClose, onSaved }: { householdId: string; member?: Member; onClose: () => void; onSaved?: (id: string) => void }) {
  const { run, today } = useStore();
  const { tr } = useLanguage();
  const [draft, setDraft] = useState<MemberDraft>(member ? draftFromMember(member) : emptyMember());
  const [showErrors, setShowErrors] = useState(false);

  const save = () => {
    if (Object.keys(memberErrors(draft, today)).length > 0) return setShowErrors(true);
    const id = member?.id ?? newId('mem');
    const row = memberFromDraft(draft, id, householdId, member);
    run((d, t) => saveMember(d, t, row), tr(`${row.name} saved`, `${row.name} സേവ് ചെയ്തു`));
    onClose();
    onSaved?.(id);
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={member ? tr(`Edit ${member.name}`, `${member.name} – തിരുത്തുക`) : tr('Add member', 'അംഗത്തെ ചേർക്കുക')}
      footer={
        <>
          <Button grow kind="secondary" label={tr('Cancel', 'റദ്ദാക്കുക')} onPress={onClose} />
          <Button grow label={tr('Save member', 'സേവ് ചെയ്യുക')} onPress={save} />
        </>
      }
    >
      {showErrors && Object.keys(memberErrors(draft, today)).length > 0 && <Banner tone="danger">{tr('Some answers are missing or need fixing.', 'ചില വിവരങ്ങൾ വിട്ടുപോയി അല്ലെങ്കിൽ തിരുത്തണം.')}</Banner>}
      <MemberFields draft={draft} onChange={setDraft} showErrors={showErrors} />
    </Sheet>
  );
}
