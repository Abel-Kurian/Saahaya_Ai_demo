import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { docLabel, documentState } from '../engine/documents';
import { describeCondition } from '../engine/fields';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { Application, EligibilityResult, Member } from '../types/models';
import { CATEGORY_TEXT, FACTOR_TEXT, pick, STAGE_TEXT, useLanguage } from '../utils/i18n';
import { formatDate } from '../utils/dates';
import { Badge, Button, Icon, IconName, Row, Text } from './ui';

const CHECK_ICON: Record<'pass' | 'fail' | 'missing', { name: IconName; color: string }> = {
  pass: { name: 'checkmark-circle', color: COLORS.success },
  fail: { name: 'close-circle', color: COLORS.danger },
  missing: { name: 'help-circle', color: COLORS.warning },
};

interface Props {
  result: EligibilityResult;
  member: Member;
  application?: Application;
  first?: boolean;
  onStart?: () => void;
  onOpenApplications: () => void;
}

/** One scheme in a list. Closed, it answers "what is it and can they get it". Open, it answers "why". */
export function SchemeRow({ result, member, application, first, onStart, onOpenApplications }: Props) {
  const { today } = useStore();
  const { lang, tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const { scheme, outcome } = result;
  const available = scheme.availability === 'open';
  const missingDocs = result.docsRequired.length - result.docsHeld.length;
  const factors = result.mlRanking?.factors ?? [];

  const badge = application ? (
    <Badge tone={application.status === 'paid' ? 'success' : 'info'} label={pick(lang, STAGE_TEXT[application.status])} />
  ) : outcome === 'eligible' && !available ? (
    <Badge tone="warning" label={scheme.availability === 'on_hold' ? tr('On hold', 'നിർത്തിവച്ചു') : tr('Not in Kerala yet', 'കേരളത്തിൽ ആയിട്ടില്ല')} />
  ) : null;

  return (
    <View style={!first && styles.line}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.head, pressed && { backgroundColor: COLORS.sunken }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text v="strong">{lang === 'ml' ? scheme.nameMl : scheme.name}</Text>
          <Text style={{ fontSize: 14, lineHeight: 20 }}>{lang === 'ml' ? scheme.benefitMl : scheme.benefit}</Text>
          {outcome === 'eligible' && available && !application && !scheme.noApplication && (
            <Text v="small" color={missingDocs ? COLORS.warning : COLORS.success}>
              {missingDocs ? tr(`${missingDocs} of ${result.docsRequired.length} documents still needed`, `${result.docsRequired.length} രേഖകളിൽ ${missingDocs} എണ്ണം ബാക്കി`) : tr('All documents ready', 'എല്ലാ രേഖകളും തയ്യാർ')}
            </Text>
          )}
        </View>
        {badge}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} />
      </Pressable>

      {open && (
        <View style={styles.body}>
          {!!scheme.statusNote && (
            <Row gap={8} style={{ alignItems: 'flex-start' }}>
              <Icon name="alert-circle-outline" size={18} color={COLORS.warning} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{lang === 'ml' ? scheme.statusNoteMl ?? scheme.statusNote : scheme.statusNote}</Text>
            </Row>
          )}

          <View>
            <Text v="strong" style={styles.label}>{tr('Rules checked', 'പരിശോധിച്ച ചട്ടങ്ങൾ')}</Text>
            {result.checks.map((c, i) => (
              <Row key={i} gap={8} style={styles.check}>
                <Icon {...CHECK_ICON[c.status]} size={18} />
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>
                  {lang === 'ml' ? describeCondition(c.condition, 'ml', c.group === 'none') : c.condition.label}
                  {c.status === 'missing' ? tr(' (not asked yet)', ' (ചോദിച്ചിട്ടില്ല)') : ''}
                </Text>
              </Row>
            ))}
          </View>

          {outcome !== 'not_eligible' && (
            <View>
              <Text v="strong" style={styles.label}>{tr('Documents', 'രേഖകൾ')}</Text>
              {result.docsRequired.map((d) => {
                const state = documentState(d, member.documents, today);
                return (
                  <Row key={d} gap={8} style={styles.check}>
                    <Icon name={state === 'held' ? 'checkmark-circle' : state === 'expired' ? 'time' : 'ellipse-outline'} size={18} color={state === 'held' ? COLORS.success : state === 'expired' ? COLORS.danger : COLORS.muted} />
                    <Text style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>
                      {docLabel(d, lang)}
                      {state === 'expired' ? tr(' (expired)', ' (കാലാവധി കഴിഞ്ഞു)') : ''}
                    </Text>
                  </Row>
                );
              })}
            </View>
          )}

          {factors.length > 0 && available && (
            <View>
              <Text v="strong" style={styles.label}>{tr('Why it is placed here', 'ഈ സ്ഥാനത്ത് വരാൻ കാരണം')}</Text>
              {factors.map((f) => (
                <Row key={f.factor} gap={8} style={styles.check}>
                  <Icon name={f.points > 0 ? 'arrow-up' : 'arrow-down'} size={16} color={COLORS.muted} />
                  <Text style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{pick(lang, FACTOR_TEXT[f.factor][f.points > 0 ? 'up' : 'down'])}</Text>
                </Row>
              ))}
              <Text v="small">{tr('This affects the order only. It never changes who is eligible.', 'ഇത് ക്രമത്തെ മാത്രം ബാധിക്കുന്നു, അർഹതയെ അല്ല.')}</Text>
            </View>
          )}

          {scheme.noApplication && <Text style={{ fontSize: 14 }}>{tr('No application needed. Doses are tracked under Health care.', 'അപേക്ഷ വേണ്ട. ഡോസുകൾ ആരോഗ്യ പരിചരണത്തിൽ കാണാം.')}</Text>}
          <Text v="small">
            {tr('Apply at', 'അപേക്ഷിക്കേണ്ടത്')}: {scheme.whereToApply}{'\n'}
            {pick(lang, CATEGORY_TEXT[scheme.category])}, {scheme.level === 'Centre' ? tr('central scheme', 'കേന്ദ്ര പദ്ധതി') : tr('Kerala scheme', 'കേരള പദ്ധതി')}, {tr('rule version', 'ചട്ടം പതിപ്പ്')} {result.ruleVersion}
            {'. '}{scheme.lastChecked ? tr(`Amount checked ${formatDate(scheme.lastChecked)}.`, `തുക പരിശോധിച്ചത് ${formatDate(scheme.lastChecked, 'ml')}.`) : tr('Confirm the amount before applying.', 'അപേക്ഷിക്കും മുമ്പ് തുക ഉറപ്പാക്കുക.')}
          </Text>

          {application ? (
            <Button kind="secondary" label={tr('See application', 'അപേക്ഷ കാണുക')} onPress={onOpenApplications} />
          ) : (
            onStart && outcome === 'eligible' && available && !scheme.noApplication && <Button label={tr('Start application', 'അപേക്ഷ തുടങ്ങുക')} onPress={onStart} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  label: { fontSize: 14, marginBottom: 4 },
  check: { alignItems: 'flex-start', paddingVertical: 3 },
});
