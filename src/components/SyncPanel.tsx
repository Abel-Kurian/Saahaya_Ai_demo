import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { findField, optionLabel } from '../engine/fields';
import { callServer } from '../platform/server';
import { useStore } from '../store/AppStore';
import { AppData } from '../store/appData';
import { changes, settle } from '../sync/sync';
import { COLORS } from '../theme';
import { Language } from '../types/models';
import { useLanguage } from '../utils/i18n';
import { Banner, Button, Card, Fold, Row, Section, Text } from './ui';

type Tr = (en: string, ml: string) => string;

/** Names a record the way a person would. */
function describe(data: AppData, key: string, tr: Tr): string {
  const [kind, id, list] = key.split('/');
  const person = (memberId?: string) => data.members.find((m) => m.id === memberId)?.name ?? '';
  const home = (householdId?: string) => data.households.find((h) => h.id === householdId)?.headName ?? '';
  if (list) return `${person(id)}: ${{ documents: tr('document', 'രേഖ'), doses: tr('vaccine', 'വാക്സിൻ'), visits: tr('pregnancy visit', 'ഗർഭകാല സന്ദർശനം'), readings: tr('reading', 'റീഡിംഗ്') }[list]}`;
  if (kind === 'households') return `${home(id)}: ${tr('household details', 'കുടുംബ വിവരങ്ങൾ')}`;
  if (kind === 'members') return `${person(id)}: ${tr('personal details', 'വ്യക്തിവിവരങ്ങൾ')}`;
  if (kind === 'follow-ups') return `${person(data.chronicFollowUps.find((f) => f.id === id)?.memberId)}: ${tr('next visit', 'അടുത്ത സന്ദർശനം')}`;
  if (kind === 'applications') return `${person(data.applications.find((a) => a.id === id)?.memberId)}: ${tr('application', 'അപേക്ഷ')}`;
  return `${home(data.grievances.find((g) => g.id === id)?.householdId)}: ${tr('grievance', 'പരാതി')}`;
}

const OTHER_FIELDS: Record<string, [string, string]> = {
  headName: ['Head of household', 'കുടുംബനാഥൻ / നാഥ'], phone: ['Mobile number', 'മൊബൈൽ നമ്പർ'], phoneOwner: ['Whose phone', 'ആരുടെ ഫോൺ'], preferredLanguage: ['Language', 'ഭാഷ'], smsConsent: ['Agreed to SMS', 'SMS-ന് സമ്മതം'],
  name: ['Name', 'പേര്'], dob: ['Date of birth', 'ജനനത്തീയതി'], edd: ['Expected delivery date', 'പ്രസവ തീയതി'], relationToHead: ['Relation to the head', 'ബന്ധം'], disabilityType: ['Type of disability', 'ഭിന്നശേഷി തരം'],
  chronicConditions: ['Long-term conditions', 'ദീർഘകാല രോഗങ്ങൾ'], courseLevel: ['Course', 'കോഴ്സ്'], schemesReceived: ['Schemes received', 'ലഭിച്ച പദ്ധതികൾ'], nextVisit: ['Next visit', 'അടുത്ത സന്ദർശനം'], refillDue: ['Medicine refill', 'മരുന്ന് വാങ്ങേണ്ടത്'],
  status: ['Stage', 'ഘട്ടം'], history: ['Stages and dates', 'ഘട്ടങ്ങളും തീയതികളും'], renewOn: ['Renewal date', 'പുതുക്കേണ്ട തീയതി'], givenOn: ['Date given', 'നൽകിയ തീയതി'], doneOn: ['Date done', 'നടന്ന തീയതി'], validUntil: ['Valid until', 'കാലാവധി'],
  addedOn: ['Date recorded', 'രേഖപ്പെടുത്തിയ തീയതി'], source: ['How it was checked', 'പരിശോധിച്ച രീതി'],
};

