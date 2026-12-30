import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Banner, Button, Card, Chips, Columns, Empty, Field, Fold, Icon, Input, Option, PageHeader, Row, Screen, Section, Sheet, Text, YesNo } from '../components/ui';
import { readDate } from '../components/MemberFields';
import { docLabel, DOC } from '../engine/documents';
import { activeRuleFor, compareRules } from '../engine/eligibilityEngine';
import { defaultValueFor, describeCondition, FIELDS, findField, OPERATORS_BY_KIND, operatorLabel } from '../engine/fields';
import { useBack } from '../platform/back';
import { newId, publishRule } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { GROUPS as CATEGORY_GROUPS } from './HomeScreen';
import { EligibilityRule, RuleCondition, RuleGroup, RuleOperator, Scheme, SchemeCategory } from '../types/models';
import { formatDate } from '../utils/dates';
import { CATEGORY_TEXT, pick, useLanguage } from '../utils/i18n';

const CATEGORIES = Object.keys(CATEGORY_TEXT) as SchemeCategory[];

export function SchemesScreen() {
  const { data, today } = useStore();
  const { lang, tr } = useLanguage();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draftScheme, setDraftScheme] = useState<Scheme | null>(null);

  const scheme = draftScheme ?? data.schemes.find((s) => s.id === openId);
  const close = () => { setOpenId(null); setDraftScheme(null); };
  useBack(!!scheme, close);
  if (scheme) {
    return <RuleEditor key={scheme.id} scheme={scheme} isNew={!!draftScheme} onBack={close} onPublished={() => { setOpenId(scheme.id); setDraftScheme(null); }} />;
  }

  const q = query.trim().toLowerCase();
  const matches = data.schemes.filter((s) => !q || s.name.toLowerCase().includes(q) || s.nameMl.includes(query.trim()));
  return (
    <Screen narrow>
      <PageHeader
        title={tr('Schemes', 'പദ്ധതികൾ')}
        subtitle={tr('Open a scheme to change who it covers.', 'പദ്ധതി തുറന്ന് ചട്ടം മാറ്റാം.')}
        action={<Button icon="add" label={tr('Add scheme', 'പുതിയത്')} onPress={() => setCreating(true)} />}
      />
      <View style={{ maxWidth: 480, marginBottom: 16 }}><Input icon="search" label={tr('Search schemes', 'തിരയുക')} placeholder={tr('Scheme name', 'പദ്ധതിയുടെ പേര്')} value={query} onChange={setQuery} /></View>
      {matches.length === 0 && <Empty icon="search-outline" title={tr('No scheme found', 'പദ്ധതി കണ്ടെത്തിയില്ല')} />}
      {matches.length > 0 && <Card flush>{CATEGORY_GROUPS.filter(([c]) => matches.some((s) => s.category === c)).map(([c, icon, tone], g) => {
        const list = matches.filter((s) => s.category === c);
        return (
          <Fold key={`${c}${q ? ':found' : ''}`} first={g === 0} startOpen={!!q} icon={{ name: icon, tone }} title={pick(lang, CATEGORY_TEXT[c])} note={tr(`${list.length} ${list.length === 1 ? 'scheme' : 'schemes'}`, `${list.length} പദ്ധതികൾ`)}>
              {list.map((s) => {
                const rule = activeRuleFor(s.id, data.rules, today);
                return (
                  <Pressable key={s.id} onPress={() => setOpenId(s.id)} accessibilityRole="button" style={({ pressed }) => [styles.row, styles.line, { backgroundColor: pressed ? COLORS.sunken : COLORS.bg }]}>
                    <View style={{ flex: 1 }}>
                      <Text v="strong">{lang === 'ml' ? s.nameMl : s.name}</Text>
                      <Text v="small" style={{ fontSize: 14 }}>{lang === 'ml' ? s.benefitMl : s.benefit}</Text>
                    </View>
                    {!rule ? <Badge label={tr('Switched off', 'നിർത്തി')} /> : s.availability !== 'open' ? <Badge tone="warning" label={s.availability === 'on_hold' ? tr('On hold', 'നിർത്തിവച്ചു') : tr('Not in Kerala yet', 'കേരളത്തിലില്ല')} /> : null}
                    <Icon name="chevron-forward" />
                  </Pressable>
                );
              })}
          </Fold>
        );
      })}</Card>}
      {creating && <NewScheme onClose={() => setCreating(false)} onContinue={(s) => { setCreating(false); setDraftScheme(s); }} />}
    </Screen>
  );
}

