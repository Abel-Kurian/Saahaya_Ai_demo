import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SchemeRow } from '../components/SchemeCard';
import { Badge, Button, Card, Empty, Icon, IconName, PageHeader, Screen, Section, Text } from '../components/ui';
import { docLabel } from '../engine/documents';
import { evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { buildVisitPlan, findApplication, VisitTask } from '../engine/worklist';
import { useBack } from '../platform/back';
import { useStore } from '../store/AppStore';
import { COLORS, RADIUS, Tone, TONES } from '../theme';
import { SchemeCategory } from '../types/models';
import { formatDate } from '../utils/dates';
import { CATEGORY_TEXT, pick, useLanguage } from '../utils/i18n';

export const GROUPS: [SchemeCategory, IconName, Tone][] = [
  ['Health', 'medkit', 'danger'],
  ['Elderly', 'walk', 'warning'],
  ['Women', 'woman', 'info'],
  ['Mother & Child', 'happy', 'success'],
  ['Education', 'school', 'info'],
  ['Housing & Fuel', 'home', 'warning'],
  ['Livelihood', 'leaf', 'success'],
  ['Disability', 'accessibility', 'brand'],
];

interface Props {
  householdId: string;
  onOpenMember: (householdId: string, memberId?: string) => void;
  onGo: (page: 'care' | 'applications' | 'assistant' | 'grievances', memberId?: string) => void;
}

/** A family's first screen: what to do next, schemes by group, and where to get help. */
export function HomeScreen({ householdId, onOpenMember, onGo }: Props) {
  const { data, today, session } = useStore();
  const { lang, tr } = useLanguage();
  const [group, setGroup] = useState<SchemeCategory>();
  const [showAll, setShowAll] = useState(false);
  useBack(group !== undefined, () => setGroup(undefined));

  // Open questions are left out, because the field officer asks those.
  const tasks = useMemo(
    () => (buildVisitPlan(data, today).find((v) => v.household.id === householdId)?.tasks ?? []).filter((t) => t.kind !== 'missing'),
    [data, today, householdId]
  );

  if (group) return <Group group={group} householdId={householdId} onBack={() => setGroup(undefined)} onOpenApplications={() => onGo('applications')} />;

  const describe = (t: VisitTask): { icon: IconName; text: string; badge?: string; late?: boolean; open: () => void } => {
    const scheme = lang === 'ml' ? t.scheme?.nameMl : t.scheme?.name;
    if (t.kind === 'care') {
      const e = t.event!;
      return {
        icon: 'medkit-outline', text: lang === 'ml' ? e.titleMl : e.title, late: e.daysOverdue > 0,
        badge: e.daysOverdue > 0 ? tr(`${e.daysOverdue} ${e.daysOverdue === 1 ? 'day' : 'days'} late`, `${e.daysOverdue} ദിവസം വൈകി`) : formatDate(e.dueDate, lang),
        open: () => onGo('care', t.member.id),
      };
    }
    if (t.kind === 'apply') {
      return { icon: 'add-circle-outline', text: tr(`Can apply for ${t.count} ${t.count === 1 ? 'scheme' : 'schemes'}`, `${t.count} പദ്ധതിക്ക് അപേക്ഷിക്കാം`), open: () => onOpenMember(householdId, t.member.id) };
    }
    const open = () => onGo('applications', t.member.id);
    if (t.kind === 'documents') {
      const docs = t.docs!.map((d) => docLabel(d, lang)).join(', ');
      return { icon: 'document-attach-outline', text: tr(`Get ready: ${docs}. For ${scheme}`, `തയ്യാറാക്കുക: ${docs} (${scheme})`), open };
    }
    return { icon: 'hourglass-outline', text: tr(`${scheme}: no news for ${t.days} days. Ask your field officer`, `${scheme}: ${t.days} ദിവസമായി പുരോഗതിയില്ല. ഫീൽഡ് ഓഫീസറോട് ചോദിക്കുക`), open };
  };

  return (
    <Screen narrow>
      <PageHeader title={tr(`Hello, ${session.name}`, `നമസ്കാരം, ${session.name}`)} />

      <Section title={tr('Do this next', 'അടുത്തതായി ചെയ്യേണ്ടത്')}>
        {tasks.length === 0 ? (
          <Empty icon="checkmark-done-outline" title={tr('Nothing to do right now', 'ഇപ്പോൾ ഒന്നും ചെയ്യാനില്ല')} />
        ) : (
          <Card flush>
            {(showAll ? tasks : tasks.slice(0, 2)).map((t, i) => {
              const d = describe(t);
              return (
                <Pressable key={t.id} onPress={d.open} accessibilityRole="button" style={({ pressed }) => [styles.task, i > 0 && styles.line, pressed && { backgroundColor: COLORS.sunken }]}>
                  <Icon name={d.icon} size={24} color={d.late ? COLORS.danger : COLORS.brand} />
                  <View style={{ flex: 1 }}>
                    <Text v="strong">{t.member.name}</Text>
                    <Text style={{ fontSize: 14 }}>{d.text}</Text>
                  </View>
                  {d.badge && <Badge tone={d.late ? 'danger' : 'info'} label={d.badge} />}
                  <Icon name="chevron-forward" />
                </Pressable>
              );
            })}
          </Card>
        )}
        {tasks.length > 2 && <Button small kind="quiet" label={showAll ? tr('Show less', 'കുറച്ച് കാണിക്കുക') : tr(`Show ${tasks.length - 2} more`, `${tasks.length - 2} എണ്ണം കൂടി`)} onPress={() => setShowAll(!showAll)} />}
      </Section>

      <Section title={tr('Find a scheme', 'പദ്ധതി കണ്ടെത്തുക')}>
        <View style={styles.tiles}>
          {GROUPS.map(([key, icon, tone]) => (
            <Pressable key={key} onPress={() => setGroup(key)} accessibilityRole="button" accessibilityLabel={pick(lang, CATEGORY_TEXT[key])} style={({ pressed }) => [styles.tile, lang === 'ml' && { width: '33.33%' }, pressed && { opacity: 0.6 }]}>
              <View style={[styles.tileIcon, { backgroundColor: TONES[tone].bg }]}><Icon name={icon} size={28} color={TONES[tone].fg} /></View>
              <Text style={styles.tileText} color={COLORS.ink}>{pick(lang, CATEGORY_TEXT[key])}</Text>
            </Pressable>
          ))}
        </View>
      </Section>

      <Section title={tr('Need help?', 'സഹായം വേണോ?')}>
        <View style={{ gap: 10 }}>
          <Button icon="chatbubbles-outline" label={tr('Ask a question', 'ചോദ്യം ചോദിക്കുക')} onPress={() => onGo('assistant')} />
          <Button kind="secondary" icon="flag-outline" label={tr('Make a complaint', 'പരാതി നൽകുക')} onPress={() => onGo('grievances')} />
        </View>
      </Section>
    </Screen>
  );
}

/** Every scheme in one group: who in the family can get it first, then the rest. */
function Group({ group, householdId, onBack, onOpenApplications }: { group: SchemeCategory; householdId: string; onBack: () => void; onOpenApplications: () => void }) {
  const { data, today } = useStore();
  const { lang, tr } = useLanguage();
  const household = data.households.find((h) => h.id === householdId);
  const people = data.members.filter((m) => m.householdId === householdId);
  const schemes = data.schemes.filter((s) => s.category === group);
  const matches = !household ? [] : people.map((member) => ({
    member,
    results: evaluateMemberAllSchemes(member, household, schemes, data.rules, { today, householdMembers: people }),
  }));
  const eligible = matches.flatMap(({ member, results }) => results.filter((r) => r.outcome === 'eligible').map((result) => ({ member, result })));
  // A scheme for the whole family is shown once, not once per person.
  const shared = eligible.filter((x, i) => x.result.scheme.perHousehold && eligible.findIndex((y) => y.result.scheme.id === x.result.scheme.id) === i);
  const fits = [
    { key: 'family', title: tr('Your family meets the rules', 'നിങ്ങളുടെ കുടുംബം ചട്ടങ്ങൾ പാലിക്കുന്നു'), rows: shared },
    ...people.map((m) => ({ key: m.id, title: tr(`${m.name} meets the rules`, `${m.name} – ചട്ടങ്ങൾ പാലിക്കുന്നു`), rows: eligible.filter((x) => x.member.id === m.id && !x.result.scheme.perHousehold) })),
  ].filter((f) => f.rows.length > 0);
  const others = schemes.filter((s) => !eligible.some((x) => x.result.scheme.id === s.id));
  const unsure = (id: string) => matches.some((m) => m.results.some((r) => r.scheme.id === id && r.outcome === 'missing_info'));

  return (
    <Screen narrow>
      <PageHeader onBack={onBack} title={pick(lang, CATEGORY_TEXT[group])} />
      {fits.map(({ key, title, rows }) => (
        <Section key={key} title={title}>
          <Card flush>
            {rows.map(({ member, result: r }, i) => (
              <SchemeRow key={r.scheme.id} result={r} member={member} application={findApplication(data.applications, r.scheme, member)} first={i === 0} onOpenApplications={onOpenApplications} />
            ))}
          </Card>
        </Section>
      ))}
      {others.length > 0 && (
        <Section title={fits.length > 0 ? tr('Other schemes', 'മറ്റ് പദ്ധതികൾ') : tr('Schemes', 'പദ്ധതികൾ')}>
          <Card flush>
            {others.map((s, i) => (
              <View key={s.id} style={[styles.other, i > 0 && styles.line]}>
                <Text v="strong">{lang === 'ml' ? s.nameMl : s.name}</Text>
                <Text style={{ fontSize: 14 }}>{lang === 'ml' ? s.benefitMl : s.benefit}</Text>
                <Text v="small">
                  {unsure(s.id)
                    ? tr('More details are needed. Your field officer will ask.', 'കൂടുതൽ വിവരം വേണം. ഫീൽഡ് ഓഫീസർ ചോദിക്കും.')
                    : tr('No one in your family matches this now.', 'നിങ്ങളുടെ കുടുംബത്തിൽ ആർക്കും ഇപ്പോൾ ഇത് ചേരുന്നില്ല.')}
                </Text>
              </View>
            ))}
          </Card>
        </Section>
      )}
      {schemes.length === 0 && <Empty icon="document-outline" title={tr('No schemes in this group yet', 'ഈ വിഭാഗത്തിൽ പദ്ധതികളില്ല')} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 64 },
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 },
  tile: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  tileIcon: { width: 60, height: 60, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center' },
  tileText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  other: { padding: 16, gap: 2 },
});
