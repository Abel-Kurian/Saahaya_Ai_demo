import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, sharedStyles } from '../theme';
import {
  ChronicFollowUp,
  Language,
  PregnancyRecord,
  ReminderLog,
  VaccinationRecord,
} from '../types/models';
import { t } from '../utils/i18n';

interface CareScreenProps {
  language: Language;
  vaccinations: VaccinationRecord[];
  pregnancies: PregnancyRecord[];
  chronicFollowUps: ChronicFollowUp[];
  reminders: ReminderLog[];
  onMarkVaccineGiven: (vacId: string) => void;
  onSimulateDailyScheduler: () => void;
  onRecordAncVisit: (pregId: string) => void;
  onUpdateChronicReading: (chrId: string, reading: string) => void;
}

export const CareScreen: React.FC<CareScreenProps> = ({
  language,
  vaccinations,
  pregnancies,
  chronicFollowUps,
  reminders,
  onMarkVaccineGiven,
  onSimulateDailyScheduler,
  onRecordAncVisit,
  onUpdateChronicReading,
}) => {
  const [subTab, setSubTab] = useState<'vaccines' | 'care' | 'sms'>('vaccines');
  const [editingChrId, setEditingChrId] = useState<string | null>(null);
  const [readingDraft, setReadingDraft] = useState('');

  const getStatusStyle = (status: VaccinationRecord['status']) => {
    switch (status) {
      case 'Given':
        return { bg: COLORS.successLight, fg: COLORS.success };
      case 'Escalated':
        return { bg: COLORS.dangerLight, fg: COLORS.danger };
      case 'Overdue':
        return { bg: COLORS.warningLight, fg: COLORS.warning };
      case 'Due':
        return { bg: COLORS.infoLight, fg: COLORS.info };
      default:
        return { bg: '#F3F4F6', fg: COLORS.textMuted };
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Sub-tab Switcher */}
      <View style={[sharedStyles.row, { marginBottom: 12 }]}>
        {[
          { key: 'vaccines', label: `Vaccines (${vaccinations.filter((v) => v.status !== 'Given').length})` },
          { key: 'care', label: 'Maternal & Elderly' },
          { key: 'sms', label: `SMS & Alerts (${reminders.length})` },
        ].map((tab) => (
          <Pressable
            key={tab.key}
            style={[sharedStyles.pill, subTab === tab.key && sharedStyles.pillActive]}
            onPress={() => setSubTab(tab.key as 'vaccines' | 'care' | 'sms')}
          >
            <Text style={[sharedStyles.pillText, subTab === tab.key && sharedStyles.pillTextActive]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {subTab === 'vaccines' && (
        <>
          <View style={[sharedStyles.card, { backgroundColor: COLORS.accentLight, borderColor: COLORS.accent }]}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#92400E' }}>
              Escalation Policy: L1 Parent SMS → L2 ASHA (+3d) → L3 Health Inspector (+7d)
            </Text>
            <Text style={{ fontSize: 12, color: '#92400E', marginTop: 2, marginBottom: 8 }}>
              Marking a dose as Given immediately closes the reminder chain.
            </Text>
            <Pressable style={sharedStyles.primaryBtn} onPress={onSimulateDailyScheduler}>
              <Text style={sharedStyles.primaryBtnText}>{t(language, 'simulateEscalation')}</Text>
            </Pressable>
          </View>

          {vaccinations.map((v) => {
            const st = getStatusStyle(v.status);
            const levelText =
              v.escalationLevel === 3
                ? 'L3 Health Inspector'
                : v.escalationLevel === 2
                ? 'L2 ASHA Alert'
                : v.escalationLevel === 1
                ? 'L1 Parent SMS'
                : 'No Alert Yet';

            return (
              <View key={v.id} style={sharedStyles.card}>
                <View style={sharedStyles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{v.vaccine}</Text>
                    <Text style={sharedStyles.subtitle}>
                      {v.memberName} • {v.ward} • Due {v.dueDate}
                    </Text>
                  </View>
                  <View style={[sharedStyles.badge, { backgroundColor: st.bg }]}>
                    <Text style={[sharedStyles.badgeText, { color: st.fg }]}>
                      {v.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={[sharedStyles.rowBetween, { marginTop: 8 }]}>
                  <Text style={{ fontSize: 12, color: COLORS.textMuted }}>
                    Escalation: <Text style={{ fontWeight: '700', color: COLORS.text }}>{levelText}</Text>
                    {v.daysOverdue > 0 ? ` (+${v.daysOverdue} days)` : ''}
                  </Text>
                  {v.givenOn && (
                    <Text style={{ fontSize: 12, color: COLORS.success, fontWeight: '700' }}>
                      Given: {v.givenOn}
                    </Text>
                  )}
                </View>

                {v.status !== 'Given' && (
                  <Pressable
                    style={[sharedStyles.secondaryBtn, { marginTop: 10 }]}
                    onPress={() => onMarkVaccineGiven(v.id)}
                  >
                    <Text style={sharedStyles.secondaryBtnText}>✓ {t(language, 'markGiven')}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </>
      )}

      {subTab === 'care' && (
        <>
          <Text style={sharedStyles.sectionTitle}>Maternal & Antenatal Care (ANC)</Text>
          {pregnancies.map((p) => (
            <View key={p.id} style={sharedStyles.card}>
              <View style={sharedStyles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{p.memberName} ({p.ward})</Text>
                  <Text style={sharedStyles.subtitle}>
                    EDD: {p.edd} • Next ANC Visit: {p.nextAncDate}
                  </Text>
                </View>
                <View style={[sharedStyles.badge, { backgroundColor: COLORS.warningLight }]}>
                  <Text style={[sharedStyles.badgeText, { color: COLORS.warning }]}>{p.status}</Text>
                </View>
              </View>
              <Text style={styles.metaLine}>
                ANC Visits Completed: {p.ancDoneCount} / {p.ancTotalCount} • Linked: {p.linkedSchemes.join(', ')}
              </Text>
              <Pressable
                style={[sharedStyles.secondaryBtn, { marginTop: 10 }]}
                onPress={() => onRecordAncVisit(p.id)}
              >
                <Text style={sharedStyles.secondaryBtnText}>Record ANC Visit Done</Text>
              </Pressable>
            </View>
          ))}

          <Text style={[sharedStyles.sectionTitle, { marginTop: 8 }]}>
            Elderly, Chronic Care (BP/DM) & Bedridden List
          </Text>
          <Text style={[sharedStyles.subtitle, { marginBottom: 8 }]}>
            Note: Readings are logged for ASHA / PHC doctor review; the app gives no medical advice.
          </Text>
          {chronicFollowUps.map((c) => (
            <View key={c.id} style={sharedStyles.card}>
              <View style={sharedStyles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>
                    {c.memberName} ({c.ward})
                  </Text>
                  <Text style={sharedStyles.subtitle}>Condition: {c.condition}</Text>
                </View>
                {c.isBedridden && (
                  <View style={[sharedStyles.badge, { backgroundColor: COLORS.dangerLight }]}>
                    <Text style={[sharedStyles.badgeText, { color: COLORS.danger }]}>BEDRIDDEN / PALLIATIVE</Text>
                  </View>
                )}
              </View>
              <Text style={styles.metaLine}>Last Reading: {c.lastReading}</Text>
              <Text style={styles.metaLine}>
                Next Visit: {c.nextVisit} • Medicine Refill Due: {c.refillDue}
              </Text>

              {editingChrId === c.id ? (
                <View style={{ marginTop: 8 }}>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="e.g., BP 132/84 mmHg | FBS 128 mg/dL"
                    value={readingDraft}
                    onChangeText={setReadingDraft}
                  />
                  <View style={[sharedStyles.row, { gap: 8, marginTop: 8 }]}>
                    <Pressable
                      style={[sharedStyles.secondaryBtn, { flex: 1 }]}
                      onPress={() => setEditingChrId(null)}
                    >
                      <Text style={sharedStyles.secondaryBtnText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={[sharedStyles.primaryBtn, { flex: 1 }]}
                      onPress={() => {
                        if (readingDraft.trim()) {
                          onUpdateChronicReading(c.id, readingDraft.trim());
                          setEditingChrId(null);
                          setReadingDraft('');
                        }
                      }}
                    >
                      <Text style={sharedStyles.primaryBtnText}>Save Reading</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  style={[sharedStyles.secondaryBtn, { marginTop: 10 }]}
                  onPress={() => {
                    setEditingChrId(c.id);
                    setReadingDraft('');
                  }}
                >
                  <Text style={sharedStyles.secondaryBtnText}>Log Follow-up Reading</Text>
                </Pressable>
              )}
            </View>
          ))}
        </>
      )}

      {subTab === 'sms' && (
        <>
          <Text style={sharedStyles.sectionTitle}>SMS Gateway & Escalation Log</Text>
          {reminders.map((rem) => (
            <View key={rem.id} style={sharedStyles.card}>
              <View style={sharedStyles.rowBetween}>
                <Text style={styles.title}>{rem.targetLabel}</Text>
                <View
                  style={[
                    sharedStyles.badge,
                    {
                      backgroundColor:
                        rem.status === 'Closed'
                          ? COLORS.successLight
                          : rem.level === 3
                          ? COLORS.dangerLight
                          : COLORS.infoLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      sharedStyles.badgeText,
                      {
                        color:
                          rem.status === 'Closed'
                            ? COLORS.success
                            : rem.level === 3
                            ? COLORS.danger
                            : COLORS.info,
                      },
                    ]}
                  >
                    L{rem.level} • {rem.channel} • {rem.status.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text style={styles.metaLine}>To: {rem.recipient}</Text>
              <Text style={{ fontSize: 13, color: COLORS.text, marginTop: 4 }}>{rem.message}</Text>
              <Text style={{ fontSize: 11, color: COLORS.textLight, marginTop: 4 }}>{rem.sentAt}</Text>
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
  title: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  metaLine: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
});