function NewScheme({ onClose, onContinue }: { onClose: () => void; onContinue: (s: Scheme) => void }) {
  const { lang, tr } = useLanguage();
  const [name, setName] = useState('');
  const [nameMl, setNameMl] = useState('');
  const [benefit, setBenefit] = useState('');
  const [value, setValue] = useState('');
  const [where, setWhere] = useState('');
  const [category, setCategory] = useState<SchemeCategory>();
  const [level, setLevel] = useState<Scheme['level']>('Kerala');
  const [perHousehold, setPerHousehold] = useState(false);
  const missing = [
    !name.trim() && tr('scheme name', 'പദ്ധതിയുടെ പേര്'),
    !category && tr('category', 'വിഭാഗം'),
    !benefit.trim() && tr('what people get', 'ആനുകൂല്യം'),
    !/^\d+$/.test(value) && tr('rough worth (numbers only)', 'ഏകദേശ മൂല്യം (അക്കങ്ങൾ മാത്രം)'),
    !where.trim() && tr('where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം'),
  ].filter(Boolean);
  return (
    <Sheet
      visible
      onClose={onClose}
      title={tr('Add scheme', 'പദ്ധതി ചേർക്കുക')}
      footer={
        <>
        <Button grow kind="secondary" label={tr('Cancel', 'റദ്ദാക്കുക')} onPress={onClose} />
        <Button grow disabled={missing.length > 0} label={tr('Continue', 'തുടരുക')} onPress={() =>
          onContinue({
            id: newId('scheme'), name: name.trim(), nameMl: nameMl.trim() || name.trim(), level, category: category!, benefit: benefit.trim(), benefitMl: benefit.trim(),
            monthlyValueInr: Number(value), perHousehold, whereToApply: where.trim(), availability: 'open',
          })} />
        </>
      }
    >
      <Field label={tr('Scheme name', 'പദ്ധതിയുടെ പേര്')}><Input label="Name" value={name} onChange={setName} /></Field>
      <Field label={tr('Name in Malayalam', 'മലയാളം പേര്')}><Input label="Malayalam name" value={nameMl} onChange={setNameMl} /></Field>
      <Field label={tr('Category', 'വിഭാഗം')}><Chips options={CATEGORIES.map((c) => ({ value: c, label: pick(lang, CATEGORY_TEXT[c]) }))} value={category} onChange={setCategory} /></Field>
      <Field label={tr('Run by', 'നടത്തുന്നത്')}><Chips<Scheme['level']> options={[{ value: 'Kerala', label: tr('Kerala', 'കേരളം') }, { value: 'Centre', label: tr('Central government', 'കേന്ദ്രം') }]} value={level} onChange={setLevel} /></Field>
      <Field label={tr('What people get', 'ആനുകൂല്യം')}><Input label="Benefit" placeholder={tr('₹1,000 a month', 'മാസം ₹1,000')} value={benefit} onChange={setBenefit} /></Field>
      <Field label={tr('Rough worth per month (₹)', 'മാസത്തെ ഏകദേശ മൂല്യം (₹)')} hint={tr('Used only to order schemes.', 'ക്രമീകരിക്കാൻ മാത്രം.')}><Input label="Monthly value" keyboard="numeric" value={value} onChange={setValue} /></Field>
      <Field label={tr('Where to apply', 'അപേക്ഷിക്കേണ്ട സ്ഥലം')}><Input label="Where to apply" value={where} onChange={setWhere} /></Field>
      <Field label={tr('One application per household', 'ഒരു കുടുംബത്തിന് ഒരു അപേക്ഷ')}><YesNo label="per household" allowUnknown={false} value={perHousehold} onChange={(v) => setPerHousehold(!!v)} /></Field>
      {missing.length > 0 && <Banner tone="neutral">{`${tr('Still needed', 'ഇനിയും വേണ്ടത്')}: ${missing.join(', ')}`}</Banner>}
    </Sheet>
  );
}

