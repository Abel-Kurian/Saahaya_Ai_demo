import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Empty, Icon, IconName, PageHeader, Screen, Section, Stat, Stats, Text, useShowMore } from '../components/ui';
import { allCareEvents, isOpen } from '../engine/careSchedule';
import { docLabel } from '../engine/documents';
import { buildVisitPlan, VisitTask } from '../engine/worklist';
import { useStore } from '../store/AppStore';
import { COLORS, Tone } from '../theme';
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
  const { shown, more } = useShowMore(plan);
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

  return (
    <Screen>
      <PageHeader title={tr('Visits for today', 'ഇന്നത്തെ സന്ദർശനങ്ങൾ')} subtitle={`${formatDate(today, lang)}, ${session.ward}`} action={<Button small kind="secondary" icon="flag-outline" label={tr('Grievances', 'പരാതികൾ')} onPress={() => onGo('grievances')} />} />

      <Stats>
        <Stat label={tr('Care that is late', 'വൈകിയ പരിചരണം')} value={care.filter((e) => e.level >= 2).length} tone={care.some((e) => e.level === 3) ? 'danger' : undefined} />
        <Stat label={tr('Care due this week', 'ഈ ആഴ്ച')} value={care.filter((e) => e.level === 1).length} />
        <Stat label={tr('Applications waiting on us', 'നമ്മൾ ചെയ്യേണ്ട അപേക്ഷകൾ')} value={tasks.filter((x) => x.kind === 'documents' || x.kind === 'stuck').length} />
        <Stat label={tr('Households to visit', 'സന്ദർശിക്കേണ്ട വീടുകൾ')} value={plan.length} />
      </Stats>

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

      <Section title={tr('Who to see first', 'ആദ്യം ആരെ കാണണം')} note={tr('Most urgent household first. One visit covers everything listed.', 'ഏറ്റവും അടിയന്തരമായ വീട് ആദ്യം. ഒറ്റ സന്ദർശനത്തിൽ എല്ലാം ചെയ്യാം.')}>
        {plan.length === 0 && <Empty icon="checkmark-done-outline" title={tr('Nothing is waiting', 'ഒന്നും ബാക്കിയില്ല')} />}
        {shown.map((visit) => (
          <Card key={visit.household.id} flush>
            <Pressable onPress={() => onOpenHousehold(visit.household.id)} accessibilityRole="button" style={({ pressed }) => [styles.head, pressed && { backgroundColor: COLORS.sunken }]}>
              <View style={{ flex: 1 }}>
                <Text v="heading">{visit.household.headName}</Text>
                <Text v="small">
                  {tr(`${visit.tasks.length} ${visit.tasks.length === 1 ? 'thing' : 'things'} to do`, `${visit.tasks.length} കാര്യങ്ങൾ`)}
                  {visit.household.phone ? `, ${visit.household.phone}` : tr(', no phone', ', ഫോൺ ഇല്ല')}
                </Text>
              </View>
              <Icon name="chevron-forward" />
            </Pressable>
            {visit.tasks.map((task) => {
              const d = describe(task);
              return (
                <Pressable
                  key={task.id}
                  onPress={() => (task.kind === 'care' ? onGo('care', task.member.id) : task.kind === 'apply' || task.kind === 'missing' ? onOpenHousehold(visit.household.id, task.member.id) : onGo('applications', task.member.id))}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.task, pressed && { backgroundColor: COLORS.sunken }]}
                >
                  <Icon name={TASK_ICON[task.kind]} size={20} color={d.tone === 'neutral' ? COLORS.muted : d.tone === 'danger' ? COLORS.danger : d.tone === 'warning' ? COLORS.warning : COLORS.info} />
                  <View style={{ flex: 1 }}>
                    <Text>{d.text}</Text>
                    <Text v="small">{task.member.name}</Text>
                  </View>
                  {d.badge && <Badge label={d.badge} tone={d.tone} />}
                </Pressable>
              );
            })}
          </Card>
        ))}
        {more}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 12 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 56, borderTopWidth: 1, borderTopColor: COLORS.line },
});
