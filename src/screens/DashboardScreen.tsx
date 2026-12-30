import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Banner, Button, Card, Fold, Hero, HeroRow, PageHeader, Row, Screen, Section, Text } from '../components/ui';
import { buildReport } from '../engine/analytics';
import { useStore } from '../store/AppStore';
import type { WardTotal } from '../sync/sync';
import { COLORS } from '../theme';
import { useLanguage } from '../utils/i18n';

const SERIES = { paid: COLORS.brand, applied: '#6FB0A6', eligible: '#D6E3E0' };

export function DashboardScreen({ onOpenGrievances }: { onOpenGrievances?: () => void }) {
  const { data, today } = useStore();
  const { lang, tr } = useLanguage();
  const [all, setAll] = useState(false);
  const server = data.server;
  // Staff who see totals are not sent the facts needed to match schemes, so with a server that part is left out.
  const report = useMemo(() => buildReport(server ? { ...data, schemes: [] } : data, today), [data, server, today]);
  if (server && data.session?.role === 'ADMIN') return <WardTotals wards={server.wardTotals ?? []} onOpenGrievances={onOpenGrievances} />;
  const uptake = all ? report.uptake : report.uptake.slice(0, 4);
  const widest = Math.max(1, ...report.uptake.map((u) => u.eligible));
  const latest = data.schemeAlerts[0];
  const places = Array.from(new Set(data.households.map((h) => h.panchayat))).join(', ');

  return (
    <Screen narrow>
      <PageHeader title={tr('Overview', 'അവലോകനം')} subtitle={`${places ? `${places}. ` : ''}${tr('Totals only, no names.', 'ആകെ കണക്കുകൾ മാത്രം, പേരുകളില്ല.')}`} />
      <Hero
        title={tr('Needs attention', 'ശ്രദ്ധ വേണ്ടവ')}
        label={tr(`${report.households} families, ${report.members} people`, `${report.households} കുടുംബങ്ങൾ, ${report.members} പേർ`)}
      >
        <View style={{ marginTop: 12 }}>
          <HeroRow icon="medkit-outline" text={tr(`Care 3 or more days late. ${report.escalated} over a week`, `3 ദിവസത്തിലേറെ വൈകിയ പരിചരണം. ഒരാഴ്ചയിലേറെ: ${report.escalated}`)} end={String(report.overdue)} />
          {!server && <HeroRow icon="hourglass-outline" text={tr('Applications with no change for 30 days', '30 ദിവസമായി മാറ്റമില്ലാത്ത അപേക്ഷകൾ')} end={String(report.stuckApplications)} />}
          {!server && <HeroRow icon="flag-outline" text={report.openGrievances ? tr(`Open grievances. Oldest: ${report.oldestGrievanceDays} days`, `തീർപ്പാകാത്ത പരാതികൾ. പഴയത്: ${report.oldestGrievanceDays} ദിവസം`) : tr('Open grievances', 'തീർപ്പാകാത്ത പരാതികൾ')} end={String(report.openGrievances)} onPress={onOpenGrievances} />}
        </View>
      </Hero>

      {latest && (
        <Banner tone="brand">
          {tr(
            `${data.schemes.find((s) => s.id === latest.schemeId)?.name}, version ${latest.ruleVersion}: ${latest.newlyEligible.length} newly eligible, ${latest.noLongerEligibleCount} no longer eligible.`,
            `${data.schemes.find((s) => s.id === latest.schemeId)?.nameMl}, പതിപ്പ് ${latest.ruleVersion}: ${latest.newlyEligible.length} പുതുതായി അർഹർ, ${latest.noLongerEligibleCount} അർഹത നഷ്ടപ്പെട്ടവർ.`
          )}
        </Banner>
      )}

      {!server && <Section title={tr('People still to reach', 'ഇനിയും എത്താനുള്ളവർ')} note={tr('Who meets the rules, by scheme. A person can match more than one pension.', 'ചട്ടം പാലിക്കുന്നവർ, പദ്ധതി തിരിച്ച്. ഒരാൾക്ക് ഒന്നിലധികം പെൻഷൻ പൊരുത്തപ്പെടാം.')}>
        <Card>
          <Row wrap gap={14} style={{ marginBottom: 8 }}>
            {([['paid', tr('Paid', 'തുക ലഭിച്ചു')], ['applied', tr('Applied', 'അപേക്ഷിച്ചു')], ['eligible', tr('Not applied', 'അപേക്ഷിച്ചിട്ടില്ല')]] as const).map(([k, label]) => (
              <Row key={k} gap={6}>
                <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SERIES[k] }} />
                <Text v="small">{label}</Text>
              </Row>
            ))}
          </Row>
          {uptake.map((u) => {
            const parts = [
              { key: 'paid' as const, n: u.paid },
              { key: 'applied' as const, n: Math.max(0, u.applied - u.paid) },
              { key: 'eligible' as const, n: Math.max(0, u.eligible - u.applied) },
            ].filter((p) => p.n > 0);
            const gap = Math.max(0, u.eligible - u.applied);
            const name = lang === 'ml' ? u.scheme.nameMl : u.scheme.name;
            return (
              <View key={u.scheme.id} style={styles.uptake} accessible accessibilityLabel={tr(`${name}: ${u.eligible} eligible, ${u.applied} applied, ${u.paid} paid`, `${name}: അർഹർ ${u.eligible}, അപേക്ഷിച്ചവർ ${u.applied}, തുക ലഭിച്ചവർ ${u.paid}`)}>
                <Text style={{ fontSize: 15, lineHeight: 22 }} color={COLORS.ink}>{name}</Text>
                <Text v="small">{tr(`${gap} not applied, ${Math.max(0, u.applied - u.paid)} applied, ${u.paid} paid`, `അപേക്ഷിച്ചിട്ടില്ല ${gap}, അപേക്ഷിച്ചു ${Math.max(0, u.applied - u.paid)}, തുക ലഭിച്ചു ${u.paid}`)}</Text>
                <View style={{ flexDirection: 'row', gap: 2, width: `${Math.max(8, (u.eligible / widest) * 100)}%` }}>
                  {parts.map((p) => (
                    <View key={p.key} style={[styles.segment, { flex: p.n, backgroundColor: SERIES[p.key] }]} />
                  ))}
                </View>
              </View>
            );
          })}
          {report.uptake.length > 4 && <Button kind="quiet" label={all ? tr('Show fewer', 'കുറച്ച് കാണിക്കുക') : tr(`Show all ${report.uptake.length} schemes`, `എല്ലാ ${report.uptake.length} പദ്ധതികളും`)} onPress={() => setAll(!all)} />}
        </Card>
      </Section>}

      <Section title={tr('Wards', 'വാർഡുകൾ')}>
        <Card flush>
        {report.wards.map((w, i) => (
          <Fold key={w.ward} first={i === 0} title={w.ward} note={tr(`${w.households} households, ${w.members} people`, `${w.households} കുടുംബങ്ങൾ, ${w.members} പേർ`)} badge={w.overdue > 0 && <Badge tone="warning" label={tr(`${w.overdue} late`, `${w.overdue} വൈകി`)} />}>
            <Row wrap gap={0} style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              {(
                [
                  [tr('Vaccine doses given on schedule, under 5', 'അഞ്ചിൽ താഴെ: നൽകിയ ഡോസുകൾ'), w.dosesGivenPct === null ? '–' : `${w.dosesGivenPct}%`],
                  [tr('Field officer’s open care tasks', 'ഫീൽഡ് ഓഫീസറുടെ ബാക്കി ജോലികൾ'), w.openTasks],
                  [tr('Care that is late', 'വൈകിയ പരിചരണം'), w.overdue],
                  [tr('Open grievances', 'പരാതികൾ'), server ? server.wardTotals?.find((x) => x.ward === w.ward)?.openGrievances ?? 0 : w.openGrievances],
                ] as [string, string | number][]
              ).map(([label, value]) => (
                <View key={label} style={styles.wardFact}>
                  <Text v="strong" style={{ fontSize: 18, lineHeight: 26 }}>{value}</Text>
                  <Text v="small">{label}</Text>
                </View>
              ))}
            </Row>
          </Fold>
        ))}
        </Card>
      </Section>
    </Screen>
  );
}

