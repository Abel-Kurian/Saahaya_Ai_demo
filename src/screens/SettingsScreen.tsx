import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Chips, Fold, Icon, IconName, PageHeader, Row, Screen, Section, Sheet, Text } from '../components/ui';
import { AccountList } from '../components/AccountSheets';
import { ServerLog, SyncPanel } from '../components/SyncPanel';
import { NewPassword } from './SignInScreen';
import { getHybridModelMetadata, ModelMetrics } from '../engine/mlRanker';
import { simulateSync } from '../store/actions';
import { usesSqlite } from '../storage/offlineStore';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { formatDate } from '../utils/dates';
import { pick, ROLE_TEXT, useLanguage } from '../utils/i18n';

interface Props {
  links: { key: string; icon: IconName; en: string; ml: string }[];
  onGo: (key: string) => void;
}

export function SettingsScreen({ links, onGo }: Props) {
  const { data, session, today, signOut, setLanguage, toggleOnline, run, advanceDay, loadSamples, removeFamilies, allowed, notify } = useStore();
  const { lang, tr } = useLanguage();
  const [confirm, setConfirm] = useState<'samples' | 'remove' | null>(null);
  const [changing, setChanging] = useState(false);
  const server = !!data.server;
  const writes = session.role === 'ASHA' && !server;

  return (
    <Screen narrow>
      <PageHeader title={tr('Settings', 'ക്രമീകരണങ്ങൾ')} subtitle={`${session.name}, ${session.jobTitle ?? pick(lang, ROLE_TEXT[session.role])}`} action={<Button kind="secondary" icon="log-out-outline" label={tr('Sign out', 'സൈൻ ഔട്ട്')} onPress={signOut} />} />

      {links.length > 0 && (
        <Card flush>
          {links.map((l, i) => (
            <Pressable key={l.key} onPress={() => onGo(l.key)} accessibilityRole="button" style={[styles.link, i > 0 && styles.line]}>
              <Icon name={l.icon} color={COLORS.brand} />
              <Text v="strong" style={{ flex: 1 }}>{tr(l.en, l.ml)}</Text>
              <Icon name="chevron-forward" />
            </Pressable>
          ))}
        </Card>
      )}

      {server && <SyncPanel />}

      <Section title={tr('Your password', 'നിങ്ങളുടെ പാസ്‌വേഡ്')}>
        <Button kind="secondary" icon="key-outline" label={tr('Change password', 'പാസ്‌വേഡ് മാറ്റുക')} onPress={() => setChanging(true)} />
      </Section>
      {allowed('accounts.manage') && <AccountList onlyHouseholdIds={session.role === 'ADMIN' ? undefined : data.households.map((h) => h.id)} />}

      <Section title={tr('Language', 'ഭാഷ')}>
        <Chips options={[{ value: 'en', label: 'English' }, { value: 'ml', label: 'മലയാളം' }]} value={data.language} onChange={setLanguage} />
      </Section>

      <Card flush>
      {writes && (
        <Fold first title={tr('Working offline (demo)', 'ഓഫ്‌ലൈൻ (ഡെമോ)')} note={data.isOnline ? tr('Online', 'ഓൺലൈൻ') : tr('Offline', 'ഓഫ്‌ലൈൻ')}>
          <View style={styles.inside}>
            <Text v="small" style={{ marginBottom: 10 }}>{tr('Records are saved on this device. Sending them to a server is only simulated for now.', 'വിവരങ്ങൾ ഈ ഉപകരണത്തിൽ സേവ് ചെയ്യുന്നു. സെർവറിലേക്ക് അയയ്ക്കുന്നത് ഇപ്പോൾ ഡെമോ മാത്രമാണ്.')}</Text>
            <Row wrap style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <Text v="strong">{data.isOnline ? tr('Online', 'ഓൺലൈൻ') : tr('Offline', 'ഓഫ്‌ലൈൻ')}</Text>
                <Text v="small">{data.outbox.length === 0 ? tr('Saved on this device only. There is no server yet.', 'ഈ ഉപകരണത്തിൽ മാത്രം സേവ് ചെയ്തു. സെർവർ ഇതുവരെയില്ല.') : tr(`${data.outbox.length} changes waiting`, `${data.outbox.length} മാറ്റങ്ങൾ ബാക്കി`)}</Text>
              </View>
              <Row>
                <Button small kind="secondary" label={data.isOnline ? tr('Go offline', 'ഓഫ്‌ലൈൻ ആകുക') : tr('Go online', 'ഓൺലൈൻ ആകുക')} onPress={toggleOnline} />
                {data.outbox.length > 0 && <Button small disabled={!data.isOnline} label={tr('Simulate sync', 'സിങ്ക് (ഡെമോ)')} onPress={() => { run((d) => simulateSync(d)); notify(tr('Demo sync finished', 'ഡെമോ സിങ്ക് പൂർത്തിയായി')); }} />}
              </Row>
            </Row>
            {data.outbox.slice(0, 5).map((o) => <Text key={o.id} v="small" style={{ marginTop: 6 }}>{o.summary}</Text>)}
          </View>
        </Fold>
      )}

      {allowed('audit.view') && <ModelCard />}

      {allowed('audit.view') && server && <ServerLog />}
      {allowed('audit.view') && !server && (
        <Fold title={tr('Audit log', 'മാറ്റങ്ങളുടെ രേഖ')} note={tr('Every change, newest first', 'എല്ലാ മാറ്റങ്ങളും, പുതിയത് ആദ്യം')}>
            {data.auditLog.length === 0 && <Text v="small" style={{ padding: 16 }}>{tr('No changes yet.', 'മാറ്റങ്ങളില്ല.')}</Text>}
            {data.auditLog.slice(0, 15).map((a, i) => (
              <View key={a.id} style={[{ paddingHorizontal: 16, paddingVertical: 12 }, i > 0 && styles.line]}>
                <Text v="strong" style={{ fontSize: 14 }}>{a.action}</Text>
                <Text style={{ fontSize: 14 }}>{a.details}</Text>
                <Text v="small">{a.actorName ?? pick(lang, ROLE_TEXT[a.actorRole])}, {new Date(a.timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
            ))}
        </Fold>
      )}

      {!server && <Fold first={!writes && !allowed('audit.view')} title={tr('Demonstration', 'ഡെമോ')} note={`${tr('Demo date', 'ഡെമോ തീയതി')}: ${formatDate(today, lang)}`}>
        <View style={styles.inside}>
          <Row wrap style={{ justifyContent: 'space-between' }}>
            <View style={{ flexShrink: 1 }}>
              <Text v="small">{tr('Move forward to see reminders and escalation happen.', 'ഓർമ്മപ്പെടുത്തലുകൾ കാണാൻ മുന്നോട്ട് നീക്കുക.')}</Text>
            </View>
            <Row wrap>
              <Button small kind="secondary" label={tr('Next day', 'അടുത്ത ദിവസം')} onPress={() => advanceDay(1)} />
              <Button small kind="secondary" label={tr('Next week', 'അടുത്ത ആഴ്ച')} onPress={() => advanceDay(7)} />
              {data.clockOffset > 0 && <Button small kind="quiet" label={tr('Back to today', 'ഇന്നത്തേക്ക്')} onPress={() => advanceDay(-data.clockOffset)} />}
            </Row>
          </Row>
        </View>
      </Fold>}

      {session.role === 'ADMIN' && !server && (
        <Fold title={tr('Records on this device', 'ഈ ഉപകരണത്തിലെ വിവരങ്ങൾ')} note={`${tr(`${data.households.length} families and ${data.members.length} people`, `${data.households.length} കുടുംബങ്ങൾ, ${data.members.length} പേർ`)}. ${usesSqlite() ? tr('Kept in an SQLite database on this phone.', 'ഈ ഫോണിലെ SQLite ഡാറ്റാബേസിൽ.') : tr('Kept in this device’s app storage.', 'ഈ ഉപകരണത്തിന്റെ സ്റ്റോറേജിൽ.')}`}>
          <Row wrap style={styles.inside}>
            <Button kind="secondary" icon="refresh" label={tr('Load sample families', 'സാമ്പിൾ കുടുംബങ്ങൾ ചേർക്കുക')} onPress={() => setConfirm('samples')} />
            {data.households.length > 0 && <Button kind="secondary" icon="trash-outline" label={tr('Remove all families', 'എല്ലാ കുടുംബങ്ങളും നീക്കുക')} onPress={() => setConfirm('remove')} />}
          </Row>
        </Fold>
      )}
      </Card>

      <Sheet visible={changing} onClose={() => setChanging(false)} title={tr('Change password', 'പാസ്‌വേഡ് മാറ്റുക')}>
        <NewPassword tr={tr} accountId={session.accountId ?? ''} onDone={() => { setChanging(false); notify(tr('Password changed', 'പാസ്‌വേഡ് മാറ്റി')); }} />
      </Sheet>
      <Sheet
        visible={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'remove' ? tr('Remove all families?', 'എല്ലാ കുടുംബങ്ങളും നീക്കണോ?') : tr('Load the sample families?', 'സാമ്പിൾ കുടുംബങ്ങൾ ചേർക്കണോ?')}
        footer={
          <>
            <Button grow kind="secondary" label={tr('Cancel', 'വേണ്ട')} onPress={() => setConfirm(null)} />
            <Button
              grow
              kind="danger"
              label={confirm === 'remove' ? tr('Remove families', 'നീക്കുക') : tr('Replace with samples', 'മാറ്റുക')}
              onPress={() => {
                if (confirm === 'remove') removeFamilies();
                else loadSamples();
                notify(confirm === 'remove' ? tr('All families removed', 'എല്ലാ കുടുംബങ്ങളും നീക്കി') : tr('Sample families loaded', 'സാമ്പിൾ കുടുംബങ്ങൾ ചേർത്തു'));
                setConfirm(null);
              }}
            />
          </>
        }
      >
        <Text>
          {confirm === 'remove'
            ? tr('Every family, application, health record and grievance on this device will be deleted. This can’t be undone. Schemes, rules and accounts stay.', 'ഈ ഉപകരണത്തിലെ എല്ലാ കുടുംബങ്ങളും അപേക്ഷകളും ആരോഗ്യ രേഖകളും പരാതികളും മായ്ക്കും. തിരികെ കിട്ടില്ല. പദ്ധതികളും ചട്ടങ്ങളും അക്കൗണ്ടുകളും നിലനിൽക്കും.')
            : tr('Every family and rule change on this device will be replaced by 8 invented families. This can’t be undone. Accounts stay.', 'ഈ ഉപകരണത്തിലെ എല്ലാ കുടുംബങ്ങൾക്കും ചട്ട മാറ്റങ്ങൾക്കും പകരം 8 സാങ്കൽപ്പിക കുടുംബങ്ങൾ വരും. തിരികെ കിട്ടില്ല. അക്കൗണ്ടുകൾ നിലനിൽക്കും.')}
        </Text>
      </Sheet>
    </Screen>
  );
}

/** What the ranking model can and cannot claim. */
function ModelCard() {
  const { tr } = useLanguage();
  const m = getHybridModelMetadata();
  const w = m.ensembleWeights;
  const rows: [string, ModelMetrics, boolean?][] = [
    [tr('Rules order (no model)', 'ചട്ടക്രമം (മോഡൽ ഇല്ലാതെ)'), m.metrics.rulesOrder],
    ['Random forest', m.metrics.randomForest],
    ['Gradient boosting', m.metrics.gradientBoosting],
    ['Neural network', m.metrics.neuralNetwork],
    [tr('Ensemble (in use)', 'Ensemble (ഉപയോഗത്തിൽ)'), m.metrics.ensemble, true],
    [tr('Best possible on this data', 'ഈ ഡാറ്റയിൽ സാധ്യമായ മികച്ചത്'), m.metrics.ceiling],
  ];
  const cell = { flex: 1, textAlign: 'right' as const, fontSize: 14, fontVariant: ['tabular-nums' as const] };
  return (
    <Fold first title={tr('Scheme ranking model', 'പദ്ധതി ക്രമീകരണ മോഡൽ')}
      note={tr('Orders schemes that already passed the rules.', 'ചട്ടം പാലിച്ച പദ്ധതികളെ ക്രമീകരിക്കുന്നു.')}
    >
      <View style={styles.inside}>
        <Text v="strong">{m.modelName}</Text>
        <Text style={{ marginBottom: 12 }}>
          {tr('Trained and tested on invented families, so these figures show that the method works, not how it will do in a real ward. Retrain on consented pilot data before relying on it.', 'സാങ്കൽപ്പിക കുടുംബങ്ങളിലാണ് പരിശീലനവും പരിശോധനയും. രീതി പ്രവർത്തിക്കുന്നു എന്ന് മാത്രമേ ഈ കണക്കുകൾ കാണിക്കൂ; യഥാർത്ഥ വാർഡിലെ ഫലമല്ല.')}
        </Text>
        <Row>
          <Text v="small" style={{ flex: 2.2 }}>{tr(`Tested on ${m.data.testPeople.toLocaleString('en-IN')} unseen people`, `പരിശോധിച്ചത് ${m.data.testPeople.toLocaleString('en-IN')} പേരിൽ`)}</Text>
          <Text v="small" style={{ flex: 1, textAlign: 'right' }}>{tr('First pick right', 'ആദ്യത്തേത് ശരി')}</Text>
          <Text v="small" style={{ flex: 1, textAlign: 'right' }}>{tr('Top 3 quality', 'ആദ്യ 3 നിലവാരം')}</Text>
        </Row>
        {rows.map(([label, x, strong]) => (
          <Row key={label} style={[styles.line, { paddingVertical: 8 }]}>
            <Text style={{ flex: 2.2, fontSize: 14, fontWeight: strong ? '700' : '400' }} color={COLORS.ink}>{label}</Text>
            <Text style={[cell, { fontWeight: strong ? '700' : '400' }]}>{(x.top1 * 100).toFixed(1)}%</Text>
            <Text style={[cell, { fontWeight: strong ? '700' : '400' }]}>{x.ndcg3.toFixed(3)}</Text>
          </Row>
        ))}
        <Text v="small" style={{ marginTop: 10 }}>
          Gain in top 3 quality over the rules order: {m.ensembleVsRules.ndcg3Gain.toFixed(3)} (95% interval {m.ensembleVsRules.low.toFixed(3)} to {m.ensembleVsRules.high.toFixed(3)}). Weights chosen on a separate tuning group: boosting {w.gb}, neural network {w.nn}, forest {w.rf}. Caste is not an input to the model.
        </Text>
      </View>
    </Fold>
  );
}

const styles = StyleSheet.create({
  inside: { paddingHorizontal: 16, paddingBottom: 16 },
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
});
