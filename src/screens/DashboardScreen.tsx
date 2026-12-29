import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Banner, Button, Card, PageHeader, Row, Screen, Section, Stat, Stats, Text } from '../components/ui';
import { buildReport } from '../engine/analytics';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { useLanguage } from '../utils/i18n';

const SERIES = { paid: COLORS.brand, applied: '#6FB0A6', eligible: '#D6E3E0' };

export function DashboardScreen() {
  const { data, today } = useStore();
  const { lang, tr } = useLanguage();
  const [all, setAll] = useState(false);
  const report = useMemo(() => buildReport(data, today), [data, today]);
  const uptake = all ? report.uptake : report.uptake.slice(0, 8);
  const widest = Math.max(1, ...report.uptake.map((u) => u.eligible));
  const latest = data.schemeAlerts[0];
  const places = Array.from(new Set(data.households.map((h) => h.panchayat))).join(', ');

  return (
    <Screen>
      <PageHeader title={tr('Overview', 'അവലോകനം')} subtitle={`${places ? `${places}. ` : ''}${tr('Totals only, no names.', 'ആകെ കണക്കുകൾ മാത്രം, പേരുകളില്ല.')}`} />
      <Stats>
        <Stat label={tr('Households', 'കുടുംബങ്ങൾ')} value={report.households} note={tr(`${report.members} people`, `${report.members} പേർ`)} />
        <Stat label={tr('Care 3 or more days late', '3 ദിവസത്തിലേറെ വൈകിയവ')} value={report.overdue} tone={report.escalated > 0 ? 'danger' : undefined} note={tr(`${report.escalated} over a week`, `${report.escalated} ഒരാഴ്ചയിലേറെ`)} />
        <Stat label={tr('Applications stuck', 'നിശ്ചലമായ അപേക്ഷകൾ')} value={report.stuckApplications} note={tr('30 days without change', '30 ദിവസമായി മാറ്റമില്ല')} />
        <Stat label={tr('Open grievances', 'തീർപ്പാകാത്ത പരാതികൾ')} value={report.openGrievances} note={report.openGrievances ? tr(`Oldest: ${report.oldestGrievanceDays} days`, `പഴയത്: ${report.oldestGrievanceDays} ദിവസം`) : undefined} />
      </Stats>

      {latest && (
        <Banner tone="brand">
          {tr(
            `${data.schemes.find((s) => s.id === latest.schemeId)?.name}, version ${latest.ruleVersion}: ${latest.newlyEligible.length} newly eligible, ${latest.noLongerEligibleCount} no longer eligible.`,
            `${data.schemes.find((s) => s.id === latest.schemeId)?.nameMl}, പതിപ്പ് ${latest.ruleVersion}: ${latest.newlyEligible.length} പുതുതായി അർഹർ, ${latest.noLongerEligibleCount} അർഹത നഷ്ടപ്പെട്ടവർ.`
          )}
        </Banner>
      )}

      <Section title={tr('Where schemes are not reaching people', 'പദ്ധതികൾ എത്താത്തത് എവിടെ')} note={tr('Largest gap first. A person can match more than one pension.', 'ഏറ്റവും വലിയ വിടവ് ആദ്യം. ഒരാൾക്ക് ഒന്നിലധികം പെൻഷൻ പൊരുത്തപ്പെടാം.')}>
        <Card>
          <Row wrap gap={16} style={{ marginBottom: 12 }}>
            {([['paid', tr('Paid', 'തുക ലഭിച്ചു')], ['applied', tr('Applied, not yet paid', 'അപേക്ഷിച്ചു')], ['eligible', tr('Eligible, not applied', 'അർഹർ, അപേക്ഷിച്ചിട്ടില്ല')]] as const).map(([k, label]) => (
              <Row key={k} gap={6}>
                <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SERIES[k] }} />
                <Text v="small">{label}</Text>
              </Row>
            ))}
          </Row>
          {uptake.map((u) => {
            const parts = [
              { key: 'paid' as const, n: u.paid, fg: '#FFFFFF' },
              { key: 'applied' as const, n: Math.max(0, u.applied - u.paid), fg: COLORS.ink },
              { key: 'eligible' as const, n: Math.max(0, u.eligible - u.applied), fg: COLORS.ink },
            ].filter((p) => p.n > 0);
            const name = lang === 'ml' ? u.scheme.nameMl : u.scheme.name;
            return (
              <View key={u.scheme.id} style={styles.uptake} accessible accessibilityLabel={tr(`${name}: ${u.eligible} eligible, ${u.applied} applied, ${u.paid} paid`, `${name}: അർഹർ ${u.eligible}, അപേക്ഷിച്ചവർ ${u.applied}, തുക ലഭിച്ചവർ ${u.paid}`)}>
                <Text style={{ fontSize: 14, lineHeight: 20 }} color={COLORS.ink}>{name}</Text>
                <View style={{ flexDirection: 'row', gap: 2, width: `${Math.max(8, (u.eligible / widest) * 100)}%` }}>
                  {parts.map((p) => (
                    <View key={p.key} style={[styles.segment, { flex: p.n, backgroundColor: SERIES[p.key] }]}>
                      <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: '600' }} color={p.fg}>{p.n}</Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
          {report.uptake.length > 8 && <Button kind="quiet" label={all ? tr('Show fewer', 'കുറച്ച് കാണിക്കുക') : tr(`Show all ${report.uptake.length} schemes`, `എല്ലാ ${report.uptake.length} പദ്ധതികളും`)} onPress={() => setAll(!all)} />}
        </Card>
      </Section>

      <Section title={tr('Wards', 'വാർഡുകൾ')}>
        {report.wards.map((w) => (
          <Card key={w.ward}>
            <Text v="heading">{w.ward}</Text>
            <Text v="small" style={{ fontSize: 14, marginBottom: 10 }}>{tr(`${w.households} households, ${w.members} people`, `${w.households} കുടുംബങ്ങൾ, ${w.members} പേർ`)}</Text>
            <Row wrap gap={0}>
              {(
                [
                  [tr('Vaccine doses given on schedule, under 5', 'അഞ്ചിൽ താഴെ: നൽകിയ ഡോസുകൾ'), w.dosesGivenPct === null ? '–' : `${w.dosesGivenPct}%`],
                  [tr('Field officer’s open care tasks', 'ഫീൽഡ് ഓഫീസറുടെ ബാക്കി ജോലികൾ'), w.openTasks],
                  [tr('Care that is late', 'വൈകിയ പരിചരണം'), w.overdue],
                  [tr('Open grievances', 'പരാതികൾ'), w.openGrievances],
                ] as [string, string | number][]
              ).map(([label, value]) => (
                <View key={label} style={styles.wardFact}>
                  <Text v="strong" style={{ fontSize: 18, lineHeight: 26 }}>{value}</Text>
                  <Text v="small">{label}</Text>
                </View>
              ))}
            </Row>
          </Card>
        ))}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  uptake: { paddingVertical: 8, gap: 4 },
  segment: { minWidth: 22, height: 22, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  wardFact: { flexGrow: 1, flexBasis: 150, paddingRight: 16, paddingVertical: 6 },
});