/** The server counts these. No family record reaches the panchayat's device. */
function WardTotals({ wards, onOpenGrievances }: { wards: WardTotal[]; onOpenGrievances?: () => void }) {
  const { tr } = useLanguage();
  const sum = (k: 'families' | 'people' | 'openApplications' | 'openGrievances') => String(wards.reduce((n, w) => n + w[k], 0));
  return (
    <Screen narrow>
      <PageHeader title={tr('Overview', 'അവലോകനം')} subtitle={tr('Totals only, no names.', 'ആകെ കണക്കുകൾ മാത്രം, പേരുകളില്ല.')} />
      <Hero title={tr('Needs attention', 'ശ്രദ്ധ വേണ്ടവ')} label={tr(`${sum('families')} families, ${sum('people')} people`, `${sum('families')} കുടുംബങ്ങൾ, ${sum('people')} പേർ`)}>
        <View style={{ marginTop: 12 }}>
          <HeroRow icon="flag-outline" text={tr('Open grievances', 'തീർപ്പാകാത്ത പരാതികൾ')} end={sum('openGrievances')} onPress={onOpenGrievances} />
          <HeroRow icon="hourglass-outline" text={tr('Applications not yet paid', 'തുക ലഭിക്കാത്ത അപേക്ഷകൾ')} end={sum('openApplications')} />
        </View>
      </Hero>
      <Section title={tr('Wards', 'വാർഡുകൾ')}>
        <Card flush>
          {wards.map((w, i) => (
            <View key={w.ward} style={{ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line }}>
              <Text v="strong">{w.ward}</Text>
              <Text v="small">{tr(`${w.families} households, ${w.people} people`, `${w.families} കുടുംബങ്ങൾ, ${w.people} പേർ`)}</Text>
              <Text v="small">{tr(`Applications not yet paid: ${w.openApplications}. Open grievances: ${w.openGrievances}`, `തുക ലഭിക്കാത്ത അപേക്ഷകൾ ${w.openApplications}, പരാതികൾ ${w.openGrievances}`)}</Text>
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  uptake: { paddingVertical: 10, gap: 4 },
  segment: { height: 8, borderRadius: 4 },
  wardFact: { flexGrow: 1, flexBasis: 150, paddingRight: 16, paddingVertical: 6 },
});