function fact(field: string, value: unknown, lang: Language, tr: Tr): { label: string; value: string } {
  const def = findField('member', field) ?? findField('household', field);
  const label = def ? def[lang] : OTHER_FIELDS[field] ? tr(...OTHER_FIELDS[field]) : field;
  const show = (v: unknown): string =>
    v === undefined ? tr('Not recorded', 'രേഖപ്പെടുത്തിയിട്ടില്ല')
      : typeof v === 'boolean' ? (v ? tr('Yes', 'അതെ') : tr('No', 'അല്ല'))
      : Array.isArray(v) ? v.map((x: unknown) => (typeof x === 'object' && x !== null ? Object.values(x).join(' ') : String(x))).join(', ')
      : optionLabel(def, v, lang);
  return { label, value: show(value) };
}

/** One line under the header, only when something needs the person's attention. */
export function SyncBar({ onOpen }: { onOpen: () => void }) {
  const { data, waiting } = useStore();
  const { tr } = useLanguage();
  if (!data.server) return null;
  const ask = Object.keys(data.server.clashes).length + Object.keys(data.server.problems).length;
  if (data.isOnline && ask === 0) return null;
  const message = ask > 0
    ? tr(`${ask} ${ask === 1 ? 'change needs' : 'changes need'} your answer`, `${ask} മാറ്റങ്ങൾക്ക് നിങ്ങളുടെ മറുപടി വേണം`)
    : tr(`No connection. ${waiting ? `${waiting} ${waiting === 1 ? 'change is' : 'changes are'} saved on this device.` : 'You can keep working.'}`, `കണക്ഷൻ ഇല്ല. ${waiting ? `${waiting} മാറ്റങ്ങൾ ഈ ഉപകരണത്തിൽ സേവ് ചെയ്തു.` : 'ജോലി തുടരാം.'}`);
  return (
    <Row style={{ paddingHorizontal: 16, paddingVertical: 6, backgroundColor: COLORS.sunken }}>
      <Text v="small" style={{ flex: 1 }} color={COLORS.ink}>{message}</Text>
      <Button small kind="quiet" label={tr('Open', 'തുറക്കുക')} onPress={onOpen} />
    </Row>
  );
}

