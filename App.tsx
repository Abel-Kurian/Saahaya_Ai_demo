import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { OcrSampleDocument } from './src/data/seedData';
import { ApplicationsScreen } from './src/screens/ApplicationsScreen';
import { CareScreen } from './src/screens/CareScreen';
import { ChatbotScreen } from './src/screens/ChatbotScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { HouseholdsScreen } from './src/screens/HouseholdsScreen';
import {
  AppPersistedState,
  createInitialState,
  loadPersistedState,
  resetPersistedState,
  savePersistedState,
} from './src/storage/offlineStore';
import { COLORS } from './src/theme';
import {
  Application,
  ApplicationStatus,
  EligibilityResult,
  EligibilityRule,
  Grievance,
  Household,
  Member,
  ReminderLog,
  SchemeAlert,
  UserRole,
} from './src/types/models';
import { t } from './src/utils/i18n';

type TabKey = 'households' | 'track' | 'care' | 'chat' | 'ward';

const ROLES: UserRole[] = ['ASHA', 'HI', 'ADMIN', 'CITIZEN'];
const APP_STAGES: ApplicationStatus[] = ['recommended', 'applied', 'verified', 'sanctioned', 'paid'];

export default function App() {
  const [state, setState] = useState<AppPersistedState>(createInitialState);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('households');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('mem_001');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    loadPersistedState().then((restored) => {
      setState(restored);
      if (restored.members[0]) setSelectedMemberId(restored.members[0].id);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) {
      savePersistedState(state);
    }
  }, [state, loaded]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const cycleRole = () => {
    const idx = ROLES.indexOf(state.role);
    const nextRole = ROLES[(idx + 1) % ROLES.length];
    setState((prev) => ({ ...prev, role: nextRole }));
    showToast(`Switched RBAC Role → ${nextRole}`);
  };

  const toggleLanguage = () => {
    setState((prev) => ({ ...prev, language: prev.language === 'en' ? 'ml' : 'en' }));
  };

  const toggleOnline = () => {
    setState((prev) => {
      const nextOnline = !prev.isOnline;
      return {
        ...prev,
        isOnline: nextOnline,
      };
    });
  };

  const handleSyncOutbox = () => {
    if (!state.isOnline) {
      showToast('Cannot sync while Offline. Switch to Online first.');
      return;
    }
    const count = state.outbox.length;
    if (count === 0) {
      showToast('Outbox is empty — all records are synced.');
      return;
    }
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      households: prev.households.map((h) => ({ ...h, syncStatus: 'synced' })),
      outbox: [],
      auditLog: [
        {
          id: `aud_${Date.now()}`,
          actorRole: prev.role,
          action: 'OUTBOX_BATCH_SYNC',
          details: `Idempotent batch sync completed for ${count} queued operation(s).`,
          timestamp: nowIso,
        },
        ...prev.auditLog,
      ],
    }));
    showToast(`✓ Synced ${count} outbox item(s) to server.`);
  };

  const handleRegisterHousehold = (household: Household, member: Member) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      households: [household, ...prev.households],
      members: [member, ...prev.members],
      outbox: prev.isOnline
        ? prev.outbox
        : [
            {
              id: `ob_${Date.now()}`,
              entityType: 'household',
              entityId: household.id,
              action: 'UPSERT',
              summary: `Register ${household.headName} (${household.ward})`,
              createdAt: nowIso,
            },
            ...prev.outbox,
          ],
      auditLog: [
        {
          id: `aud_${Date.now()}`,
          actorRole: prev.role,
          action: prev.isOnline ? 'HOUSEHOLD_REGISTERED' : 'OFFLINE_OUTBOX_QUEUED',
          details: `Registered ${household.headName} & member ${member.name}.`,
          timestamp: nowIso,
        },
        ...prev.auditLog,
      ],
    }));
    showToast(
      state.isOnline
        ? `Registered & synced ${household.headName}`
        : `Saved ${household.headName} offline (queued in Outbox)`
    );
  };

  const handleAddMemberToHousehold = (member: Member) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      members: [...prev.members, member],
      outbox: prev.isOnline
        ? prev.outbox
        : [
            {
              id: `ob_${Date.now()}`,
              entityType: 'member',
              entityId: member.id,
              action: 'UPSERT',
              summary: `Add member ${member.name}`,
              createdAt: nowIso,
            },
            ...prev.outbox,
          ],
    }));
    showToast(`Added ${member.name}`);
  };

  const handleStartApplication = (member: Member, result: EligibilityResult) => {
    const exists = state.applications.some(
      (a) => a.memberId === member.id && a.schemeId === result.scheme.id
    );
    if (exists) {
      setActiveTab('track');
      showToast(`${result.scheme.name} is already tracked for ${member.name}.`);
      return;
    }
    const newApp: Application = {
      id: `app_${Date.now()}`,
      memberId: member.id,
      householdId: member.householdId,
      memberName: member.name,
      schemeId: result.scheme.id,
      schemeName: result.scheme.name,
      status: 'applied',
      appliedOn: new Date().toISOString().slice(0, 10),
      ocrVerifiedDocs: result.docsHeld,
      stuckReason:
        result.docsHeld.length < result.docsRequired.length
          ? `Missing: ${result.docsRequired
              .filter((d) => !result.docsHeld.includes(d))
              .slice(0, 2)
              .join(', ')}`
          : undefined,
    };
    setState((prev) => ({
      ...prev,
      applications: [newApp, ...prev.applications],
    }));
    setActiveTab('track');
    showToast(`Started application for ${result.scheme.name}`);
  };

  const handleAdvanceApplication = (appId: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      applications: prev.applications.map((a) => {
        if (a.id !== appId) return a;
        const idx = APP_STAGES.indexOf(a.status);
        const nextStatus = APP_STAGES[Math.min(APP_STAGES.length - 1, idx + 1)];
        return {
          ...a,
          status: nextStatus,
          verifiedOn: nextStatus === 'verified' ? today : a.verifiedOn,
          sanctionedOn: nextStatus === 'sanctioned' ? today : a.sanctionedOn,
          paidOn: nextStatus === 'paid' ? today : a.paidOn,
          renewOn: nextStatus === 'paid' ? '2027-12-14' : a.renewOn,
          stuckReason: undefined,
        };
      }),
    }));
    showToast('Application status advanced!');
  };

  const handleConfirmOcr = (
    memberId: string,
    docType: string,
    fields: OcrSampleDocument['extractedFields']
  ) => {
    const targetMember = state.members.find((m) => m.id === memberId);
    if (!targetMember) return;

    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== memberId) return m;
        const held = Array.from(new Set([...m.heldDocuments, docType]));
        return {
          ...m,
          heldDocuments: held,
          disabilityPct: fields.disabilityPct ?? m.disabilityPct,
          aadhaarLast4: fields.aadhaarLast4 ?? m.aadhaarLast4,
        };
      }),
      households: prev.households.map((h) => {
        if (h.id !== targetMember.householdId) return h;
        return {
          ...h,
          rationCardType: fields.rationCardType ?? h.rationCardType,
          incomeBand: fields.incomeBand ?? h.incomeBand,
        };
      }),
      applications: prev.applications.map((a) => {
        if (a.memberId !== memberId) return a;
        return {
          ...a,
          ocrVerifiedDocs: Array.from(new Set([...a.ocrVerifiedDocs, docType])),
          stuckReason: undefined,
        };
      }),
      auditLog: [
        {
          id: `aud_${Date.now()}`,
          actorRole: prev.role,
          action: 'OCR_CONFIRMED',
          details: `ASHA confirmed ${docType} OCR extraction for ${targetMember.name}.`,
          timestamp: new Date().toISOString(),
        },
        ...prev.auditLog,
      ],
    }));
    showToast(`OCR confirmed & auto-filled for ${targetMember.name}`);
  };

  const handleMarkVaccineGiven = (vacId: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      vaccinations: prev.vaccinations.map((v) =>
        v.id === vacId ? { ...v, status: 'Given', givenOn: today, escalationLevel: 0 } : v
      ),
      reminders: prev.reminders.map((r) =>
        r.targetId === vacId ? { ...r, status: 'Closed' } : r
      ),
      outbox: prev.isOnline
        ? prev.outbox
        : [
            {
              id: `ob_${Date.now()}`,
              entityType: 'vaccine',
              entityId: vacId,
              action: 'MARK_GIVEN',
              summary: `Marked vaccine ${vacId} given`,
              createdAt: new Date().toISOString(),
            },
            ...prev.outbox,
          ],
    }));
    showToast('✓ Vaccine marked Given; reminders closed!');
  };

  const handleSimulateDailyScheduler = () => {
    const newReminders: ReminderLog[] = [];
    const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setState((prev) => {
      const updatedVac = prev.vaccinations.map((v) => {
        if (v.status === 'Given' || v.status === 'Scheduled') return v;
        const nextDays = v.daysOverdue + 1;
        let nextStatus = v.status;
        let nextLevel = v.escalationLevel;

        if (nextDays >= 7 && v.escalationLevel < 3) {
          nextStatus = 'Escalated';
          nextLevel = 3;
          newReminders.push({
            id: `rem_${Date.now()}_${v.id}`,
            targetId: v.id,
            targetLabel: `${v.memberName} — ${v.vaccine} (+${nextDays}d)`,
            level: 3,
            channel: 'Dashboard',
            recipient: 'Health Inspector (PHC)',
            message: `ESCALATED (+${nextDays}d): ${v.vaccine} overdue for ${v.memberName} (${v.ward}).`,
            sentAt: nowStamp,
            status: 'Sent',
          });
        } else if (nextDays >= 3 && v.escalationLevel < 2) {
          nextStatus = 'Overdue';
          nextLevel = 2;
          newReminders.push({
            id: `rem_${Date.now()}_${v.id}`,
            targetId: v.id,
            targetLabel: `${v.memberName} — ${v.vaccine} (+${nextDays}d)`,
            level: 2,
            channel: 'App Alert',
            recipient: `ASHA Worker (${v.ward})`,
            message: `Overdue +${nextDays}d: Visit ${v.memberName} for ${v.vaccine}.`,
            sentAt: nowStamp,
            status: 'Sent',
          });
        } else if (v.status === 'Due' && nextDays >= 1) {
          nextStatus = 'Overdue';
          nextLevel = Math.max(1, v.escalationLevel) as 0 | 1 | 2 | 3;
        }

        return {
          ...v,
          daysOverdue: nextDays,
          status: nextStatus,
          escalationLevel: nextLevel,
        };
      });

      return {
        ...prev,
        vaccinations: updatedVac,
        reminders: [...newReminders, ...prev.reminders],
      };
    });
    showToast(
      newReminders.length > 0
        ? `Scheduler triggered ${newReminders.length} escalation alert(s)!`
        : 'Daily scheduler advanced (+1 day).'
    );
  };

  const handleRecordAncVisit = (pregId: string) => {
    setState((prev) => ({
      ...prev,
      pregnancies: prev.pregnancies.map((p) => {
        if (p.id !== pregId) return p;
        const done = Math.min(p.ancTotalCount, p.ancDoneCount + 1);
        return {
          ...p,
          ancDoneCount: done,
          status: done >= p.ancTotalCount ? 'On Track' : 'ANC Due',
        };
      }),
    }));
    showToast('ANC visit recorded.');
  };

  const handleUpdateChronicReading = (chrId: string, reading: string) => {
    setState((prev) => ({
      ...prev,
      chronicFollowUps: prev.chronicFollowUps.map((c) =>
        c.id === chrId ? { ...c, lastReading: `${reading} (Today)` } : c
      ),
    }));
    showToast('Follow-up reading saved.');
  };

  const handlePublishRuleUpdate = (updatedRule: EligibilityRule, alert: SchemeAlert | null) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) =>
        r.schemeId === updatedRule.schemeId ? updatedRule : r
      ),
      schemeAlerts: alert ? [alert, ...prev.schemeAlerts] : prev.schemeAlerts,
      auditLog: [
        {
          id: `aud_${Date.now()}`,
          actorRole: prev.role,
          action: 'RULE_PUBLISHED',
          details: `Published ${updatedRule.schemeId} v${updatedRule.version}; ${
            alert?.newlyEligibleCount ?? 0
          } new household match(es).`,
          timestamp: new Date().toISOString(),
        },
        ...prev.auditLog,
      ],
    }));
    showToast(
      `Published Rule v${updatedRule.version} (${alert?.newlyEligibleCount ?? 0} new matches)`
    );
  };

  const handleAddGrievance = (grievance: Grievance) => {
    setState((prev) => ({
      ...prev,
      grievances: [grievance, ...prev.grievances],
    }));
    showToast('Grievance ticket created.');
  };

  const handleLogGrievanceFromChat = (text: string) => {
    const hh = state.households[0];
    handleAddGrievance({
      id: `grv_${Date.now()}`,
      householdId: hh?.id || 'hh_001',
      householdLabel: `${hh?.headName || 'Citizen'} (${hh?.ward || 'Ward 4'})`,
      ward: hh?.ward || 'Ward 4',
      category: 'Delay',
      text,
      status: 'Open',
      assignedTo: 'ASHA Ward 4',
      createdAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleAdvanceGrievance = (grvId: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      grievances: prev.grievances.map((g) => {
        if (g.id !== grvId) return g;
        if (g.status === 'Open') return { ...g, status: 'Assigned' };
        return { ...g, status: 'Resolved', closedOn: today };
      }),
    }));
    showToast('Grievance ticket updated.');
  };

  const handleResetDemo = async () => {
    const fresh = await resetPersistedState();
    setState(fresh);
    setSelectedMemberId('mem_001');
    showToast('Demo state reset to initial seed.');
  };

  const selectedMember = state.members.find((m) => m.id === selectedMemberId) || state.members[0];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Top App Bar */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{t(state.language, 'appTitle')}</Text>
            <Text style={styles.headerSubtitle}>{t(state.language, 'appSubtitle')}</Text>
          </View>
          <Pressable style={styles.headerChip} onPress={cycleRole}>
            <Text style={styles.headerChipText}>Role: {state.role}</Text>
          </Pressable>
          <Pressable style={[styles.headerChip, { marginLeft: 6 }]} onPress={toggleLanguage}>
            <Text style={styles.headerChipText}>
              {state.language === 'en' ? 'EN | മല' : 'മല | EN'}
            </Text>
          </Pressable>
        </View>

        {/* Offline-First + Outbox Sync Bar */}
        <View style={styles.syncBar}>
          <Pressable
            style={[
              styles.networkPill,
              { backgroundColor: state.isOnline ? '#065F46' : '#92400E' },
            ]}
            onPress={toggleOnline}
          >
            <Ionicons
              name={state.isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
              size={14}
              color="#FFFFFF"
            />
            <Text style={styles.networkPillText}>
              {state.isOnline ? t(state.language, 'online') : t(state.language, 'offline')}
            </Text>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={styles.outboxText}>
              {t(state.language, 'pendingOutbox')}: {state.outbox.length}
            </Text>
            <Pressable style={styles.syncBtn} onPress={handleSyncOutbox}>
              <Text style={styles.syncBtnText}>{t(state.language, 'syncNow')}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Toast Feedback */}
      {toast && (
        <View style={styles.toastBanner}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}

      {/* Main Content */}
      <View style={styles.mainBody}>
        {activeTab === 'households' && (
          <HouseholdsScreen
            language={state.language}
            isOnline={state.isOnline}
            households={state.households}
            members={state.members}
            rules={state.rules}
            vaccinations={state.vaccinations}
            selectedMemberId={selectedMemberId}
            onSelectMemberId={setSelectedMemberId}
            onRegisterHousehold={handleRegisterHousehold}
            onAddMemberToHousehold={handleAddMemberToHousehold}
            onStartApplication={handleStartApplication}
          />
        )}
        {activeTab === 'track' && (
          <ApplicationsScreen
            language={state.language}
            applications={state.applications}
            members={state.members}
            onAdvanceApplication={handleAdvanceApplication}
            onConfirmOcr={handleConfirmOcr}
          />
        )}
        {activeTab === 'care' && (
          <CareScreen
            language={state.language}
            vaccinations={state.vaccinations}
            pregnancies={state.pregnancies}
            chronicFollowUps={state.chronicFollowUps}
            reminders={state.reminders}
            onMarkVaccineGiven={handleMarkVaccineGiven}
            onSimulateDailyScheduler={handleSimulateDailyScheduler}
            onRecordAncVisit={handleRecordAncVisit}
            onUpdateChronicReading={handleUpdateChronicReading}
          />
        )}
        {activeTab === 'chat' && (
          <ChatbotScreen
            language={state.language}
            selectedMember={selectedMember}
            households={state.households}
            rules={state.rules}
            vaccinations={state.vaccinations}
            applications={state.applications}
            onLogGrievanceFromChat={handleLogGrievanceFromChat}
          />
        )}
        {activeTab === 'ward' && (
          <DashboardScreen
            language={state.language}
            role={state.role}
            households={state.households}
            members={state.members}
            rules={state.rules}
            applications={state.applications}
            vaccinations={state.vaccinations}
            grievances={state.grievances}
            schemeAlerts={state.schemeAlerts}
            auditLog={state.auditLog}
            onPublishRuleUpdate={handlePublishRuleUpdate}
            onAddGrievance={handleAddGrievance}
            onAdvanceGrievance={handleAdvanceGrievance}
            onResetDemo={handleResetDemo}
          />
        )}
      </View>

      {/* Bottom Tab Navigation */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'households', icon: 'people-outline', label: t(state.language, 'tabHouseholds') },
            { key: 'track', icon: 'document-text-outline', label: t(state.language, 'tabTrack') },
            { key: 'care', icon: 'medkit-outline', label: t(state.language, 'tabCare') },
            { key: 'chat', icon: 'chatbubble-ellipses-outline', label: t(state.language, 'tabChat') },
            { key: 'ward', icon: 'analytics-outline', label: t(state.language, 'tabWard') },
          ] as { key: TabKey; icon: keyof typeof Ionicons.glyphMap; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setActiveTab(tab.key)}
            >
              <Ionicons
                name={tab.icon}
                size={20}
                color={active ? COLORS.primary : COLORS.textLight}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight ?? 28 : 0,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#CCFBF1',
  },
  headerChip: {
    backgroundColor: COLORS.primaryDark,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  headerChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  syncBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  networkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  networkPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  outboxText: {
    fontSize: 11,
    color: '#E0F2FE',
    fontWeight: '600',
    marginRight: 8,
  },
  syncBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  syncBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  toastBanner: {
    backgroundColor: '#111827',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  mainBody: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  tabLabel: {
    fontSize: 10,
    color: COLORS.textLight,
    marginTop: 2,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
});
