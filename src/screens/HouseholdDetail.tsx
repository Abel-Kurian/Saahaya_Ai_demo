import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { NewAccountSheet } from '../components/AccountSheets';
import { HouseholdForm, MemberForm } from '../components/HouseholdForm';
import { QrCode } from '../components/QrCode';
import { SchemeRow } from '../components/SchemeCard';
import { Platform } from 'react-native';
import { Badge, Banner, Button, Card, Chips, Empty, Field, Icon, Input, PageHeader, Row, Screen, Section, Sheet, Tabs, Text, YesNo } from '../components/ui';
import { allCareEvents, isOpen } from '../engine/careSchedule';
import { docLabel, HOLDABLE_DOCS } from '../engine/documents';
import { evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { FIELD_OPTIONS, FieldDef, findField, optionLabel } from '../engine/fields';
import { findApplication } from '../engine/worklist';
import { saveHousehold, saveMember, setDocument, startApplication } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { EligibilityResult, Household, Member } from '../types/models';
import { ageInMonths, ageInYears, formatDate } from '../utils/dates';
import { canPrint, cardText, openSms, printCard, shareCard } from '../utils/benefitCard';
import { CATEGORY_TEXT, pick, useLanguage } from '../utils/i18n';
import { cardCode } from '../utils/qr';

interface Props {
  householdId: string;
  initialMemberId?: string | null;
  onBack?: () => void;
  onOpenApplications: () => void;
}

export function HouseholdDetail({ householdId, initialMemberId, onBack, onOpenApplications }: Props) {
  const { data, today, session, allowed, run } = useStore();
  const { lang, tr } = useLanguage();
  const household = data.households.find((h) => h.id === householdId);
  const people = useMemo(() => data.members.filter((m) => m.householdId === householdId), [data.members, householdId]);
  const [memberId, setMemberId] = useState(initialMemberId ?? people[0]?.id);
  const [tab, setTab] = useState<'schemes' | 'details' | 'documents'>('schemes');
  const [showRest, setShowRest] = useState(false);
  const [form, setForm] = useState<'add' | 'edit' | 'home' | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const member = people.find((m) => m.id === memberId) ?? people[0];

  const results = useMemo(
    () => (household && member ? evaluateMemberAllSchemes(member, household, data.schemes, data.rules, { today, householdMembers: people }) : []),
    [household, member, people, data.schemes, data.rules, today]
  );

  if (!household || !member) return <Screen><Empty icon="alert-circle-outline" title={tr('This household is not available', 'ഈ കുടുംബം ലഭ്യമല്ല')} /></Screen>;

  const canEdit = allowed('household.edit');
  const appFor = (r: EligibilityResult) => findApplication(data.applications, r.scheme, member);
  const ready = results.filter((r) => r.outcome === 'eligible' && (r.scheme.availability === 'open' || appFor(r)));
  const missing = results.filter((r) => r.outcome === 'missing_info' && r.scheme.availability === 'open');
  const closed = results.filter((r) => r.outcome === 'eligible' && r.scheme.availability !== 'open' && !appFor(r));
  const rest = results.filter((r) => r.outcome === 'not_eligible' || (r.outcome === 'missing_info' && r.scheme.availability !== 'open'));
  const pensions = ready.filter((r) => r.scheme.isSocialPension);
  const due = allCareEvents(data, today).filter((e) => e.householdId === household.id && isOpen(e));

  const card = (list: EligibilityResult[]) => (
    <Card flush>
      {list.map((r, i) => (
        <SchemeRow
          key={`${member.id}:${r.scheme.id}`}
          result={r}
          member={member}
          application={appFor(r)}
          first={i === 0}
          onOpenApplications={onOpenApplications}
          onStart={canEdit ? () => run((d, t) => startApplication(d, t, member, r.scheme), tr(`${r.scheme.name} added to applications`, 'അപേക്ഷകളിൽ ചേർത്തു')) : undefined}
        />
      ))}
    </Card>
  );
  // Families see schemes under group headings. The group holding the best match comes first.
  const rows = (list: EligibilityResult[]) =>
    session.role !== 'CITIZEN' ? card(list) : Array.from(new Set(list.map((r) => r.scheme.category))).map((c) => (
      <View key={c} style={{ marginBottom: 16 }}>
        <Text v="strong" style={{ marginBottom: 6 }} color={COLORS.brand}>{pick(lang, CATEGORY_TEXT[c])}</Text>
        {card(list.filter((r) => r.scheme.category === c))}
      </View>
    ));

  return (
    <Screen>
      <PageHeader
        onBack={onBack}
        title={household.headName}
        subtitle={`${household.ward}, ${household.panchayat}${household.phone ? `, ${household.phone}` : ''}`}
        action={<Button kind="secondary" icon="print-outline" label={tr('Card or SMS', 'കാർഡ് / SMS')} onPress={() => setCardOpen(true)} />}
      />

      <View style={{ marginBottom: 20 }}>
        <Chips
          label={tr('Household members', 'കുടുംബാംഗങ്ങൾ')}
          options={people.map((m) => ({ value: m.id, label: m.name }))}
          value={member.id}
          onChange={setMemberId}
        />
        <Row wrap gap={8}>
          {canEdit && <Button small kind="quiet" icon="person-add-outline" label={tr('Add member', 'അംഗത്തെ ചേർക്കുക')} onPress={() => setForm('add')} />}
          {allowed('accounts.manage') && <Button small kind="quiet" icon="key-outline" label={tr('Family sign-in', 'കുടുംബ സൈൻ ഇൻ')} onPress={() => setSignIn(true)} />}
        </Row>
      </View>

      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'schemes', label: tr('Schemes', 'പദ്ധതികൾ') },
          { value: 'details', label: tr('Details', 'വിവരങ്ങൾ') },
          { value: 'documents', label: tr('Documents', 'രേഖകൾ') },
        ]}
      />

      {tab === 'schemes' && (
        <View>
          {canEdit && missing.length > 0 && <MissingQuestions key={member.id} results={missing} member={member} household={household} />}

          <Section
            title={tr(`Schemes ${member.name} can apply for`, `${member.name} – അപേക്ഷിക്കാവുന്ന പദ്ധതികൾ`)}
            note={ready.length > 1 ? tr('Best one to start with is first.', 'ആദ്യം തുടങ്ങേണ്ടത് മുകളിൽ.') : undefined}
          >
            {pensions.length > 1 && !pensions.some(appFor) && (
              <Banner>{tr('More than one pension matches. A person normally gets only one, so pick the best fit. The panchayat checks this.', 'ഒന്നിലധികം പെൻഷൻ പൊരുത്തപ്പെടുന്നു. സാധാരണ ഒരാൾക്ക് ഒന്നേ ലഭിക്കൂ. പഞ്ചായത്ത് ഇത് പരിശോധിക്കും.')}</Banner>
            )}
            {member.onOtherPension && pensions.some((r) => !appFor(r)) && (
              <Banner tone="warning">{tr(`${member.name} already gets a pension. Ask the panchayat before applying for another.`, `${member.name}-ന് നിലവിൽ പെൻഷനുണ്ട്. മറ്റൊന്നിന് അപേക്ഷിക്കും മുമ്പ് പഞ്ചായത്തിൽ ചോദിക്കുക.`)}</Banner>
            )}
            {ready.length > 0 ? rows(ready) : <Empty icon="document-outline" title={tr('No scheme matches yet', 'പൊരുത്തപ്പെടുന്ന പദ്ധതിയില്ല')} note={missing.length > 0 ? tr('Answer the questions to check more.', 'കൂടുതൽ നോക്കാൻ ചോദ്യങ്ങൾക്ക് ഉത്തരം നൽകുക.') : undefined} />}
          </Section>

          {!canEdit && missing.length > 0 && <Section title={tr('More details needed', 'കൂടുതൽ വിവരം വേണം')} note={tr('Your field officer will ask about these.', 'ഫീൽഡ് ഓഫീസർ ചോദിക്കും.')}>{rows(missing)}</Section>}
          {closed.length > 0 && <Section title={tr('Meets the rules, but not open now', 'ചട്ടം പാലിക്കുന്നു, ഇപ്പോൾ തുറന്നിട്ടില്ല')}>{rows(closed)}</Section>}
          {rest.length > 0 && (
            <View style={{ marginBottom: 24 }}>
              <Button kind="quiet" icon={showRest ? 'chevron-up' : 'chevron-down'} label={showRest ? tr('Hide other schemes', 'മറ്റുള്ളവ മറയ്ക്കുക') : tr(`See ${rest.length} schemes that don’t match, and why`, `പൊരുത്തപ്പെടാത്ത ${rest.length} പദ്ധതികളും കാരണവും`)} onPress={() => setShowRest(!showRest)} />
              {showRest && rows(rest)}
            </View>
          )}
        </View>
      )}
      {tab === 'details' && (
        <View>
          <Facts member={member} household={household} onEdit={canEdit ? () => setForm('edit') : undefined} onEditHome={canEdit ? () => setForm('home') : undefined} />
          <Text v="small">{tr(`Consent given ${formatDate(household.consentDate)}.`, `സമ്മതം നൽകിയത് ${formatDate(household.consentDate, 'ml')}.`)}</Text>
        </View>
      )}
      {tab === 'documents' && <Documents member={member} editable={canEdit} />}

      {form === 'add' && <MemberForm householdId={household.id} onClose={() => setForm(null)} onSaved={setMemberId} />}
      {form === 'edit' && <MemberForm householdId={household.id} member={member} onClose={() => setForm(null)} />}
      {form === 'home' && <HouseholdForm household={household} onClose={() => setForm(null)} />}
      {signIn && <NewAccountSheet household={household} onClose={() => setSignIn(false)} />}
      {cardOpen && (
        <CardSheet
          household={household}
          member={member}
          schemes={ready.filter((r) => !appFor(r) && !r.scheme.noApplication).slice(0, 5)}
          due={due.map((event) => ({ event, name: people.find((m) => m.id === event.memberId)?.name ?? '' })).slice(0, 5)}
          onClose={() => setCardOpen(false)}
        />
      )}
    </Screen>
  );
}

