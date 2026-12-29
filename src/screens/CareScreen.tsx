import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Banner, Button, Card, Chips, Empty, Field, Fold, Hero, HeroRow, Icon, Input, PageHeader, Row, Screen, Section, Sheet, Tabs, Text, useShowMore } from '../components/ui';
import { readDate } from '../components/MemberFields';
import { allCareEvents, ancEvents, IMMUNIZATION_SCHEDULE, isOpen, pregnancyWeek, vaccineEvents } from '../engine/careSchedule';
import { groupBy } from '../engine/worklist';
import { completeCare, recordBirth, recordReading, undoCare } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS, Tone } from '../theme';
import { CareEvent, CareStatus, ChronicFollowUp, Member } from '../types/models';
import { ageInMonths, ageInYears, formatDate } from '../utils/dates';
import { CARE_TEXT, pick, useLanguage } from '../utils/i18n';

const STATUS_TONE: Record<CareStatus, Tone> = { Scheduled: 'neutral', Due: 'info', Overdue: 'warning', Escalated: 'danger', Given: 'success', Closed: 'neutral' };
type Tab = 'due' | 'children' | 'mothers' | 'chronic' | 'messages';

/** Which doses are given now or in the near future, or late. */
const byUrgency = (a: CareEvent, b: CareEvent) => b.level - a.level || b.daysOverdue - a.daysOverdue || (a.dueDate < b.dueDate ? -1 : 1);

export function CareScreen({ memberId, onOpenHousehold }: { memberId?: string; onOpenHousehold?: (householdId: string, memberId?: string) => void }) {
  const { data, today, session } = useStore();
  const { lang, tr } = useLanguage();
  const [tab, setTab] = useState<Tab>('due');
  const open = useMemo(() => allCareEvents(data, today).filter(isOpen).sort(byUrgency), [data, today]);
  const children = data.members.filter((m) => ageInYears(m.dob, today) <= 16);
  const mothers = data.members.filter((m) => m.isPregnant);
  // The inspector's list starts with what has reached them.
  const forInspector = session.role === 'HI';
  const [onlyEscalated, setOnlyEscalated] = useState(forInspector);
  const [only, setOnly] = useState(memberId);
  const person = data.members.find((m) => m.id === only);
  const list = person ? open.filter((e) => e.memberId === person.id) : onlyEscalated ? open.filter((e) => e.level === 3) : open;

  const late = open.filter((e) => e.level === 3);
  const { shown, more } = useShowMore(list);

  return (
    <Screen narrow>
      <PageHeader
        title={forInspector ? tr('Late care', 'വൈകിയ പരിചരണം') : tr('Health care', 'ആരോഗ്യ പരിചരണം')}
      />
      {forInspector && (
        <Hero label={tr('A week or more late', 'ഒരാഴ്ചയിലേറെ വൈകിയവ')} title={late.length === 0 ? tr('All clear', 'ഒന്നുമില്ല') : tr(`${late.length} to follow up`, `${late.length} എണ്ണം ശ്രദ്ധിക്കണം`)}>
          {late.length > 0 && <View style={{ marginTop: 12 }}>{Array.from(groupBy(late, (e) => data.households.find((h) => h.id === e.householdId)?.ward ?? '')).sort(([a], [b]) => a.localeCompare(b)).map(([ward, list]) => <HeroRow key={ward} icon="location-outline" text={ward} end={String(list.length)} />)}</View>}
        </Hero>
      )}
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'due', label: tr('Due', 'സമയമായവ'), count: open.length },
          { value: 'children', label: tr('Children', 'കുട്ടികൾ') },
          { value: 'mothers', label: tr('Pregnancy', 'ഗർഭകാലം') },
          { value: 'chronic', label: tr('Long-term', 'ദീർഘകാലം') },
          { value: 'messages', label: tr('Reminders', 'ഓർമ്മപ്പെടുത്തൽ') },
        ]}
      />

      {tab === 'due' && (
        <>
          {person && (
            <Row style={{ marginBottom: 14 }}>
              <Text v="strong" style={{ flex: 1 }}>{tr(`Only ${person.name}`, `${person.name} മാത്രം`)}</Text>
              <Button small kind="secondary" label={tr('Show everyone', 'എല്ലാവരെയും കാണിക്കുക')} onPress={() => setOnly(undefined)} />
            </Row>
          )}
          {forInspector && (
            <View style={{ marginBottom: 14 }}>
              <Chips
                options={[{ value: 'mine', label: tr('A week or more late', 'ഒരാഴ്ചയിലേറെ വൈകിയവ') }, { value: 'all', label: tr('Everything due', 'എല്ലാം') }]}
                value={onlyEscalated ? 'mine' : 'all'}
                onChange={(v) => setOnlyEscalated(v === 'mine')}
              />
            </View>
          )}
          {list.length === 0 ? (
            <Empty icon="checkmark-done-outline" title={tr('Nothing is due', 'ഇപ്പോൾ ഒന്നുമില്ല')} />
          ) : (
            <Card flush>{shown.map((e, i) => <EventRow key={e.id} event={e} first={i === 0} onOpen={onOpenHousehold} />)}</Card>
          )}
          {more}
        </>
      )}
      {tab === 'children' && (children.length === 0 ? <Empty icon="happy-outline" title={tr('No children registered', 'കുട്ടികളെ ചേർത്തിട്ടില്ല')} /> : children.map((c) => <ChildCard key={c.id} child={c} />))}
      {tab === 'mothers' && (mothers.length === 0 ? <Empty icon="heart-outline" title={tr('No pregnancies registered', 'ഗർഭിണികളെ ചേർത്തിട്ടില്ല')} /> : mothers.map((m) => <MotherCard key={m.id} mother={m} />))}
      {tab === 'chronic' && (
        <>
          <Banner>{tr('Readings are kept for the doctor. The app does not interpret them or give medical advice.', 'അളവുകൾ ഡോക്ടർക്ക് വേണ്ടി സൂക്ഷിക്കുന്നു. ആപ്പ് വൈദ്യോപദേശം നൽകുന്നില്ല.')}</Banner>
          {data.chronicFollowUps.length === 0 && <Empty icon="pulse-outline" title={tr('No one on this list', 'പട്ടികയിൽ ആരുമില്ല')} />}
          {data.chronicFollowUps.map((c) => <ChronicCard key={c.id} item={c} />)}
        </>
      )}
      {tab === 'messages' && <Messages />}
    </Screen>
  );
}