const GROUPS: { key: RuleGroup; en: string; ml: string; noteEn: string; noteMl: string }[] = [
  { key: 'all', en: 'Must meet all of these', ml: 'ഇവയെല്ലാം വേണം', noteEn: '', noteMl: '' },
  { key: 'any', en: 'And at least one of these', ml: 'ഇവയിലൊന്നെങ്കിലും വേണം', noteEn: 'Optional', noteMl: 'നിർബന്ധമില്ല' },
  { key: 'none', en: 'Ruled out by any of these', ml: 'ഇവയിലൊന്നുണ്ടെങ്കിൽ അർഹതയില്ല', noteEn: 'Optional', noteMl: 'നിർബന്ധമില്ല' },
];

function RuleEditor({ scheme, isNew, onBack, onPublished }: { scheme: Scheme; isNew: boolean; onBack: () => void; onPublished: () => void }) {
  const { data, today, run, ask } = useStore();
  const { lang, tr } = useLanguage();
  const [busy, setBusy] = useState(false);
  const versions = data.rules.filter((r) => r.schemeId === scheme.id).sort((a, b) => b.version - a.version);
  const current = activeRuleFor(scheme.id, data.rules, today);
  const base: EligibilityRule = current ?? versions[0] ?? {
    id: '', schemeId: scheme.id, version: 0, active: true, effectiveFrom: today, docs: [DOC.aadhaar], urgency: 2,
    all: [{ scope: 'member', field: 'age', op: '>=', value: 18, label: '' }],
  };
  const fresh = (r: EligibilityRule): EligibilityRule => ({ ...r, active: true, effectiveFrom: today, effectiveTo: undefined });
  const [draft, setDraft] = useState<EligibilityRule>(() => fresh(base));
  const [startText, setStartText] = useState(today.split('-').reverse().join('/'));
  const [adding, setAdding] = useState<RuleGroup | null>(null);
  const [confirming, setConfirming] = useState(false);
  const start = readDate(startText);
  const startOk = !!start && start >= today;

  const finished: EligibilityRule = useMemo(() => {
    const label = (c: RuleCondition, not = false) => ({ ...c, label: describeCondition(c, 'en', not) });
    return { ...draft, effectiveFrom: start ?? today, all: draft.all.map((c) => label(c)), any: draft.any?.map((c) => label(c)), none: draft.none?.map((c) => label(c, true)) };
  }, [draft, start, today]);

  const valid = [...draft.all, ...(draft.any ?? []), ...(draft.none ?? [])].every((c) => (Array.isArray(c.value) ? c.value.length > 0 : typeof c.value !== 'number' || Number.isFinite(c.value)));
  const hasRule = draft.all.length + (draft.any?.length ?? 0) > 0;
  const impact = useMemo(
    () => compareRules(scheme, current, draft.active ? finished : undefined, data.households, data.members, today),
    [scheme, current, finished, draft.active, data.households, data.members, today]
  );
  const publish = async () => {
    const done = tr(`${scheme.name} published`, `${scheme.nameMl} പ്രസിദ്ധീകരിച്ചു`);
    setBusy(true);
    const { all, any, none, docs, urgency, active, effectiveFrom } = finished;
    const agreed = !ask || (await ask('POST', '/rules', { scheme, rule: { all, any, none, docs, urgency, active, effectiveFrom }, basedOn: versions[0]?.version ?? 0 }, done));
    setBusy(false);
    setConfirming(false);
    if (!agreed) return;
    if (!ask) run((d, t) => publishRule(d, t, finished, scheme), done);
    onPublished();
    if (!isNew) onBack();
  };
  const setGroup = (g: RuleGroup, list: RuleCondition[]) => setDraft({ ...draft, [g]: list });
  const shape = (r: EligibilityRule) => JSON.stringify([r.active, r.docs, r.urgency, ...(['all', 'any', 'none'] as const).map((g) => (r[g] ?? []).map((c) => [c.scope, c.field, c.op, c.value]))]);
  const changed = isNew || !current || shape(draft) !== shape(fresh(base));

  return (
    <Screen>
      <PageHeader onBack={onBack} title={lang === 'ml' ? scheme.nameMl : scheme.name} subtitle={current ? tr(`Version ${current.version}, in force since ${formatDate(current.effectiveFrom)}`, `പതിപ്പ് ${current.version}, ${formatDate(current.effectiveFrom, 'ml')} മുതൽ`) : isNew ? tr('New scheme, not published yet', 'പുതിയ പദ്ധതി') : tr('Switched off', 'നിർത്തി')} />
      {scheme.statusNote && <Banner tone="warning">{lang === 'ml' ? scheme.statusNoteMl ?? scheme.statusNote : scheme.statusNote}</Banner>}
      <Columns>
        <View>
          {GROUPS.map((g) => {
            const list = draft[g.key] ?? [];
            return (
              <Section key={g.key} title={tr(g.en, g.ml)} note={tr(g.noteEn, g.noteMl) || undefined} action={<Button small kind="quiet" icon="add" label={tr('Add', 'ചേർക്കുക')} onPress={() => setAdding(g.key)} />}>
                {list.length === 0 ? <Text v="small">{tr('No conditions.', 'വ്യവസ്ഥകളില്ല.')}</Text> : (
                  <Card flush>
                    {list.map((c, i) => (
                      <ConditionRow key={`${c.field}${i}`} cond={c} first={i === 0} onChange={(next) => setGroup(g.key, list.map((x, j) => (j === i ? next : x)))} onRemove={() => setGroup(g.key, list.filter((_, j) => j !== i))} />
                    ))}
                  </Card>
                )}
              </Section>
            );
          })}
          <Section title={tr('Documents to bring', 'വേണ്ട രേഖകൾ')}>
            <Chips
              options={Object.values(DOC).map((d) => ({ value: d as string, label: docLabel(d, lang) }))}
              value={draft.docs}
              onChange={(d) => setDraft({ ...draft, docs: draft.docs.includes(d) ? draft.docs.filter((x) => x !== d) : [...draft.docs, d] })}
            />
          </Section>
        </View>
        <View>
          {/* The server gives the admin no family records, so there is nothing to count here. */}
          <Section title={tr('If you publish this', 'ഇത് പ്രസിദ്ധീകരിച്ചാൽ')} note={ask ? tr('It applies to every family in the panchayat.', 'പഞ്ചായത്തിലെ എല്ലാ കുടുംബങ്ങൾക്കും ബാധകമാകും.') : tr(`Checked against all ${data.households.length} households`, `എല്ലാ ${data.households.length} കുടുംബങ്ങളും പരിശോധിച്ചു`)}>
            {!ask && <Card>
              {(
                [
                  [tr('People eligible', 'അർഹരായവർ'), impact.eligibleNow.length, COLORS.ink],
                  [tr('Newly eligible', 'പുതുതായി അർഹർ'), impact.newlyEligible.length, COLORS.success],
                  [tr('No longer eligible', 'അർഹത നഷ്ടപ്പെടുന്നവർ'), impact.noLongerEligible.length, impact.noLongerEligible.length ? COLORS.danger : COLORS.ink],
                ] as [string, number, string][]
              ).map(([label, n, color], i) => (
                <Row key={label} style={[{ minHeight: 40 }, i > 0 && styles.line]}>
                  <Text style={{ flex: 1 }}>{label}</Text>
                  <Text v="heading" color={color} style={{ fontSize: 18 }}>{n}</Text>
                </Row>
              ))}
            </Card>}
            <Field label={tr('Takes effect on', 'പ്രാബല്യത്തിൽ വരുന്നത്')} error={!startOk ? tr('Enter today or a later date.', 'ഇന്നോ അതിനു ശേഷമോ ഉള്ള തീയതി.') : undefined}><Input label="Start date" placeholder="DD/MM/YYYY" value={startText} onChange={setStartText} invalid={!startOk} /></Field>
            <Field label={tr('Urgency', 'അടിയന്തരത')}><Chips options={[{ value: '3', label: tr('High', 'ഉയർന്നത്') }, { value: '2', label: tr('Normal', 'സാധാരണ') }, { value: '1', label: tr('Low', 'കുറഞ്ഞത്') }]} value={String(draft.urgency)} onChange={(u) => setDraft({ ...draft, urgency: Number(u) as 1 | 2 | 3 })} /></Field>
            {!isNew && <Field label={tr('Offer this scheme', 'ഈ പദ്ധതി നൽകുക')} hint={tr('Choose No to switch it off for everyone.', '“അല്ല” എങ്കിൽ എല്ലാവർക്കും നിർത്തും.')}><YesNo label="active" allowUnknown={false} value={draft.active} onChange={(v) => setDraft({ ...draft, active: !!v })} /></Field>}
            <Button label={tr('Publish', 'പ്രസിദ്ധീകരിക്കുക')} disabled={!valid || !hasRule || !startOk || !changed} onPress={() => setConfirming(true)} />
            {!hasRule && <Text v="small" color={COLORS.danger} style={{ marginTop: 6 }}>{tr('Add at least one condition, or everyone would qualify.', 'ഒരു വ്യവസ്ഥയെങ്കിലും ചേർക്കുക.')}</Text>}
          </Section>
          {versions.length > 0 && (
            <Section title={tr('Versions', 'പതിപ്പുകൾ')}>
              <Card flush>
                {versions.map((v, i) => (
                  <Row key={v.id} style={[{ paddingHorizontal: 16, minHeight: 52 }, i > 0 && styles.line]}>
                    <View style={{ flex: 1 }}>
                      <Text v="strong" style={{ fontSize: 14 }}>{tr(`Version ${v.version}`, `പതിപ്പ് ${v.version}`)}{v.active ? '' : tr(' (off)', ' (നിർത്തി)')}</Text>
                      <Text v="small">{formatDate(v.effectiveFrom, lang)}{v.effectiveTo ? tr(` to ${formatDate(v.effectiveTo)}`, ` – ${formatDate(v.effectiveTo, 'ml')}`) : ''}</Text>
                    </View>
                    {v.id === current?.id ? <Badge tone="success" label={tr('In force', 'പ്രാബല്യത്തിൽ')} /> : v.effectiveFrom > today ? <Badge tone="info" label={tr('Upcoming', 'വരാനിരിക്കുന്നത്')} /> : <Button small kind="quiet" label={tr('Copy into draft', 'ഡ്രാഫ്റ്റിലേക്ക്')} onPress={() => setDraft(fresh(v))} />}
                  </Row>
                ))}
              </Card>
            </Section>
          )}
        </View>
      </Columns>

      {adding && <FieldPicker onClose={() => setAdding(null)} onPick={(c) => { setGroup(adding, [...(draft[adding] ?? []), c]); setAdding(null); }} />}
      <Sheet
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={tr('Publish this rule?', 'ഈ ചട്ടം പ്രസിദ്ധീകരിക്കണോ?')}
        footer={
          <>
            <Button grow kind="secondary" label={tr('Keep editing', 'തിരുത്തൽ തുടരുക')} onPress={() => setConfirming(false)} />
            <Button grow label={tr('Publish rule', 'പ്രസിദ്ധീകരിക്കുക')} disabled={busy} onPress={publish} />
          </>
        }
      >
        <Text>
          {ask ? tr(`${scheme.name} will change from ${formatDate(finished.effectiveFrom)} for every family in the panchayat. The old version is kept.`, `${scheme.nameMl} ${formatDate(finished.effectiveFrom, 'ml')} മുതൽ പഞ്ചായത്തിലെ എല്ലാ കുടുംബങ്ങൾക്കും മാറും. പഴയ പതിപ്പ് സൂക്ഷിക്കും.`) : tr(
            `${scheme.name} will change from ${formatDate(finished.effectiveFrom)}. ${impact.newlyEligible.length} people become eligible and ${impact.noLongerEligible.length} stop being eligible. Field officers see the change at once, and the old version is kept.`,
            `${scheme.nameMl} ${formatDate(finished.effectiveFrom, 'ml')} മുതൽ മാറും. ${impact.newlyEligible.length} പേർ അർഹരാകും, ${impact.noLongerEligible.length} പേർക്ക് അർഹത നഷ്ടപ്പെടും. പഴയ പതിപ്പ് സൂക്ഷിക്കും.`
          )}
        </Text>
      </Sheet>
    </Screen>
  );
}