/** Turns "missing information" into a few questions the ASHA worker can answer on the spot. */
function MissingQuestions({ results, member, household }: { results: EligibilityResult[]; member: Member; household: Household }) {
  const { run, data } = useStore();
  const { lang, tr } = useLanguage();
  const [answers, setAnswers] = useState<Record<string, string | boolean | undefined>>({});
  const fields = Array.from(new Set(results.flatMap((r) => r.missingFields)))
    .map((key) => ({ key, def: findField(...(key.split('.') as [string, string])) }))
    .filter((x): x is { key: string; def: FieldDef } => !!x.def && !x.def.derived);
  if (fields.length === 0) return null;

  const bad = (def: FieldDef, v: unknown) => def.kind === 'number' && typeof v === 'string' && v !== '' && !/^\d+(\.\d+)?$/.test(v);
  const filled = fields.filter(({ key, def }) => answers[key] !== undefined && answers[key] !== '' && !bad(def, answers[key]));

  const save = () => {
    const forMember: Record<string, unknown> = {};
    const forHousehold: Record<string, unknown> = {};
    for (const { key, def } of filled) {
      const raw = answers[key];
      (def.scope === 'member' ? forMember : forHousehold)[def.field] = def.kind === 'number' ? Number(raw) : typeof raw === 'string' ? raw.trim() : raw;
    }
    run((d, t) => {
      const m = d.members.find((x) => x.id === member.id) ?? member;
      const h = d.households.find((x) => x.id === household.id) ?? household;
      let next = d;
      if (Object.keys(forMember).length) next = saveMember(next, t, { ...m, ...forMember });
      if (Object.keys(forHousehold).length) next = saveHousehold(next, t, { ...h, ...forHousehold });
      return next;
    }, tr('Answers saved and schemes re-checked', 'ഉത്തരങ്ങൾ സേവ് ചെയ്തു, പദ്ധതികൾ വീണ്ടും പരിശോധിച്ചു'));
    setAnswers({});
  };

  return (
    <Section
      title={tr(`Ask ${member.name.split(' ')[0]}`, 'ചോദിക്കേണ്ടത്')}
      note={tr(`Needed to check ${results.map((r) => r.scheme.name).join(', ')}`, `ഇവ പരിശോധിക്കാൻ: ${results.map((r) => r.scheme.nameMl).join(', ')}`)}
    >
      <Card style={{ borderColor: COLORS.brand }}>
        {fields.map(({ key, def }) => (
          <Field key={key} label={lang === 'ml' ? def.askMl : def.askEn} error={bad(def, answers[key]) ? tr('Use numbers only.', 'അക്കങ്ങൾ മാത്രം.') : undefined}>
            {def.kind === 'boolean' ? (
              <YesNo label={def[lang]} value={answers[key] as boolean | undefined} onChange={(v) => setAnswers({ ...answers, [key]: v })} />
            ) : def.kind === 'choice' ? (
              <Chips options={def.options!.map((o) => ({ value: o.value, label: o[lang] }))} value={answers[key] as string | undefined} onChange={(v) => setAnswers({ ...answers, [key]: v })} />
            ) : (
              <Input label={def[lang]} keyboard={def.kind === 'number' ? 'numeric' : undefined} value={(answers[key] as string) ?? ''} onChange={(v) => setAnswers({ ...answers, [key]: v })} />
            )}
          </Field>
        ))}
        <Button label={tr('Save answers', 'ഉത്തരങ്ങൾ സേവ് ചെയ്യുക')} onPress={save} disabled={filled.length === 0} />
      </Card>
    </Section>
  );
}

