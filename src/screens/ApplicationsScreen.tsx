import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Badge, Banner, Button, Card, Check, Chips, Empty, Field, Fold, Icon, Input, PageHeader, Row, Screen, SearchChips, Sheet, Tabs, Text, useWide } from '../components/ui';
import { certificateSamples } from '../data/seedData';
import { certificateWarnings, parseCertificate } from '../engine/certificateParser';
import { docLabel } from '../engine/documents';
import { findField, optionLabel } from '../engine/fields';
import { applicationHealth } from '../engine/worklist';
import { photoSources, PhotoSource, readText, takePhoto } from '../platform/photo';
import { applyCertificate, moveApplication, STAGES } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { Application } from '../types/models';
import { formatDate } from '../utils/dates';
import { pick, STAGE_TEXT, useLanguage } from '../utils/i18n';

type Filter = 'active' | 'action' | 'paid';

export function ApplicationsScreen({ memberId, onOpenHousehold }: { memberId?: string; onOpenHousehold: (householdId: string, memberId?: string) => void }) {
  const { data, today, allowed } = useStore();
  const { tr } = useLanguage();
  const [filter, setFilter] = useState<Filter>('active');
  const [scanFor, setScanFor] = useState<string | null>(null);
  const editable = allowed('application.update');
  const [only, setOnly] = useState(memberId);
  const person = data.members.find((m) => m.id === only);
  const applications = person ? data.applications.filter((a) => a.memberId === person.id) : data.applications;

  const needsAction = (a: Application) => {
    const h = applicationHealth(a, data, today);
    return a.status !== 'paid' && (h.stuck || h.missingDocs.length > 0 || h.expiredDocs.length > 0);
  };
  const groups: Record<Filter, Application[]> = {
    active: applications.filter((a) => a.status !== 'paid'),
    action: applications.filter(needsAction),
    paid: applications.filter((a) => a.status === 'paid'),
  };

  return (
    <Screen narrow>
      <PageHeader
        title={tr('Applications', 'അപേക്ഷകൾ')}
        action={editable && data.members.length > 0 ? <Button small kind="secondary" icon="scan-outline" label={tr('Read a certificate', 'സർട്ടിഫിക്കറ്റ്')} onPress={() => setScanFor(only ?? '')} /> : undefined}
      />
      {person && (
        <Row style={{ marginBottom: 14 }}>
          <Text v="strong" style={{ flex: 1 }}>{tr(`Only ${person.name}`, `${person.name} മാത്രം`)}</Text>
          <Button small kind="secondary" label={tr('Show everyone', 'എല്ലാവരെയും കാണിക്കുക')} onPress={() => setOnly(undefined)} />
        </Row>
      )}
      <Tabs<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'active', label: tr('In progress', 'പുരോഗമിക്കുന്നു'), count: groups.active.length },
          { value: 'action', label: tr('Needs action', 'നടപടി വേണം'), count: groups.action.length },
          { value: 'paid', label: tr('Paid', 'തുക ലഭിച്ചു'), count: groups.paid.length },
        ]}
      />
      {groups[filter].length === 0 && <Empty icon="document-text-outline" title={tr('No applications here', 'ഇവിടെ അപേക്ഷകളില്ല')} note={editable ? tr('Start one from a household’s scheme list.', 'കുടുംബത്തിന്റെ പദ്ധതി പട്ടികയിൽ നിന്ന് തുടങ്ങുക.') : undefined} />}
      {groups[filter].length > 0 && <Card flush>{groups[filter].map((a, i) => (
        <ApplicationRow key={a.id} first={i === 0} startOpen={groups[filter].length === 1} app={a} editable={editable} onOpen={() => onOpenHousehold(a.householdId, a.memberId)} onScan={() => setScanFor(a.memberId)} />
      ))}</Card>}
      {scanFor !== null && <ScanSheet memberId={scanFor} onClose={() => setScanFor(null)} />}
    </Screen>
  );
}