/** What is waiting, what clashed and what was refused. */
export function SyncPanel() {
  const { data, waiting, today, run, syncNow } = useStore();
  const { lang, tr } = useLanguage();
  const [busy, setBusy] = useState(false);
  const server = data.server!;
  const list = changes(data);
  const at = server.syncedAt && new Date(server.syncedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Section title={tr('Server', 'സെർവർ')} note={at ? tr(`Last updated ${at}`, `അവസാനം പുതുക്കിയത് ${at}`) : tr('Not updated yet', 'ഇതുവരെ പുതുക്കിയിട്ടില്ല')}>
      {Object.entries(server.clashes).map(([key, c]) => {
        const [kind, id] = key.split('/');
        const mine = kind === 'households' ? data.households.find((h) => h.id === id) : key.split('/')[2] ? undefined : kind === 'members' ? data.members.find((m) => m.id === id)
          : kind === 'applications' ? data.applications.find((a) => a.id === id) : data.chronicFollowUps.find((f) => f.id === id);
        return (
          <Card key={key}>
            <Text v="heading">{describe(data, key, tr)}</Text>
            <Text style={{ marginVertical: 6 }}>{tr('You and someone else both changed this. Which is right?', 'നിങ്ങളും മറ്റൊരാളും ഇത് മാറ്റി. ഏതാണ് ശരി?')}</Text>
            {c.fields.map((f) => {
              const theirs = fact(f, c.theirs.body[f], lang, tr);
              return (
                <View key={f} style={{ marginBottom: 8 }}>
                  <Text v="strong">{theirs.label}</Text>
                  {mine && <Text>{tr('Yours', 'നിങ്ങളുടേത്')}: {fact(f, (mine as unknown as Record<string, unknown>)[f], lang, tr).value}</Text>}
                  <Text>{tr('Theirs', 'അവരുടേത്')}: {theirs.value}</Text>
                </View>
              );
            })}
            <Row wrap>
              <Button small label={tr('Keep mine', 'എന്റേത് മതി')} onPress={() => run((d) => settle(d, key, 'mine', today))} />
              <Button small kind="secondary" label={tr('Use theirs', 'അവരുടേത് മതി')} onPress={() => run((d) => settle(d, key, 'theirs', today))} />
            </Row>
          </Card>
        );
      })}
      {Object.keys(server.problems).map((key) => (
        <Banner key={key} tone="danger">
          {`${describe(data, key, tr)}. ${server.problems[key] === 'not_found' || server.problems[key] === 'not_allowed'
            ? tr('The server no longer lets you change this. Ask the panchayat admin.', 'ഇത് മാറ്റാൻ സെർവർ ഇപ്പോൾ അനുവദിക്കുന്നില്ല. പഞ്ചായത്ത് അഡ്മിനോട് ചോദിക്കുക.')
            : tr('The server did not accept this. Open the record, check it and save it again.', 'സെർവർ ഇത് സ്വീകരിച്ചില്ല. വിവരം പരിശോധിച്ച് വീണ്ടും സേവ് ചെയ്യുക.')}`}
        </Banner>
      ))}
      <Card>
        <Row wrap style={{ justifyContent: 'space-between' }}>
          <Text style={{ flexShrink: 1 }}>{waiting === 0 ? tr('Everything is sent.', 'എല്ലാം അയച്ചു.') : tr(`${waiting} ${waiting === 1 ? 'change' : 'changes'} saved here and not sent yet.`, `${waiting} മാറ്റങ്ങൾ ഇവിടെ സേവ് ചെയ്തു; അയച്ചിട്ടില്ല.`)}</Text>
          <Button small kind="secondary" disabled={busy} label={busy ? tr('Updating', 'പുതുക്കുന്നു') : tr('Update now', 'ഇപ്പോൾ പുതുക്കുക')} onPress={async () => { setBusy(true); await syncNow(); setBusy(false); }} />
        </Row>
        {list.slice(0, 5).map((c) => <Text key={c.key} v="small" style={{ marginTop: 6 }}>{describe(data, c.key, tr)}</Text>)}
      </Card>
    </Section>
  );
}

interface LogEntry { at: string; by: string | null; action: string; table: string; record: string; columns: string[] | null }

/** The server's own record of who changed what. */
export function ServerLog() {
  const { tr } = useLanguage();
  const [log, setLog] = useState<LogEntry[] | null>(null);
  useEffect(() => { callServer('GET', '/audit').then((r) => setLog(r.status === 200 ? (r.body as unknown as LogEntry[]) : null)); }, []);
  const verb: Record<string, string> = { INSERT: tr('Added', 'ചേർത്തു'), UPDATE: tr('Changed', 'മാറ്റി'), DELETE: tr('Removed', 'നീക്കി'), SIGN_IN: tr('Signed in', 'സൈൻ ഇൻ ചെയ്തു'), PASSWORD: tr('Password set', 'പാസ്‌വേഡ് മാറ്റി') };
  return (
    <Fold title={tr('Activity log', 'മാറ്റങ്ങളുടെ രേഖ')} note={tr('Who changed what, newest first', 'ആര് എന്ത് മാറ്റി, പുതിയത് ആദ്യം')}>
      {!log && <Text v="small" style={{ padding: 16 }}>{tr('This needs a connection.', 'ഇതിന് കണക്ഷൻ വേണം.')}</Text>}
      {log?.slice(0, 30).map((l, i) => (
        <View key={i} style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line }}>
          <Text v="strong" style={{ fontSize: 14 }}>{verb[l.action]}{l.action === 'SIGN_IN' ? '' : `: ${l.table.replace(/_/g, ' ')}, ${l.record}`}</Text>
          <Text v="small">{l.by ?? tr('A family or a past account', 'ഒരു കുടുംബം അല്ലെങ്കിൽ പഴയ അക്കൗണ്ട്')}, {new Date(l.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
        </View>
      ))}
    </Fold>
  );
}