function Facts({ member: m, household: h, onEdit, onEditHome }: { member: Member; household: Household; onEdit?: () => void; onEditHome?: () => void }) {
  const { today } = useStore();
  const { lang, tr } = useLanguage();
  const age = ageInYears(m.dob, today);
  const label = (scope: string, field: string, value: unknown) => optionLabel(findField(scope, field), value, lang);
  const yesNo = (v: boolean | undefined) => (v === undefined ? tr('Not asked', 'ചോദിച്ചിട്ടില്ല') : v ? tr('Yes', 'അതെ') : tr('No', 'അല്ല'));

  const facts: [string, string][] = [
    [tr('Age', 'പ്രായം'), age < 2 ? tr(`${ageInMonths(m.dob, today)} months`, `${ageInMonths(m.dob, today)} മാസം`) : String(age)],
    [tr('Relation', 'ബന്ധം'), m.relationToHead],
  ];
  if (age >= 18) {
    facts.push([tr('Marital status', 'വൈവാഹിക നില'), label('member', 'maritalStatus', m.maritalStatus)], [tr('Work', 'തൊഴിൽ'), label('member', 'occupation', m.occupation)]);
    facts.push([tr('Gets a pension', 'പെൻഷൻ ലഭിക്കുന്നു'), yesNo(m.onOtherPension)]);
  }
  if (m.disabilityPct > 0) facts.push([tr('Disability', 'ഭിന്നശേഷി'), `${m.disabilityPct}%`]);
  if (m.isBedridden) facts.push([tr('Bedridden, cared for by', 'കിടപ്പുരോഗി, പരിചാരക'), m.carerName ?? tr('Not named', 'പേരില്ല')]);
  if (m.isPregnant) facts.push([tr('Baby due', 'പ്രസവ തീയതി'), formatDate(m.edd, lang)]);
  if (m.aadhaarLast4) facts.push([tr('Aadhaar ends in', 'ആധാർ അവസാനം'), m.aadhaarLast4]);
  const home: [string, string][] = [
    [tr('Ration card', 'റേഷൻ കാർഡ്'), FIELD_OPTIONS.rationCardType.find((o) => o.value === h.rationCardType)?.[lang] ?? ''],
    [tr('Income', 'വരുമാനം'), label('household', 'incomeBand', h.incomeBand)],
    [tr('₹1 lakh a year or less', 'വർഷം ₹1 ലക്ഷമോ കുറവോ'), yesNo(h.incomeUpTo1Lakh)],
    [tr('House', 'വീട്'), label('household', 'houseType', h.houseType)],
    [tr('Land', 'ഭൂമി'), h.landCents === undefined ? tr('Not asked', 'ചോദിച്ചിട്ടില്ല') : tr(`${h.landCents} cents`, `${h.landCents} സെന്റ്`)],
    [tr('LPG connection', 'LPG കണക്ഷൻ'), yesNo(h.hasLpg)],
  ];
  const list = (rows: [string, string][]) =>
    rows.map(([k, v]) => (
      <Row key={k} style={{ paddingVertical: 4, alignItems: 'flex-start' }}>
        <Text style={{ flex: 1, fontSize: 14 }} color={COLORS.muted}>{k}</Text>
        <Text style={{ flex: 1.2, fontSize: 14 }} color={COLORS.ink}>{v}</Text>
      </Row>
    ));
  return (
    <Section title={m.name} action={onEdit && <Button small kind="quiet" icon="create-outline" label={tr('Edit', 'തിരുത്തുക')} onPress={onEdit} />}>
      <Card>
        {list(facts)}
        <View style={{ height: 1, backgroundColor: COLORS.line, marginVertical: 10 }} />
        <Row>
          <Text v="strong" style={{ flex: 1, fontSize: 14 }}>{tr('Household', 'കുടുംബം')}</Text>
          {onEditHome && <Button small kind="quiet" icon="create-outline" label={tr('Edit', 'തിരുത്തുക')} onPress={onEditHome} />}
        </Row>
        {list(home)}
      </Card>
    </Section>
  );
}