function useMemberInfo(memberId: string) {
  const { data } = useStore();
  const member = data.members.find((m) => m.id === memberId);
  return { member, household: data.households.find((h) => h.id === member?.householdId) };
}

function EventRow({ event, first, onOpen }: { event: CareEvent; first: boolean; onOpen?: (householdId: string, memberId?: string) => void }) {
  const { run, allowed } = useStore();
  const { lang, tr } = useLanguage();
  const { member, household } = useMemberInfo(event.memberId);
  const [reading, setReading] = useState(false);
  const [giving, setGiving] = useState(false);
  const late = event.daysOverdue;
  const title = lang === 'ml' ? event.titleMl : event.title;
  const done = {
    vaccine: tr('Mark as given', 'നൽകി'),
    anc: tr('Mark as done', 'പൂർത്തിയായി'),
    visit: tr('Record visit', 'സന്ദർശനം രേഖപ്പെടുത്തുക'),
    refill: tr('Refill collected', 'മരുന്ന് വാങ്ങി'),
    renewal: tr('Mark as renewed', 'പുതുക്കി'),
  }[event.kind];
  const lateText = late > 0 ? tr(`${late} ${late === 1 ? 'day' : 'days'} late`, `${late} ദിവസം വൈകി`) : formatDate(event.dueDate, lang).replace(/ \d{4}$/, '');
  return (
    <Fold first={first} title={title} note={`${member?.name}${household ? `, ${household.ward}` : ''}`} badge={<Badge tone={STATUS_TONE[event.status]} label={lateText} />}>
      <View style={styles.event}>
        <Text v="small">{late > 0 ? tr(`Was due ${formatDate(event.dueDate)}`, `${formatDate(event.dueDate, 'ml')} ആയിരുന്നു`) : tr(`Due ${formatDate(event.dueDate)}`, formatDate(event.dueDate, 'ml'))}</Text>
        <Row wrap>
          {allowed('care.update') && (
            <Button small label={done} onPress={() => (event.kind === 'visit' ? setReading(true) : event.kind === 'vaccine' ? setGiving(true) : run((d, t) => completeCare(d, t, event), tr(`${event.title} recorded for ${member?.name}`, `${member?.name} – ${event.titleMl} രേഖപ്പെടുത്തി`)))} />
          )}
          {onOpen && <Button small kind="quiet" label={tr(`Open ${member?.name}`, `${member?.name} – തുറക്കുക`)} onPress={() => onOpen(event.householdId, event.memberId)} />}
        </Row>
      </View>
      {reading && member && <ReadingSheet member={member} onClose={() => setReading(false)} />}
      {giving && member && <GivenSheet event={event} member={member} onClose={() => setGiving(false)} />}
    </Fold>
  );
}