function ApplicationRow({ app, first, startOpen, editable, onOpen, onScan }: { app: Application; first: boolean; startOpen: boolean; editable: boolean; onOpen: () => void; onScan: () => void }) {
  const { data, today, run } = useStore();
  const { lang, tr } = useLanguage();
  const scheme = data.schemes.find((s) => s.id === app.schemeId);
  const member = data.members.find((m) => m.id === app.memberId);
  const health = applicationHealth(app, data, today);
  const at = STAGES.indexOf(app.status);
  const next = STAGES[at + 1];
  const last = app.history[app.history.length - 1];
  const wide = useWide();
  const docs = [...health.missingDocs.map((d) => docLabel(d, lang)), ...health.expiredDocs.map((d) => `${docLabel(d, lang)} ${tr('(expired)', '(കാലാവധി കഴിഞ്ഞു)')}`)];
  const name = lang === 'ml' ? scheme?.nameMl : scheme?.name;

  return (
    <Fold
      first={first}
      startOpen={startOpen}
      title={name ?? app.schemeId}
      note={`${member?.name}. ${pick(lang, STAGE_TEXT[app.status])}`}
      badge={docs.length > 0 ? <Badge tone="warning" label={tr('Papers needed', 'രേഖ വേണം')} /> : health.stuck ? <Badge tone="warning" label={tr('No news', 'മാറ്റമില്ല')} /> : undefined}
    >
      <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
      {health.stuck && <Text v="small" color={COLORS.warning}>{tr(`${health.daysInStage} days without change`, `${health.daysInStage} ദിവസമായി മാറ്റമില്ല`)}</Text>}
      <View style={styles.steps} accessibilityLabel={pick(lang, STAGE_TEXT[app.status])}>
        {STAGES.map((stage, i) => {
          const done = i <= at;
          const on = app.history.find((h) => h.status === stage)?.on;
          return (
            <View key={stage} style={styles.step}>
              <View style={styles.track}>
                <View style={[styles.bar, i === 0 && { opacity: 0 }, done && { backgroundColor: COLORS.brand }]} />
                <View style={[styles.dot, done && { backgroundColor: COLORS.brand, borderColor: COLORS.brand }]}>{done && <Icon name="checkmark" size={12} color="#FFFFFF" />}</View>
                <View style={[styles.bar, i === STAGES.length - 1 && { opacity: 0 }, i < at && { backgroundColor: COLORS.brand }]} />
              </View>
              {wide && <Text style={{ fontSize: 12, lineHeight: 16, textAlign: 'center', fontWeight: i === at ? '700' : '400' }} color={done ? COLORS.ink : COLORS.muted}>{pick(lang, STAGE_TEXT[stage])}</Text>}
              {wide && on && <Text style={{ fontSize: 11, lineHeight: 15, textAlign: 'center' }} color={COLORS.muted}>{formatDate(on, lang).replace(/ \d{4}$/, '')}</Text>}
            </View>
          );
        })}
      </View>

      {!wide && (
        <Text style={{ marginBottom: 12, marginTop: -6 }}>
          <Text v="strong">{pick(lang, STAGE_TEXT[app.status])}</Text>
          {last ? tr(` since ${formatDate(last.on)}`, `, ${formatDate(last.on, 'ml')}`) : ''}
          {next ? tr(`. Next: ${STAGE_TEXT[next][0].toLowerCase()}`, `. അടുത്തത്: ${STAGE_TEXT[next][1]}`) : ''}
        </Text>
      )}
      {docs.length > 0 && <Banner tone="warning">{tr(`Still needed: ${docs.join(', ')}`, `ഇനിയും വേണ്ടത്: ${docs.join(', ')}`)}</Banner>}
      {app.renewOn && <Text v="small">{scheme?.isSocialPension ? tr('Next mustering', 'അടുത്ത മസ്റ്ററിംഗ്') : tr('Renew by', 'പുതുക്കേണ്ടത്')}: {formatDate(app.renewOn, lang)}</Text>}

      <Row wrap style={{ marginTop: 4 }}>
      {editable && (
        <>
          {next && (
            <Button
              small
              label={tr(`Mark as ${STAGE_TEXT[next][0].toLowerCase()}`, `${STAGE_TEXT[next][1]} എന്ന് രേഖപ്പെടുത്തുക`)}
              onPress={() => run((d, t) => moveApplication(d, t, app.id, 1), tr(`${name}: ${STAGE_TEXT[next][0].toLowerCase()}`, `${name}: ${STAGE_TEXT[next][1]}`))}
            />
          )}
          {docs.length > 0 && <Button small kind="secondary" icon="scan-outline" label={tr('Read a certificate', 'സർട്ടിഫിക്കറ്റ്')} onPress={onScan} />}
          {app.history.length > 1 && <Button small kind="quiet" label={tr('Undo last step', 'അവസാന ഘട്ടം മാറ്റുക')} onPress={() => run((d, t) => moveApplication(d, t, app.id, -1), tr('Moved back one step', 'ഒരു ഘട്ടം പിന്നോട്ട് മാറ്റി'))} />}
        </>
      )}
      <Button small kind="quiet" label={tr(`Open ${member?.name}`, `${member?.name} – തുറക്കുക`)} onPress={onOpen} />
      </Row>
      </View>
    </Fold>
  );
}