function Documents({ member, editable }: { member: Member; editable: boolean }) {
  const { run, today } = useStore();
  const { lang, tr } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <Section title={tr('Documents seen', 'കണ്ട രേഖകൾ')} action={editable && <Button small kind="quiet" icon="create-outline" label={tr('Update', 'പുതുക്കുക')} onPress={() => setOpen(true)} />}>
      <Card>
        {member.documents.length === 0 && <Text v="small">{tr('None recorded yet.', 'ഒന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.')}</Text>}
        {member.documents.map((d) => {
          const expired = !!d.validUntil && d.validUntil < today;
          return (
            <Row key={d.type} style={{ paddingVertical: 5 }}>
              <Icon name="document-text-outline" size={18} />
              <Text style={{ flex: 1, fontSize: 14 }}>{docLabel(d.type, lang)}</Text>
              {d.validUntil && <Badge tone={expired ? 'danger' : 'neutral'} label={expired ? tr(`Expired ${formatDate(d.validUntil)}`, 'കാലാവധി കഴിഞ്ഞു') : tr(`Until ${formatDate(d.validUntil)}`, `${formatDate(d.validUntil, 'ml')} വരെ`)} />}
            </Row>
          );
        })}
      </Card>
      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Documents seen', 'കണ്ട രേഖകൾ')} footer={<Button grow label={tr('Done', 'പൂർത്തിയായി')} onPress={() => setOpen(false)} />}>
        <Text v="small" style={{ marginBottom: 12 }}>{tr('Tick a document once you have seen it. To record an expiry date, scan it from Applications.', 'രേഖ നേരിൽ കണ്ടാൽ തിരഞ്ഞെടുക്കുക.')}</Text>
        <Chips
          options={HOLDABLE_DOCS.map((d) => ({ value: d, label: docLabel(d, lang) }))}
          value={member.documents.map((d) => d.type)}
          onChange={(type) => run((d, t) => setDocument(d, t, member.id, type, member.documents.some((x) => x.type === type) ? 'missing' : 'held'))}
        />
      </Sheet>
    </Section>
  );
}