/** Asks which day a vaccine was given, because later doses are worked out from it. */
function GivenSheet({ event, member, onClose }: { event: CareEvent; member: Member; onClose: () => void }) {
  const { run, today } = useStore();
  const { lang, tr } = useLanguage();
  const [date, setDate] = useState(today.split('-').reverse().join('/'));
  const iso = readDate(date);
  const ok = !!iso && iso <= today && iso >= member.dob;
  const title = lang === 'ml' ? event.titleMl : event.title;
  return (
    <Sheet
      visible
      onClose={onClose}
      title={`${title}, ${member.name}`}
      footer={<Button grow disabled={!ok} label={tr('Save', 'സേവ് ചെയ്യുക')} onPress={() => { run((d, t) => completeCare(d, t, event, iso), tr(`${event.title} recorded for ${member.name}`, `${member.name} – ${event.titleMl} രേഖപ്പെടുത്തി`)); onClose(); }} />}
    >
      <Field label={tr('Date given', 'നൽകിയ തീയതി')} hint={tr('Change this if it was given on an earlier day.', 'മുമ്പൊരു ദിവസമാണ് നൽകിയതെങ്കിൽ മാറ്റുക.')} error={!ok ? tr('Enter a date from birth up to today, as DD/MM/YYYY.', 'ജനനം മുതൽ ഇന്നുവരെയുള്ള തീയതി നൽകുക (DD/MM/YYYY).') : undefined}>
        <Input label={tr('Date given', 'നൽകിയ തീയതി')} placeholder="DD/MM/YYYY" value={date} onChange={setDate} invalid={!ok} />
      </Field>
    </Sheet>
  );
}

function ChildCard({ child }: { child: Member }) {
  const { today, allowed, run } = useStore();
  const { lang, tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const [giving, setGiving] = useState<CareEvent | null>(null);
  const events = vaccineEvents(child, today);
  const months = ageInMonths(child.dob, today);
  const given = events.filter((e) => e.status === 'Given').length;
  const late = events.filter((e) => e.level >= 2).length;
  const next = events.filter((e) => isOpen(e) || (e.status === 'Scheduled' && !e.waitingFor)).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
  const groups = Array.from(new Set(IMMUNIZATION_SCHEDULE.map((d) => d.group)));

  return (
    <Card flush>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Text v="heading">{child.name}</Text>
          <Text v="small" style={{ fontSize: 14 }}>
            {months < 24 ? tr(`${months} months old`, `${months} മാസം`) : tr(`${Math.floor(months / 12)} years old`, `${Math.floor(months / 12)} വയസ്സ്`)}, {tr(`${given} doses given`, `${given} ഡോസ് നൽകി`)}
            {next ? tr(`. Next: ${next.title}, ${formatDate(next.dueDate)}`, `. അടുത്തത്: ${next.title}, ${formatDate(next.dueDate, 'ml')}`) : ''}
          </Text>
        </View>
        {late > 0 && <Badge tone="warning" label={tr(`${late} late`, `${late} വൈകി`)} />}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} />
      </Pressable>
      {open &&
        groups.map((group) => {
          const ids = new Set(IMMUNIZATION_SCHEDULE.filter((d) => d.group === group).map((d) => d.id));
          return (
            <View key={group} style={[styles.line, { paddingHorizontal: 16, paddingVertical: 10 }]}>
              <Text v="strong" style={{ fontSize: 14 }}>{group}</Text>
              {events
                .filter((e) => ids.has(e.id.split(':')[2]))
                .map((e) => (
                  <Row key={e.id} style={{ minHeight: 40 }}>
                    <Text style={{ flex: 1, fontSize: 14 }}>{e.title}</Text>
                    <Text v="small">{e.status === 'Given' ? formatDate(e.doneOn, lang) : e.waitingFor ? tr(`after ${e.waitingFor}`, `${e.waitingFor}-ന് ശേഷം`) : e.status === 'Closed' ? '' : formatDate(e.dueDate, lang)}</Text>
                    <Badge tone={STATUS_TONE[e.status]} label={pick(lang, CARE_TEXT[e.status])} />
                    {allowed('care.update') && isOpen(e) && <Button small kind="quiet" label={tr('Given', 'നൽകി')} onPress={() => setGiving(e)} />}
                    {allowed('care.update') && e.status === 'Given' && e.doneOn === today && <Button small kind="quiet" label={tr('Undo', 'മാറ്റുക')} onPress={() => run((d, t) => undoCare(d, t, e), tr('Entry removed', 'നീക്കി'))} />}
                  </Row>
                ))}
            </View>
          );
        })}
      {giving && <GivenSheet event={giving} member={child} onClose={() => setGiving(null)} />}
    </Card>
  );
}

