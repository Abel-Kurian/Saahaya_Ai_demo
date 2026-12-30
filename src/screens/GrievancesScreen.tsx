import React, { useState } from 'react';
import { View } from 'react-native';
import { Badge, Banner, Button, Card, Chips, Empty, Field, Input, PageHeader, Row, Screen, SearchChips, Sheet, Tabs, Text } from '../components/ui';
import { addGrievance, updateGrievance } from '../store/actions';
import { useStore } from '../store/AppStore';
import { Grievance, GrievanceCategory } from '../types/models';
import { daysBetween, formatDate } from '../utils/dates';
import { GRIEVANCE_STATUS_TEXT, GRIEVANCE_TEXT, pick, useLanguage } from '../utils/i18n';

export function GrievancesScreen() {
  const { data, today, session, allowed } = useStore();
  const { lang, tr } = useLanguage();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Grievance | null>(null);
  const open = data.grievances.filter((g) => g.status !== 'Resolved').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const closed = data.grievances.filter((g) => g.status === 'Resolved');
  const list = tab === 'open' ? open : closed;
  // The panchayat sees the ward and the problem, not the family's name.
  const showNames = allowed('household.view');

  return (
    <Screen narrow>
      <PageHeader
        title={tr('Grievances', 'പരാതികൾ')}
        subtitle={tr('Oldest first, tracked until closed', 'പഴയത് ആദ്യം, തീർപ്പാകും വരെ')}
        action={allowed('grievance.create') && data.households.length > 0 ? <Button icon="add" label={tr('Raise a grievance', 'പരാതി നൽകുക')} onPress={() => setAdding(true)} /> : undefined}
      />
      <Tabs value={tab} onChange={setTab} options={[{ value: 'open', label: tr('Open', 'തുറന്നത്'), count: open.length }, { value: 'closed', label: tr('Closed', 'തീർപ്പായത്'), count: closed.length }]} />
      {list.length === 0 && <Empty icon="checkmark-done-outline" title={tab === 'open' ? tr('No open grievances', 'തുറന്ന പരാതികളില്ല') : tr('Nothing closed yet', 'ഒന്നും തീർപ്പായിട്ടില്ല')} />}
      {list.map((g) => {
        const days = daysBetween(g.createdAt, today);
        const scheme = data.schemes.find((s) => s.id === data.applications.find((a) => a.id === g.applicationId)?.schemeId);
        return (
          <Card key={g.id}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text v="heading">{pick(lang, GRIEVANCE_TEXT[g.category])}</Text>
                <Text v="small" style={{ fontSize: 14 }}>
                  {[showNames ? data.households.find((h) => h.id === g.householdId)?.headName : null, g.ward, scheme && (lang === 'ml' ? scheme.nameMl : scheme.name)].filter(Boolean).join(', ')}
                </Text>
              </View>
              <Badge tone={g.status === 'Resolved' ? 'success' : g.status === 'Assigned' ? 'info' : 'warning'} label={pick(lang, GRIEVANCE_STATUS_TEXT[g.status])} />
            </Row>
            <Text style={{ marginVertical: 8 }}>{g.text}</Text>
            <Text v="small">
              {g.status === 'Resolved'
                ? tr(`Closed ${formatDate(g.closedOn)} after ${daysBetween(g.createdAt, g.closedOn ?? today)} days`, `${formatDate(g.closedOn, 'ml')}-ന് തീർപ്പായി`)
                : tr(`Raised ${formatDate(g.createdAt)}, ${days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} ago`}`, `${formatDate(g.createdAt, 'ml')}, ${days} ദിവസം മുമ്പ്`)}
              {g.assignedTo ? tr(`. With: ${g.assignedTo}`, `. ചുമതല: ${g.assignedTo}`) : ''}
            </Text>
            {g.resolution && <Text style={{ marginTop: 6 }}>{tr('Outcome', 'ഫലം')}: {g.resolution}</Text>}
            {allowed('grievance.resolve') && g.status !== 'Resolved' && (
              <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
                <Button small kind="secondary" label={g.status === 'Open' ? tr('Assign', 'ഏൽപ്പിക്കുക') : tr('Close with outcome', 'തീർപ്പാക്കുക')} onPress={() => setEditing(g)} />
              </View>
            )}
          </Card>
        );
      })}
      {adding && <NewGrievance householdId={session.householdId} onClose={() => setAdding(false)} />}
      {editing && <Resolve grievance={editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function NewGrievance({ householdId: own, onClose }: { householdId?: string; onClose: () => void }) {
  const { data, run } = useStore();
  const { lang, tr } = useLanguage();
  const [householdId, setHouseholdId] = useState(own);
  const [category, setCategory] = useState<GrievanceCategory>();
  const [applicationId, setApplicationId] = useState<string>();
  const [text, setText] = useState('');
  const apps = data.applications.filter((a) => a.householdId === householdId);
  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr('Raise a grievance', 'പരാതി നൽകുക')}
      footer={<Button grow disabled={!householdId || !category || !text.trim()} label={tr('Send to panchayat', 'പഞ്ചായത്തിന് അയയ്ക്കുക')} onPress={() => { run((d, t) => addGrievance(d, t, { householdId: householdId!, category: category!, text, applicationId }), tr('Grievance recorded', 'പരാതി രേഖപ്പെടുത്തി')); onClose(); }} />}
    >
      {!own && (
        <Field label={tr('Household', 'കുടുംബം')}>
          <SearchChips label={tr('Find a family', 'കുടുംബം തിരയുക')} options={data.households.map((h) => ({ value: h.id, label: h.headName }))} value={householdId} onChange={(id) => { setHouseholdId(id); setApplicationId(undefined); }} />
        </Field>
      )}
      <Field label={tr('What went wrong?', 'എന്താണ് പ്രശ്നം?')}>
        <Chips options={(Object.keys(GRIEVANCE_TEXT) as GrievanceCategory[]).map((c) => ({ value: c, label: pick(lang, GRIEVANCE_TEXT[c]) }))} value={category} onChange={setCategory} />
      </Field>
      {apps.length > 0 && (
        <Field label={tr('Which application? (optional)', 'ഏത് അപേക്ഷ? (നിർബന്ധമില്ല)')}>
          <Chips options={apps.map((a) => { const s = data.schemes.find((x) => x.id === a.schemeId); return { value: a.id, label: (lang === 'ml' ? s?.nameMl : s?.name) ?? a.schemeId }; })} value={applicationId} onChange={(id) => setApplicationId(id === applicationId ? undefined : id)} />
        </Field>
      )}
      <Field label={tr('Describe it', 'വിവരിക്കുക')}><Input label={tr('Description', 'വിവരണം')} multiline value={text} onChange={setText} /></Field>
    </Sheet>
  );
}

function Resolve({ grievance: g, onClose }: { grievance: Grievance; onClose: () => void }) {
  const { data, run, ask } = useStore();
  const { tr } = useLanguage();
  const assigning = g.status === 'Open';
  const staff = [tr('Panchayat clerk', 'പഞ്ചായത്ത് ക്ലർക്ക്'), tr('Village extension officer', 'വില്ലേജ് എക്സ്റ്റൻഷൻ ഓഫീസർ'), tr('Field officer', 'ഫീൽഡ് ഓഫീസർ')];
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const answer = assigning ? { assignedTo: value } : { resolution: value.trim() };
    const done = assigning ? tr('Assigned', 'ഏൽപ്പിച്ചു') : tr('Grievance closed', 'തീർപ്പാക്കി');
    // If the server says no, the sheet stays open with what was typed.
    if (ask && !(await ask('PATCH', `/grievances/${g.id}`, { ...answer, version: data.server!.base[`grievances/${g.id}`]?.version }, done))) return setBusy(false);
    if (!ask) run((d, t) => updateGrievance(d, t, g.id, answer), done);
    onClose();
  };
  return (
    <Sheet
      visible
      onClose={onClose}
      title={assigning ? tr('Assign grievance', 'പരാതി ഏൽപ്പിക്കുക') : tr('Close grievance', 'പരാതി തീർപ്പാക്കുക')}
      footer={<Button grow disabled={busy || !value.trim()} label={assigning ? tr('Assign', 'ഏൽപ്പിക്കുക') : tr('Close grievance', 'തീർപ്പാക്കുക')} onPress={save} />}
    >
      <Banner tone="neutral">{g.text}</Banner>
      {assigning ? (
        <Field label={tr('Who will handle it?', 'ആര് കൈകാര്യം ചെയ്യും?')}><Chips options={staff.map((s) => ({ value: s, label: s }))} value={value} onChange={setValue} /></Field>
      ) : (
        <Field label={tr('What was done?', 'എന്താണ് ചെയ്തത്?')} hint={tr('The family will see this.', 'കുടുംബത്തിന് ഇത് കാണാം.')}><Input label={tr('Outcome', 'ഫലം')} multiline value={value} onChange={setValue} /></Field>
      )}
    </Sheet>
  );
}
