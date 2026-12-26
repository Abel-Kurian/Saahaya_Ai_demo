import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SCHEMES_CATALOG } from '../data/schemesCatalog';
import {
  evaluateMemberAllSchemes,
  findNewlyEligibleAfterRuleUpdate,
} from '../engine/eligibilityEngine';
import { getHybridModelMetadata } from '../engine/mlRanker';
import { COLORS, sharedStyles } from '../theme';
import {
  Application,
  AuditLogEntry,
  EligibilityRule,
  Grievance,
  Household,
  Language,
  Member,
  SchemeAlert,
  UserRole,
  VaccinationRecord,
} from '../types/models';
import { t } from '../utils/i18n';

interface DashboardScreenProps {
  language: Language;
  role: UserRole;
  households: Household[];
  members: Member[];
  rules: EligibilityRule[];
  applications: Application[];
  vaccinations: VaccinationRecord[];
  grievances: Grievance[];
  schemeAlerts: SchemeAlert[];
  auditLog: AuditLogEntry[];
  onPublishRuleUpdate: (updatedRule: EligibilityRule, alert: SchemeAlert | null) => void;
  onAddGrievance: (grievance: Grievance) => void;
  onAdvanceGrievance: (grvId: string) => void;
  onResetDemo: () => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  language,
  role,
  households,
  members,
  rules,
  applications,
  vaccinations,
  grievances,
  schemeAlerts,
  auditLog,
  onPublishRuleUpdate,
  onAddGrievance,
  onAdvanceGrievance,
  onResetDemo,
}) => {
  const [subTab, setSubTab] = useState<'analytics' | 'rules' | 'grievances'>('analytics');
  const mlMeta = useMemo(() => getHybridModelMetadata(), []);

  // Rule editor state
  const [selectedSchemeId, setSelectedSchemeId] = useState<string>('ignoaps');
  const activeRule = useMemo(
    () => rules.find((r) => r.schemeId === selectedSchemeId && r.active) || rules[0],
    [rules, selectedSchemeId]
  );
  const selectedScheme = useMemo(
    () => SCHEMES_CATALOG.find((s) => s.id === selectedSchemeId) || SCHEMES_CATALOG[0],
    [selectedSchemeId]
  );

  const [draftThreshold, setDraftThreshold] = useState<string>(() => {
    const numCond = activeRule?.all.find((c) => typeof c.value === 'number');
    return numCond ? String(numCond.value) : '';
  });
  const [includeMiddleIncome, setIncludeMiddleIncome] = useState<boolean>(false);
  const [ruleActive, setRuleActive] = useState<boolean>(true);
  const [testPreviewText, setTestPreviewText] = useState<string>('');

  // Grievance form state
  const [grvCategory, setGrvCategory] = useState<Grievance['category']>('Delay');
  const [grvText, setGrvText] = useState('');

  // Analytics calculations
  const stats = useMemo(() => {
    let totalEligiblePairs = 0;
    for (const m of members) {
      const hh = households.find((h) => h.id === m.householdId);
      if (!hh) continue;
      const res = evaluateMemberAllSchemes(m, hh, SCHEMES_CATALOG, rules);
      totalEligiblePairs += res.filter((r) => r.outcome === 'eligible').length;
    }
    const appliedOrBeyond = applications.filter((a) => a.status !== 'recommended').length;
    const paidCount = applications.filter((a) => a.status === 'paid').length;
    const overdueVac = vaccinations.filter(
      (v) => v.status === 'Overdue' || v.status === 'Escalated'
    ).length;
    const openGrv = grievances.filter((g) => g.status !== 'Resolved').length;

    return {
      totalEligiblePairs,
      appliedOrBeyond,
      paidCount,
      overdueVac,
      openGrv,
    };
  }, [households, members, rules, applications, vaccinations, grievances]);

  const buildDraftRule = (): EligibilityRule => {
    const numericCondIdx = activeRule.all.findIndex((c) => typeof c.value === 'number');
    const incomeCondIdx = activeRule.all.findIndex((c) => c.field === 'incomeBand');

    const nextAll = activeRule.all.map((cond, idx) => {
      if (idx === numericCondIdx && draftThreshold.trim() !== '') {
        const num = parseInt(draftThreshold, 10);
        if (!Number.isNaN(num)) {
          return {
            ...cond,
            value: num,
            label: `${cond.field} ${cond.op} ${num}`,
          };
        }
      }
      if (idx === incomeCondIdx && Array.isArray(cond.value)) {
        const bands = includeMiddleIncome ? ['BPL', 'LOW', 'MIDDLE'] : ['BPL', 'LOW'];
        return {
          ...cond,
          value: bands,
          label: `Household income is ${bands.join('/')}`,
        };
      }
      return cond;
    });

    return {
      ...activeRule,
      id: `rule_${activeRule.schemeId}_v${activeRule.version + 1}`,
      version: activeRule.version + 1,
      active: ruleActive,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      all: nextAll,
    };
  };

  const handleSelectSchemeForEditor = (schemeId: string) => {
    setSelectedSchemeId(schemeId);
    const r = rules.find((x) => x.schemeId === schemeId && x.active);
    const numCond = r?.all.find((c) => typeof c.value === 'number');
    const incCond = r?.all.find((c) => c.field === 'incomeBand');
    setDraftThreshold(numCond ? String(numCond.value) : '');
    setIncludeMiddleIncome(
      Array.isArray(incCond?.value) ? incCond.value.includes('MIDDLE') : false
    );
    setRuleActive(r?.active ?? true);
    setTestPreviewText('');
  };

  const handleTestRule = () => {
    const candidate = buildDraftRule();
    const newly = findNewlyEligibleAfterRuleUpdate(
      selectedScheme,
      activeRule,
      candidate,
      households,
      members
    );
    const totalNow = members.filter((m) => {
      const hh = households.find((h) => h.id === m.householdId);
      if (!hh) return false;
      return (
        evaluateMemberAllSchemes(m, hh, [selectedScheme], [candidate])[0]?.outcome === 'eligible'
      );
    }).length;

    setTestPreviewText(
      `Preview (v${candidate.version}): ${totalNow} total eligible members (${newly.length} newly matched: ${
        newly.map((n) => n.member.name).join(', ') || 'None'
      }).`
    );
  };

  const handlePublishRule = () => {
    const candidate = buildDraftRule();
    const newly = findNewlyEligibleAfterRuleUpdate(
      selectedScheme,
      activeRule,
      candidate,
      households,
      members
    );
    const alert: SchemeAlert | null = {
      id: `alert_${Date.now()}`,
      schemeId: selectedScheme.id,
      schemeName: selectedScheme.name,
      ruleVersion: candidate.version,
      changeType: 'Rule Updated',
      recheckedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      newlyEligibleCount: newly.length,
      newlyEligibleNames: newly.map((n) => n.member.name),
    };
    onPublishRuleUpdate(candidate, alert);
    setTestPreviewText(
      `✓ Published v${candidate.version} and re-checked all ${households.length} households! ${newly.length} new match alert(s) queued.`
    );
  };

  const handleSubmitGrievance = () => {
    if (!grvText.trim()) return;
    const g: Grievance = {
      id: `grv_${Date.now()}`,
      householdId: households[0]?.id || 'hh_001',
      householdLabel: `${households[0]?.headName || 'Household'} (${households[0]?.ward || 'Ward 4'})`,
      ward: households[0]?.ward || 'Ward 4',
      category: grvCategory,
      text: grvText.trim(),
      status: 'Open',
      assignedTo: 'Panchayat Clerk',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    onAddGrievance(g);
    setGrvText('');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Sub-tabs */}
      <View style={[sharedStyles.row, { flexWrap: 'wrap', marginBottom: 10 }]}>
        {[
          { key: 'analytics', label: 'Ward Analytics' },
          { key: 'rules', label: 'No-Code Rule Editor' },
          { key: 'grievances', label: `Grievances (${stats.openGrv} open)` },
        ].map((tab) => (
          <Pressable
            key={tab.key}
            style={[sharedStyles.pill, subTab === tab.key && sharedStyles.pillActive]}
            onPress={() => setSubTab(tab.key as 'analytics' | 'rules' | 'grievances')}
          >
            <Text style={[sharedStyles.pillText, subTab === tab.key && sharedStyles.pillTextActive]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {subTab === 'analytics' && (
        <>
          <View style={styles.rlsBanner}>
            <Text style={styles.rlsText}>
              RBAC View: {role} • Mulanthuruthy Panchayat (Ward-level aggregates & RLS)
            </Text>
          </View>

          {/* Scheme-Change Alerts */}
          {schemeAlerts.length > 0 && (
            <View style={[sharedStyles.card, { backgroundColor: COLORS.successLight, borderColor: COLORS.success }]}>
              <Text style={[sharedStyles.sectionTitle, { color: COLORS.success, marginBottom: 4 }]}>
                🔔 Latest Scheme-Change Alert
              </Text>
              {schemeAlerts.slice(0, 2).map((a) => (
                <Text key={a.id} style={{ fontSize: 12, color: '#166534', marginBottom: 2 }}>
                  • {a.schemeName} (Rule v{a.ruleVersion}): {a.newlyEligibleCount} newly eligible (
                  {a.newlyEligibleNames.join(', ') || 'No new members'})
                </Text>
              ))}
            </View>
          )}

          {/* KPI Grid */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiValue}>{households.length}</Text>
              <Text style={styles.kpiLabel}>Households ({members.length} members)</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={[styles.kpiValue, { color: COLORS.primary }]}>{stats.totalEligiblePairs}</Text>
              <Text style={styles.kpiLabel}>Eligible Matches</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={[styles.kpiValue, { color: COLORS.info }]}>{stats.appliedOrBeyond}</Text>
              <Text style={styles.kpiLabel}>Tracked Apps ({stats.paidCount} paid)</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={[styles.kpiValue, { color: COLORS.danger }]}>{stats.overdueVac}</Text>
              <Text style={styles.kpiLabel}>Overdue / Escalated Vaccines</Text>
            </View>
          </View>

          {/* Scheme Uptake Gap Bar */}
          <View style={sharedStyles.card}>
            <Text style={sharedStyles.sectionTitle}>Scheme Uptake Gap (Eligible vs Applied vs Paid)</Text>
            {[
              { label: 'Eligible Matches Detected', val: stats.totalEligiblePairs, color: COLORS.primary },
              { label: 'Applications Submitted', val: stats.appliedOrBeyond, color: COLORS.info },
              { label: 'Benefits Paid', val: stats.paidCount, color: COLORS.success },
            ].map((row) => {
              const pct = Math.min(100, Math.round((row.val / Math.max(1, stats.totalEligiblePairs)) * 100));
              return (
                <View key={row.label} style={{ marginBottom: 10 }}>
                  <View style={sharedStyles.rowBetween}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.text }}>{row.label}</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: row.color }}>{row.val}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: row.color }]} />
                  </View>
                </View>
              );
            })}
          </View>

          {/* Ward Breakdown */}
          <View style={sharedStyles.card}>
            <Text style={sharedStyles.sectionTitle}>Ward Coverage & ASHA Workload</Text>
            {['Ward 4', 'Ward 5'].map((wardName) => {
              const wHh = households.filter((h) => h.ward === wardName).length;
              const wVac = vaccinations.filter((v) => v.ward === wardName && v.status !== 'Given').length;
              const wGrv = grievances.filter((g) => g.ward === wardName && g.status !== 'Resolved').length;
              return (
                <View key={wardName} style={styles.wardRow}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.text }}>{wardName}</Text>
                  <Text style={{ fontSize: 12, color: COLORS.textMuted }}>
                    {wHh} Households • {wVac} Pending Vaccines • {wGrv} Open Grievances
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Hybrid ML Ranker Model Card */}
          <View style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <Text style={sharedStyles.sectionTitle}>{mlMeta.modelName}</Text>
              <View style={[sharedStyles.badge, { backgroundColor: COLORS.infoLight }]}>
                <Text style={[sharedStyles.badgeText, { color: COLORS.info }]}>
                  {mlMeta.featureCount} FEATURES
                </Text>
              </View>
            </View>
            <Text style={sharedStyles.subtitle}>
              Stage 1 Rules filter eligibility; Stage 2 Ensemble ({mlMeta.metrics.trainSamples} train / {mlMeta.metrics.testSamples} test) ranks priority.
            </Text>
            <View style={{ marginTop: 8 }}>
              {[
                { label: 'Rules-Only Baseline', m: mlMeta.metrics.rulesBaseline, hi: false },
                { label: 'Random Forest (20 trees)', m: mlMeta.metrics.randomForest, hi: false },
                { label: 'Gradient Boosting (30 trees)', m: mlMeta.metrics.gradientBoosting, hi: false },
                { label: 'Neural Network (MLP-16)', m: mlMeta.metrics.neuralNetwork, hi: false },
                { label: 'Hybrid Ensemble (RF+GB+NN)', m: mlMeta.metrics.hybridEnsemble, hi: true },
              ].map((row) => (
                <View
                  key={row.label}
                  style={[
                    styles.wardRow,
                    sharedStyles.rowBetween,
                    row.hi && { backgroundColor: COLORS.primaryLight, paddingHorizontal: 6, borderRadius: 6 },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: row.hi ? '800' : '600', color: COLORS.text }}>
                    {row.label}
                  </Text>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: row.hi ? COLORS.primaryDark : COLORS.textMuted }}>
                    Acc {row.m.accuracy}% • F1 {row.m.f1}% • AUC {row.m.rocAuc}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <Pressable style={[sharedStyles.secondaryBtn, { marginTop: 4 }]} onPress={onResetDemo}>
            <Text style={sharedStyles.secondaryBtnText}>↺ Reset Demo Data to Initial Seed</Text>
          </Pressable>
        </>
      )}

      {subTab === 'rules' && (
        <>
          <View style={[sharedStyles.card, { backgroundColor: COLORS.infoLight, borderColor: COLORS.info }]}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#1E3A8A' }}>
              No-Code Rule Editor (Role: {role})
            </Text>
            <Text style={{ fontSize: 11, color: '#1E3A8A', marginTop: 2 }}>
              Officials edit versioned scheme conditions without code. Publishing re-checks all households automatically!
            </Text>
          </View>

          <Text style={styles.fieldLabel}>Choose Scheme to Edit Rule</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {SCHEMES_CATALOG.map((s) => (
              <Pressable
                key={s.id}
                style={[sharedStyles.pill, selectedSchemeId === s.id && sharedStyles.pillActive]}
                onPress={() => handleSelectSchemeForEditor(s.id)}
              >
                <Text
                  style={[
                    sharedStyles.pillText,
                    selectedSchemeId === s.id && sharedStyles.pillTextActive,
                  ]}
                >
                  {s.name.split('(')[0].trim()}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <Text style={sharedStyles.sectionTitle}>{selectedScheme.name}</Text>
              <View style={[sharedStyles.badge, { backgroundColor: COLORS.primaryLight }]}>
                <Text style={[sharedStyles.badgeText, { color: COLORS.primaryDark }]}>
                  v{activeRule.version}
                </Text>
              </View>
            </View>

            <View style={[sharedStyles.rowBetween, { marginTop: 6 }]}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.text }}>Rule Active</Text>
              <Switch value={ruleActive} onValueChange={setRuleActive} />
            </View>

            {activeRule.all.some((c) => typeof c.value === 'number') && (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.fieldLabel}>
                  Numeric Threshold ({activeRule.all.find((c) => typeof c.value === 'number')?.field}{' '}
                  {activeRule.all.find((c) => typeof c.value === 'number')?.op})
                </Text>
                <TextInput
                  style={sharedStyles.input}
                  keyboardType="numeric"
                  placeholder="Enter new threshold (e.g. 55)"
                  value={draftThreshold}
                  onChangeText={setDraftThreshold}
                />
              </View>
            )}

            {activeRule.all.some((c) => c.field === 'incomeBand') && (
              <View style={[sharedStyles.rowBetween, { marginTop: 8 }]}>
                <Text style={{ fontSize: 12, color: COLORS.text }}>
                  Expand Income Band to include MIDDLE?
                </Text>
                <Switch value={includeMiddleIncome} onValueChange={setIncludeMiddleIncome} />
              </View>
            )}

            <Text style={styles.fieldLabel}>Versioned Rule JSON Preview</Text>
            <View style={styles.jsonBox}>
              <Text style={styles.jsonText}>
                {JSON.stringify(
                  {
                    scheme: selectedScheme.id,
                    version: activeRule.version,
                    all: buildDraftRule().all.map((c) => ({
                      field: c.field,
                      op: c.op,
                      value: c.value,
                    })),
                    docs: activeRule.docs,
                  },
                  null,
                  2
                )}
              </Text>
            </View>

            {!!testPreviewText && (
              <View style={styles.previewBox}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.primaryDark }}>
                  {testPreviewText}
                </Text>
              </View>
            )}

            <View style={[sharedStyles.row, { gap: 8, marginTop: 12 }]}>
              <Pressable style={[sharedStyles.secondaryBtn, { flex: 1 }]} onPress={handleTestRule}>
                <Text style={sharedStyles.secondaryBtnText}>{t(language, 'testRule')}</Text>
              </Pressable>
              <Pressable style={[sharedStyles.primaryBtn, { flex: 1 }]} onPress={handlePublishRule}>
                <Text style={sharedStyles.primaryBtnText}>{t(language, 'publishRule')}</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}

      {subTab === 'grievances' && (
        <>
          <View style={sharedStyles.card}>
            <Text style={sharedStyles.sectionTitle}>Log Citizen Grievance / Feedback</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap', marginBottom: 6 }]}>
              {(['Delay', 'Missing Benefit', 'Wrong Data', 'Rejected Application'] as Grievance['category'][]).map(
                (cat) => (
                  <Pressable
                    key={cat}
                    style={[sharedStyles.pill, grvCategory === cat && sharedStyles.pillActive]}
                    onPress={() => setGrvCategory(cat)}
                  >
                    <Text style={[sharedStyles.pillText, grvCategory === cat && sharedStyles.pillTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                )
              )}
            </View>
            <TextInput
              style={sharedStyles.input}
              placeholder="Describe complaint..."
              value={grvText}
              onChangeText={setGrvText}
            />
            <Pressable
              style={[sharedStyles.primaryBtn, { marginTop: 8 }]}
              onPress={handleSubmitGrievance}
            >
              <Text style={sharedStyles.primaryBtnText}>Submit Ticket</Text>
            </Pressable>
          </View>

          <Text style={sharedStyles.sectionTitle}>Grievance Tickets ({grievances.length})</Text>
          {grievances.map((g) => (
            <View key={g.id} style={sharedStyles.card}>
              <View style={sharedStyles.rowBetween}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.text }}>{g.category}</Text>
                <View
                  style={[
                    sharedStyles.badge,
                    {
                      backgroundColor:
                        g.status === 'Resolved'
                          ? COLORS.successLight
                          : g.status === 'Assigned'
                          ? COLORS.infoLight
                          : COLORS.warningLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      sharedStyles.badgeText,
                      {
                        color:
                          g.status === 'Resolved'
                            ? COLORS.success
                            : g.status === 'Assigned'
                            ? COLORS.info
                            : COLORS.warning,
                      },
                    ]}
                  >
                    {g.status.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text style={sharedStyles.subtitle}>
                {g.householdLabel} • Assigned: {g.assignedTo}
              </Text>
              <Text style={{ fontSize: 13, color: COLORS.text, marginTop: 6 }}>{g.text}</Text>
              {g.status !== 'Resolved' && (
                <Pressable
                  style={[sharedStyles.secondaryBtn, { marginTop: 8 }]}
                  onPress={() => onAdvanceGrievance(g.id)}
                >
                  <Text style={sharedStyles.secondaryBtnText}>
                    Advance → {g.status === 'Open' ? 'ASSIGNED' : 'RESOLVED'}
                  </Text>
                </Pressable>
              )}
            </View>
          ))}

          <Text style={[sharedStyles.sectionTitle, { marginTop: 8 }]}>Security Audit Log</Text>
          {auditLog.slice(0, 6).map((a) => (
            <View key={a.id} style={[sharedStyles.card, { padding: 10 }]}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text }}>
                [{a.actorRole}] {a.action}
              </Text>
              <Text style={{ fontSize: 11, color: COLORS.textMuted }}>{a.details}</Text>
              <Text style={{ fontSize: 10, color: COLORS.textLight, marginTop: 2 }}>{a.timestamp}</Text>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 14, paddingBottom: 32 },
  rlsBanner: {
    backgroundColor: COLORS.primaryLight,
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  rlsText: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  kpiCard: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiValue: { fontSize: 22, fontWeight: '800', color: COLORS.text },
  kpiLabel: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  barTrack: {
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 999,
    marginTop: 4,
    overflow: 'hidden',
  },
  barFill: { height: 8, borderRadius: 999 },
  wardRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginTop: 8,
    marginBottom: 4,
  },
  jsonBox: {
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  jsonText: {
    fontSize: 11,
    color: '#A7F3D0',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
  },
  previewBox: {
    backgroundColor: COLORS.primaryLight,
    padding: 10,
    borderRadius: 8,
    marginTop: 10,
  },
});