/** Reads a certificate's text into fields. Nothing is saved until the ASHA worker has checked it. */
function ScanSheet({ memberId: initial, onClose }: { memberId: string; onClose: () => void }) {
  const { data, today, run } = useStore();
  const { lang, tr } = useLanguage();
  const samples = certificateSamples(today);
  const [memberId, setMemberId] = useState(initial);
  const [sample, setSample] = useState<string>();
  const [text, setText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [reading, setReading] = useState(false);
  const member = data.members.find((m) => m.id === memberId);
  const parsed = parseCertificate(text);
  const warnings = text.trim() && member ? certificateWarnings(parsed, member, today) : [];
  const update = (value: string, id?: string) => {
    setText(value);
    setSample(id);
    setConfirmed(false);
  };

  const capture = async (source: PhotoSource) => {
    const uri = await takePhoto(source).catch(() => null);
    if (uri === 'denied') return setNote(tr('Camera access was refused. Allow it in the phone’s settings, or choose a saved photo.', 'ക്യാമറ അനുവദിച്ചില്ല. ഫോൺ ക്രമീകരണത്തിൽ അനുവദിക്കുക, അല്ലെങ്കിൽ സേവ് ചെയ്ത ഫോട്ടോ തിരഞ്ഞെടുക്കുക.'));
    if (!uri) return;
    setPhoto(uri);
    setReading(true);
    const found = await readText(uri);
    setReading(false);
    update(found ?? '');
    setNote(found === null ? tr('This device can’t read the photo by itself. Type what it says below.', 'ഈ ഉപകരണത്തിന് ഫോട്ടോ സ്വയം വായിക്കാനാവില്ല. താഴെ ടൈപ്പ് ചെയ്യുക.') : found.trim() ? '' : tr('No text was found. Try again in better light, with the paper flat.', 'എഴുത്ത് കണ്ടെത്തിയില്ല. നല്ല വെളിച്ചത്തിൽ വീണ്ടും ശ്രമിക്കുക.'));
  };

  const rows = (
    [
      [tr('Document', 'രേഖ'), parsed.docType && docLabel(parsed.docType, lang)],
      [tr('Name on it', 'രേഖയിലെ പേര്'), parsed.name],
      [tr('Ration card', 'റേഷൻ കാർഡ്'), parsed.rationCardType && optionLabel(findField('household', 'rationCardType'), parsed.rationCardType, lang)],
      [tr('Yearly income', 'വാർഷിക വരുമാനം'), parsed.annualIncome !== undefined && `₹${parsed.annualIncome.toLocaleString('en-IN')}`],
      [tr('Disability', 'ഭിന്നശേഷി'), parsed.disabilityPct !== undefined && `${parsed.disabilityPct}%`],
      [tr('Aadhaar ends in', 'ആധാർ അവസാനം'), !data.server && parsed.aadhaarLast4],
      [tr('Valid until', 'കാലാവധി'), parsed.validUntil && formatDate(parsed.validUntil, lang)],
    ] as [string, string | false | undefined][]
  ).filter((r) => r[1]);

  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr('Read a certificate', 'സർട്ടിഫിക്കറ്റ് വായിക്കുക')}
      footer={
        <Button
          grow
          label={tr('Save to record', 'രേഖയിൽ ചേർക്കുക')}
          disabled={!confirmed || !parsed.docType || !member}
          onPress={() => {
            run((d, t) => applyCertificate(d, t, memberId, parsed), tr(`${parsed.docType} saved for ${member?.name}`, `${member?.name} – ${docLabel(parsed.docType!, 'ml')} ചേർത്തു`));
            onClose();
          }}
        />
      }
    >
      {photoSources.length > 0 && (
        <Row wrap style={{ marginBottom: 16 }}>
          {photoSources.includes('camera') && <Button icon="camera-outline" label={tr('Take a photo', 'ഫോട്ടോ എടുക്കുക')} onPress={() => capture('camera')} />}
          <Button kind="secondary" icon="image-outline" label={tr('Choose a photo', 'ഫോട്ടോ തിരഞ്ഞെടുക്കുക')} onPress={() => capture('library')} />
        </Row>
      )}
      {photo && <Image source={{ uri: photo }} style={styles.photo} resizeMode="contain" accessibilityLabel={tr('Photo of the certificate', 'സർട്ടിഫിക്കറ്റിന്റെ ഫോട്ടോ')} />}
      {photo && <Text v="small" style={{ marginBottom: 12 }}>{tr('The photo stays on this device and is not saved in the record.', 'ഫോട്ടോ ഈ ഉപകരണത്തിൽ തന്നെ; രേഖയിൽ സൂക്ഷിക്കില്ല.')}</Text>}
      {reading && <Banner>{tr('Reading the photo', 'ഫോട്ടോ വായിക്കുന്നു')}</Banner>}
      {!!note && <Banner tone="warning">{note}</Banner>}
      <Field label={tr('Whose certificate?', 'ആരുടെ സർട്ടിഫിക്കറ്റ്?')}>
        <SearchChips label={tr('Find a person', 'ആളെ തിരയുക')} options={data.members.map((m) => ({ value: m.id, label: m.name }))} value={memberId} onChange={(id) => { setMemberId(id); setConfirmed(false); }} />
      </Field>
      <Field label={tr('Or try a sample', 'അല്ലെങ്കിൽ സാമ്പിൾ')}>
        <Chips options={samples.map((s) => ({ value: s.id, label: s[lang] }))} value={sample} onChange={(id) => update(samples.find((s) => s.id === id)!.text, id)} />
      </Field>
      <Field label={tr('Text on the certificate', 'സർട്ടിഫിക്കറ്റിലെ എഴുത്ത്')}>
        <Input label={tr('Certificate text', 'എഴുത്ത്')} multiline value={text} onChange={(v) => update(v)} />
      </Field>
      {rows.length > 0 && (
        <View style={{ marginBottom: 12 }}>
          <Text v="heading" style={{ marginBottom: 6 }}>{tr('What was read', 'വായിച്ചത്')}</Text>
          {rows.map(([k, v]) => (
            <Row key={k} style={{ paddingVertical: 4 }}>
              <Text style={{ flex: 1, fontSize: 14 }} color={COLORS.muted}>{k}</Text>
              <Text style={{ flex: 1.4, fontSize: 14 }} color={COLORS.ink}>{v}</Text>
            </Row>
          ))}
        </View>
      )}
      {warnings.includes('unknown') && <Banner tone="danger">{tr('This doesn’t look like a certificate the app knows, so it can’t be saved.', 'ഈ സർട്ടിഫിക്കറ്റ് തിരിച്ചറിയാനായില്ല. സേവ് ചെയ്യാനാവില്ല.')}</Banner>}
      {warnings.includes('name') && <Banner tone="danger">{tr(`The name “${parsed.name}” does not match ${member?.name}. Check you have the right person.`, `“${parsed.name}” എന്ന പേര് ${member?.name} എന്നതുമായി യോജിക്കുന്നില്ല. ആളെ ഉറപ്പാക്കുക.`)}</Banner>}
      {warnings.includes('expired') && <Banner tone="warning">{tr('This certificate has expired. It can be recorded, but a new one is needed to apply.', 'കാലാവധി കഴിഞ്ഞു. അപേക്ഷിക്കാൻ പുതിയത് വേണം.')}</Banner>}
      {member && parsed.docType && <Check checked={confirmed} onChange={setConfirmed} label={tr(`I checked these against the paper, and they belong to ${member.name}`, `ഞാൻ രേഖയുമായി ഒത്തുനോക്കി, ഇത് ${member.name}-ന്റേതാണ്`)} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 220, borderRadius: 8, backgroundColor: COLORS.sunken, marginBottom: 6 },
  steps: { flexDirection: 'row', marginVertical: 14 },
  step: { flex: 1, minWidth: 0 },
  track: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  bar: { flex: 1, height: 2, backgroundColor: COLORS.line },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: COLORS.lineStrong, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
});