function MotherCard({ mother }: { mother: Member }) {
  const { today, allowed, run } = useStore();
  const { lang, tr } = useLanguage();
  const { household } = useMemberInfo(mother.id);
  const [birth, setBirth] = useState(false);
  const visits = ancEvents(mother, today);
  const week = mother.edd ? pregnancyWeek(mother.edd, today) : 0;
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text v="heading">{mother.name}</Text>
          <Text v="small" style={{ fontSize: 14 }}>{tr(`Week ${week}, due ${formatDate(mother.edd)}, ${household?.ward}`, `${week}-ാം ആഴ്ച, പ്രസവ തീയതി ${formatDate(mother.edd, 'ml')}, ${household?.ward}`)}</Text>
        </View>
        {allowed('household.edit') && week >= 24 && <Button small kind="secondary" label={tr('Record birth', 'ജനനം രേഖപ്പെടുത്തുക')} onPress={() => setBirth(true)} />}
      </Row>
      <View style={{ marginTop: 10 }}>
        {visits.map((e) => (
          <Row key={e.id} style={[{ minHeight: 46 }, styles.line]}>
            <Text style={{ flex: 1 }}>{lang === 'ml' ? e.titleMl : e.title}</Text>
            <Text v="small">{formatDate(e.doneOn ?? e.dueDate, lang)}</Text>
            <Badge tone={STATUS_TONE[e.status]} label={e.status === 'Closed' ? tr('Missed', 'നടന്നില്ല') : pick(lang, CARE_TEXT[e.status])} />
            {allowed('care.update') && isOpen(e) && <Button small kind="quiet" label={tr('Done', 'പൂർത്തിയായി')} onPress={() => run((d, t) => completeCare(d, t, e), tr('Check-up recorded', 'പരിശോധന രേഖപ്പെടുത്തി'))} />}
          </Row>
        ))}
      </View>
      {birth && <BirthSheet mother={mother} onClose={() => setBirth(false)} />}
    </Card>
  );
}

function BirthSheet({ mother, onClose }: { mother: Member; onClose: () => void }) {
  const { run, today } = useStore();
  const { tr } = useLanguage();
  const [name, setName] = useState(tr(`Baby of ${mother.name}`, `${mother.name}-ന്റെ കുഞ്ഞ്`));
  const [dob, setDob] = useState(today.split('-').reverse().join('/'));
  const [gender, setGender] = useState<'female' | 'male'>();
  const iso = readDate(dob);
  const ok = !!name.trim() && !!iso && iso <= today && !!gender;
  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr('Record birth', 'ജനനം രേഖപ്പെടുത്തുക')}
      footer={<Button grow disabled={!ok} label={tr('Save birth', 'സേവ് ചെയ്യുക')} onPress={() => { run((d, t) => recordBirth(d, t, mother.id, { name: name.trim(), dob: iso!, gender: gender! }), tr('Birth recorded. Vaccine dates are ready.', 'ജനനം രേഖപ്പെടുത്തി. വാക്സിൻ തീയതികൾ തയ്യാർ.')); onClose(); }} />}
    >
      <Text style={{ marginBottom: 16 }}>{tr('The baby joins the household and the vaccine schedule starts.', 'കുഞ്ഞിനെ കുടുംബത്തിൽ ചേർക്കും, വാക്സിൻ സമയക്രമം തുടങ്ങും.')}</Text>
      <Field label={tr('Baby’s name', 'കുഞ്ഞിന്റെ പേര്')}><Input label={tr('Name', 'പേര്')} value={name} onChange={setName} /></Field>
      <Field label={tr('Date of birth', 'ജനനത്തീയതി')} error={dob && (!iso || iso > today) ? tr('Enter a date up to today.', 'ഇന്നോ അതിനു മുമ്പോ ഉള്ള തീയതി.') : undefined}><Input label={tr('Date of birth', 'ജനനത്തീയതി')} value={dob} onChange={setDob} /></Field>
      <Field label={tr('Sex', 'ലിംഗം')}><Chips options={[{ value: 'female', label: tr('Girl', 'പെൺകുട്ടി') }, { value: 'male', label: tr('Boy', 'ആൺകുട്ടി') }]} value={gender} onChange={setGender} /></Field>
    </Sheet>
  );
}

