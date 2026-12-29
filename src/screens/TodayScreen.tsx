import React, { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Empty, Fold, Hero, HeroRow, Icon, IconName, PageHeader, Row, Screen, Section, Text, useShowMore } from '../components/ui';
import { allCareEvents, isOpen } from '../engine/careSchedule';
import { docLabel } from '../engine/documents';
import { buildVisitPlan, VisitTask } from '../engine/worklist';
import { useStore } from '../store/AppStore';
import { COLORS, RADIUS, SHADOW, Tone, TONES } from '../theme';
import { formatDate } from '../utils/dates';
import { useLanguage } from '../utils/i18n';

const TASK_ICON: Record<VisitTask['kind'], IconName> = {
  care: 'medkit-outline',
  stuck: 'hourglass-outline',
  documents: 'document-attach-outline',
  apply: 'add-circle-outline',
  missing: 'help-circle-outline',
};

interface Props {
  onOpenHousehold: (householdId: string, memberId?: string) => void;
  onGo: (page: 'care' | 'applications' | 'grievances', memberId?: string) => void;
}

export function TodayScreen({ onOpenHousehold, onGo }: Props) {
  const { data, today, session } = useStore();
  const { lang, tr } = useLanguage();
  const plan = useMemo(() => buildVisitPlan(data, today), [data, today]);
  const care = useMemo(() => allCareEvents(data, today).filter(isOpen), [data, today]);
  const [next, ...others] = plan;
  const { shown, more } = useShowMore(others);
  const tasks = plan.flatMap((v) => v.tasks);
  const alerts = data.schemeAlerts.filter((a) => a.newlyEligible.length > 0).slice(0, 2);

  const describe = (t: VisitTask): { text: string; tone: Tone; badge?: string } => {
    switch (t.kind) {
      case 'care': {
        const e = t.event!;
        const late = e.daysOverdue;
        return {
          text: lang === 'ml' ? e.titleMl : e.title,
          tone: e.level === 3 ? 'danger' : e.level === 2 ? 'warning' : 'info',
          badge: late > 0 ? tr(`${late} ${late === 1 ? 'day' : 'days'} late`, `${late} ദിവസം വൈകി`) : tr(`Due ${formatDate(e.dueDate)}`, formatDate(e.dueDate, 'ml')),
        };
      }
      case 'documents':
        return {
          text: tr(`${t.scheme?.name}: collect ${t.docs!.map((d) => docLabel(d, 'en').toLowerCase()).join(', ')}`, `${t.scheme?.nameMl}: ${t.docs!.map((d) => docLabel(d, 'ml')).join(', ')} വാങ്ങുക`),
          tone: t.priority === 2 ? 'warning' : 'neutral',
        };
      case 'stuck':
        return { text: tr(`${t.scheme?.name}: no movement, ask the office`, `${t.scheme?.nameMl}: പുരോഗതിയില്ല, ഓഫീസിൽ ചോദിക്കുക`), tone: 'warning', badge: tr(`${t.days} days`, `${t.days} ദിവസം`) };
      case 'apply':
        return { text: tr(`Can apply for ${t.count} ${t.count === 1 ? 'scheme' : 'schemes'}`, `${t.count} പദ്ധതികൾക്ക് അപേക്ഷിക്കാം`), tone: 'neutral' };
      case 'missing':
        return { text: tr(`${t.count} ${t.count === 1 ? 'question' : 'questions'} left to check more schemes`, `കൂടുതൽ പദ്ധതികൾ നോക്കാൻ ${t.count} ചോദ്യം ബാക്കി`), tone: 'neutral' };
    }
  };

  const openTask = (householdId: string, t: VisitTask) =>
    t.kind === 'care' ? onGo('care', t.member.id) : t.kind === 'apply' || t.kind === 'missing' ? onOpenHousehold(householdId, t.member.id) : onGo('applications', t.member.id);
  const todo = (n: number) => tr(`${n} ${n === 1 ? 'thing' : 'things'} to do`, `${n} കാര്യങ്ങൾ`);

  const counts: { label: string; n: number; tone: Tone; page: 'care' | 'applications' | 'grievances' }[] = [
    { label: tr('Late care', 'വൈകി'), n: care.filter((e) => e.level >= 2).length, tone: 'danger', page: 'care' },
    { label: tr('Waiting papers', 'അപേക്ഷ'), n: tasks.filter((x) => x.kind === 'documents' || x.kind === 'stuck').length, tone: 'warning', page: 'applications' },
    { label: tr('Grievances', 'പരാതി'), n: data.grievances.filter((g) => g.status !== 'Resolved').length, tone: 'info', page: 'grievances' },
  ];

  return (
    <Screen narrow>
      <PageHeader title={tr('Today', 'ഇന്ന്')} subtitle={`${formatDate(today, lang)}, ${session.ward}`} />

      {!next ? <Empty icon="checkmark-done-outline" title={tr('Nothing is waiting', 'ഒന്നും ബാക്കിയില്ല')} /> : (
        <Hero label={tr('Visit first', 'ആദ്യം സന്ദർശിക്കുക')} title={next.household.headName} note={todo(next.tasks.length)}>
          <View style={{ marginTop: 12, marginBottom: 14 }}>
            {next.tasks.slice(0, 2).map((t) => {
              const d = describe(t);
              return <HeroRow key={t.id} icon={TASK_ICON[t.kind]} text={d.text} end={d.badge} onPress={() => openTask(next.household.id, t)} />;
            })}
          </View>
          <Row>
            <Button grow kind="secondary" label={tr('Open family', 'കുടുംബം തുറക്കുക')} onPress={() => onOpenHousehold(next.household.id)} />
            {!!next.household.phone && <Button grow kind="secondary" icon="call-outline" label={tr('Call', 'വിളിക്കുക')} onPress={() => { Linking.openURL(`tel:${next.household.phone}`).catch(() => undefined); }} />}
          </Row>
        </Hero>
      )}

      <Row gap={10} style={{ marginBottom: 24, alignItems: 'stretch' }}>
        {counts.map((c) => (
          <Pressable key={c.page} onPress={() => onGo(c.page)} accessibilityRole="button" accessibilityLabel={`${c.label}: ${c.n}`} style={({ pressed }) => [styles.count, pressed && { backgroundColor: COLORS.sunken }]}>
            <Text v="number" color={c.n > 0 ? TONES[c.tone].fg : COLORS.muted}>{c.n}</Text>
            <Text v="small" color={COLORS.text}>{c.label}</Text>
          </Pressable>
        ))}
      </Row>

      {alerts.map((a) => {
        const scheme = data.schemes.find((s) => s.id === a.schemeId);
        const names = a.newlyEligible.map((x) => data.members.find((m) => m.id === x.memberId)?.name).filter(Boolean).join(', ');
        return (
          <Card key={a.id} style={{ borderColor: COLORS.brand }}>
            <Text v="strong">{tr(`${scheme?.name} changed`, `${scheme?.nameMl} മാറി`)}</Text>
            <Text>{tr(`Now eligible in your ward: ${names}`, `ഇപ്പോൾ അർഹർ: ${names}`)}</Text>
          </Card>
        );
      })}

      {others.length > 0 && (
        <Section title={tr('Then visit', 'അതിനുശേഷം')}>
          <Card flush>
            {shown.map(({ household, tasks: list }, i) => {
              const top = describe(list[0]);
              return (
                <Fold key={household.id} first={i === 0} title={household.headName} note={todo(list.length)} badge={top.badge && <Badge label={top.badge} tone={top.tone} />}>
                  {list.map((t) => {
                    const d = describe(t);
                    return (
                      <Pressable key={t.id} onPress={() => openTask(household.id, t)} accessibilityRole="button" style={({ pressed }) => [styles.task, pressed && { backgroundColor: COLORS.sunken }]}>
                        <Icon name={TASK_ICON[t.kind]} color={d.tone === 'neutral' ? COLORS.muted : TONES[d.tone].fg} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 15 }}>{d.text}</Text>
                          <Text v="small">{t.member.name}{d.badge ? `, ${d.badge}` : ''}</Text>
                        </View>
                        <Icon name="chevron-forward" size={18} />
                      </Pressable>
                    );
                  })}
                  <View style={styles.open}><Button small grow kind="secondary" label={tr('Open family', 'കുടുംബം തുറക്കുക')} onPress={() => onOpenHousehold(household.id)} />
                    {!!household.phone && <Button small grow kind="secondary" icon="call-outline" label={tr('Call', 'വിളിക്കുക')} onPress={() => { Linking.openURL(`tel:${household.phone}`).catch(() => undefined); }} />}
                  </View>
                </Fold>
              );
            })}
          </Card>
          {more}
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  count: { flex: 1, padding: 12, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, ...SHADOW },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 56, backgroundColor: COLORS.bg },
  open: { flexDirection: 'row', gap: 10, padding: 16, backgroundColor: COLORS.bg },
});