function CardSheet({ onClose, ...card }: { household: Household; member: Member; schemes: EligibilityResult[]; due: Parameters<typeof cardText>[0]['due']; onClose: () => void }) {
  const { today, notify, allowed } = useStore();
  const { tr } = useLanguage();
  const lang = card.household.preferredLanguage;
  const full = { ...card, today };
  const failed = () => notify(tr('That did not work. Try again.', 'അത് നടന്നില്ല. വീണ്ടും ശ്രമിക്കുക.'));
  const canText = allowed('household.edit') && card.household.smsConsent && !!card.household.phone;
  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr('Card for the family', 'കുടുംബത്തിനുള്ള കാർഡ്')}
      footer={
        <>
          {canText && (
            <Button
              grow
              kind="secondary"
              icon="chatbox-outline"
              label={tr('Open in SMS', 'SMS തുറക്കുക')}
              onPress={async () => {
                if (!(await openSms(full, lang))) notify(tr('No SMS app on this device', 'ഈ ഉപകരണത്തിൽ SMS ആപ്പ് ഇല്ല'));
              }}
            />
          )}
          {Platform.OS !== 'web' && <Button grow kind={canPrint ? 'secondary' : 'primary'} icon="share-outline" label={tr('Share', 'പങ്കിടുക')} onPress={() => shareCard(full, lang).catch(failed)} />}
          {canPrint && <Button grow icon="print-outline" label={tr('Print card', 'പ്രിന്റ് ചെയ്യുക')} onPress={() => printCard(full, lang).catch(failed)} />}
        </>
      }
    >
      {!card.household.smsConsent && <Banner tone="warning">{tr('This family has not agreed to SMS. Give them the printed card.', 'ഈ കുടുംബം SMS-ന് സമ്മതിച്ചിട്ടില്ല. അച്ചടിച്ച കാർഡ് നൽകുക.')}</Banner>}
      <Text v="small" style={{ marginBottom: 8 }}>{tr(`Written in the family’s language: ${lang === 'ml' ? 'Malayalam' : 'English'}`, `കുടുംബത്തിന്റെ ഭാഷയിൽ: ${lang === 'ml' ? 'മലയാളം' : 'ഇംഗ്ലീഷ്'}`)}</Text>
      <View style={{ backgroundColor: COLORS.sunken, borderRadius: 10, padding: 16 }}>
        <Text selectable>{cardText(full, lang)}</Text>
      </View>
      <Row gap={16} style={{ marginTop: 16 }}>
        <QrCode text={cardCode(card.household.id)} />
        <Text v="small" style={{ flex: 1 }}>{tr(`Printed on the card so a field officer can open this household quickly. It holds only the code ${card.household.id}, no personal details.`, `ഫീൽഡ് ഓഫീസർക്ക് ഈ കുടുംബം വേഗം തുറക്കാൻ കാർഡിൽ അച്ചടിക്കുന്നു. ${card.household.id} എന്ന കോഡ് മാത്രം; വ്യക്തിവിവരങ്ങളില്ല.`)}</Text>
      </Row>
    </Sheet>
  );
}