function ChronicCard({ item }: { item: ChronicFollowUp }) {
  const { allowed } = useStore();
  const { lang, tr } = useLanguage();
  const { member, household } = useMemberInfo(item.memberId);
  const [adding, setAdding] = useState(false);
  if (!member) return null;
  const conditions = member.chronicConditions.map((c) => (c === 'BP' ? tr('blood pressure', 'രക്തസമ്മർദ്ദം') : tr('diabetes', 'പ്രമേഹം'))).join(tr(' and ', ', '));
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text v="heading">{member.name}</Text>
          <Text v="small" style={{ fontSize: 14 }}>{household?.ward}, {conditions}</Text>
        </View>
        {member.isBedridden && <Badge tone="warning" label={tr('Bedridden, home visits', 'കിടപ്പുരോഗി')} />}
      </Row>
      <Row wrap gap={24} style={{ marginVertical: 12 }}>
        <View><Text v="small">{tr('Next visit', 'അടുത്ത സന്ദർശനം')}</Text><Text v="strong">{formatDate(item.nextVisit, lang)}</Text></View>
        <View><Text v="small">{tr('Medicine refill', 'മരുന്ന് വാങ്ങേണ്ടത്')}</Text><Text v="strong">{formatDate(item.refillDue, lang)}</Text></View>
      </Row>
      {item.readings.length === 0 && <Text v="small">{tr('No readings yet.', 'അളവുകളില്ല.')}</Text>}
      {[...item.readings].reverse().slice(0, 3).map((r) => (
        <Row key={r.on + r.systolic + r.sugar} style={[styles.line, { minHeight: 38 }]}>
          <Text v="small" style={{ width: 100 }}>{formatDate(r.on, lang)}</Text>
          <Text style={{ flex: 1, fontSize: 14 }}>
            {[r.systolic && r.diastolic ? tr(`BP ${r.systolic}/${r.diastolic}`, `BP ${r.systolic}/${r.diastolic}`) : null, r.sugar ? tr(`Sugar ${r.sugar} mg/dL`, `ഷുഗർ ${r.sugar} mg/dL`) : null, r.note].filter(Boolean).join(', ')}
          </Text>
        </Row>
      ))}
      {allowed('care.update') && <Button small kind="secondary" icon="add" label={tr('Record visit', 'സന്ദർശനം രേഖപ്പെടുത്തുക')} onPress={() => setAdding(true)} />}
      {adding && <ReadingSheet member={member} onClose={() => setAdding(false)} />}
    </Card>
  );
}

function ReadingSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { run } = useStore();
  const { tr } = useLanguage();
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [sugar, setSugar] = useState('');
  const [note, setNote] = useState('');
  // Wide limits: these only catch typing slips, they do not judge the reading.
  const inRange = (v: string, lo: number, hi: number) => v === '' || (/^\d+$/.test(v) && Number(v) >= lo && Number(v) <= hi);
  const bpOk = inRange(sys, 50, 300) && inRange(dia, 30, 200) && (sys === '') === (dia === '');
  const sugarOk = inRange(sugar, 20, 900);
  const any = !!(sys || sugar || note.trim());
  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr(`Visit to ${member.name}`, `${member.name} – സന്ദർശനം`)}
      footer={<Button grow disabled={!any || !bpOk || !sugarOk} label={tr('Save visit', 'സേവ് ചെയ്യുക')} onPress={() => {
        run((d, t) => recordReading(d, t, member.id, { systolic: sys ? Number(sys) : undefined, diastolic: dia ? Number(dia) : undefined, sugar: sugar ? Number(sugar) : undefined, note: note.trim() || undefined }), tr('Visit saved. Next one is in 30 days.', 'സന്ദർശനം സേവ് ചെയ്തു. അടുത്തത് 30 ദിവസത്തിന് ശേഷം.'));
        onClose();
      }} />}
    >
      <Field label={tr('Blood pressure', 'രക്തസമ്മർദ്ദം')} error={!bpOk ? tr('Enter both numbers, for example 130 and 80.', 'രണ്ട് അക്കങ്ങളും നൽകുക, ഉദാ: 130, 80.') : undefined}>
        <Row>
          <View style={{ flex: 1 }}><Input label={tr('Upper number', 'മുകളിലത്തേത്')} placeholder={tr('Upper', 'മുകളിൽ')} keyboard="numeric" maxLength={3} value={sys} onChange={setSys} /></View>
          <Text>/</Text>
          <View style={{ flex: 1 }}><Input label={tr('Lower number', 'താഴത്തേത്')} placeholder={tr('Lower', 'താഴെ')} keyboard="numeric" maxLength={3} value={dia} onChange={setDia} /></View>
        </Row>
      </Field>
      <Field label={tr('Blood sugar (mg/dL)', 'ഷുഗർ (mg/dL)')} error={!sugarOk ? tr('Check this number.', 'ഈ അക്കം പരിശോധിക്കുക.') : undefined}><Input label={tr('Blood sugar', 'ഷുഗർ')} keyboard="numeric" maxLength={3} value={sugar} onChange={setSugar} /></Field>
      <Field label={tr('Note', 'കുറിപ്പ്')}><Input label={tr('Note', 'കുറിപ്പ്')} multiline value={note} onChange={setNote} /></Field>
    </Sheet>
  );
}

function Messages() {
  const { data } = useStore();
  const { lang, tr } = useLanguage();
  const [count, setCount] = useState(20);
  if (data.reminders.length === 0) return <Empty icon="mail-outline" title={tr('No reminders yet', 'ഓർമ്മപ്പെടുത്തലുകളില്ല')} />;
  return (
    <Section title={tr('Reminders', 'ഓർമ്മപ്പെടുത്തലുകൾ')} note={tr('Reminder a week before, field officer after 3 days, Health Inspector after 7. Demonstration: nothing is sent to any phone.', 'ഒരാഴ്ച മുമ്പ് ഓർമ്മപ്പെടുത്തൽ, 3 ദിവസം വൈകിയാൽ ഫീൽഡ് ഓഫീസർ, 7 ദിവസം വൈകിയാൽ ഹെൽത്ത് ഇൻസ്പെക്ടർ. ഡെമോ: സന്ദേശങ്ങൾ യഥാർത്ഥത്തിൽ അയയ്ക്കുന്നില്ല.')}>
      <Card flush>
        {data.reminders.slice(0, count).map((r, i) => (
          <View key={r.id} style={[{ padding: 14 }, i > 0 && styles.line]}>
            <Row wrap>
              <Text v="small" style={{ flexGrow: 1 }}>{formatDate(r.sentOn, lang)}, {r.channel}, {r.recipient}</Text>
              <Badge tone={r.status === 'Closed' ? 'success' : r.level === 3 ? 'danger' : r.level === 2 ? 'warning' : 'info'} label={r.status === 'Closed' ? tr('Done', 'പൂർത്തിയായി') : r.level === 1 ? tr('Family', 'കുടുംബം') : r.level === 2 ? tr('Field officer', 'ഫീൽഡ് ഓഫീസർ') : tr('Health Inspector', 'ഹെൽത്ത് ഇൻസ്പെക്ടർ')} />
            </Row>
            <Text style={{ fontSize: 14, lineHeight: 20, marginTop: 2 }}>{r.message}</Text>
          </View>
        ))}
      </Card>
      {count < data.reminders.length && <Button kind="quiet" label={tr('Show more', 'കൂടുതൽ കാണിക്കുക')} onPress={() => setCount(count + 20)} />}
    </Section>
  );
}

const styles = StyleSheet.create({
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  event: { gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
});