function ConditionRow({ cond, first, onChange, onRemove }: { cond: RuleCondition; first: boolean; onChange: (c: RuleCondition) => void; onRemove: () => void }) {
  const { lang, tr } = useLanguage();
  const def = findField(cond.scope, cond.field);
  const [text, setText] = useState(typeof cond.value === 'number' ? String(cond.value) : '');
  if (!def) return null;
  const bad = def.kind === 'number' && !/^\d+(\.\d+)?$/.test(text);
  return (
    <View style={[styles.cond, !first && styles.line]}>
      <Row>
        <Text v="strong" style={{ flex: 1 }}>{def[lang]}</Text>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={tr(`Remove ${def.en}`, `${def.ml} നീക്കുക`)} style={styles.remove}><Icon name="trash-outline" size={18} /></Pressable>
      </Row>
      {def.kind === 'number' && (
        <>
          <Chips<RuleOperator> options={OPERATORS_BY_KIND.number.map((op) => ({ value: op, label: operatorLabel(op, lang) }))} value={cond.op} onChange={(op) => onChange({ ...cond, op })} />
          <View style={{ maxWidth: 160 }}><Input label={def[lang]} keyboard="numeric" value={text} invalid={bad} onChange={(v) => { setText(v); onChange({ ...cond, value: /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN }); }} /></View>
        </>
      )}
      {def.kind === 'boolean' && <YesNo label={def[lang]} allowUnknown={false} value={cond.value === true} onChange={(v) => onChange({ ...cond, value: !!v })} />}
      {def.kind === 'choice' && (
        <Chips
          options={def.options!.map((o) => ({ value: o.value, label: o[lang] })) as Option<string>[]}
          value={(cond.value as string[]) ?? []}
          onChange={(v) => { const list = cond.value as string[]; onChange({ ...cond, value: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] }); }}
        />
      )}
    </View>
  );
}

function FieldPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: RuleCondition) => void }) {
  const { lang, tr } = useLanguage();
  return (
    <Sheet visible onClose={onClose} title={tr('Add a condition about', 'ഏതിനെക്കുറിച്ചുള്ള വ്യവസ്ഥ?')}>
      {(['member', 'household'] as const).map((scope) => (
        <View key={scope} style={{ marginBottom: 20 }}>
          <Text v="heading" style={{ marginBottom: 8 }}>{scope === 'member' ? tr('The person', 'വ്യക്തി') : tr('The household', 'കുടുംബം')}</Text>
          <Chips
            options={FIELDS.filter((f) => f.scope === scope).map((f) => ({ value: f.field, label: f[lang] }))}
            value={undefined as string | undefined}
            onChange={(field) => { const def = findField(scope, field)!; onPick({ scope, field, op: OPERATORS_BY_KIND[def.kind][0], value: defaultValueFor(def), label: '' }); }}
          />
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  cond: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14, gap: 8 },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
});
