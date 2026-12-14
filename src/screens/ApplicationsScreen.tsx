import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { OCR_SAMPLE_DOCUMENTS, OcrSampleDocument } from '../data/seedData';
import { COLORS, sharedStyles } from '../theme';
import { Application, ApplicationStatus, Language, Member } from '../types/models';
import { t } from '../utils/i18n';

interface ApplicationsScreenProps {
  language: Language;
  applications: Application[];
  members: Member[];
  onAdvanceApplication: (appId: string) => void;
  onConfirmOcr: (
    memberId: string,
    docType: string,
    fields: OcrSampleDocument['extractedFields']
  ) => void;
}

const STAGES: ApplicationStatus[] = ['recommended', 'applied', 'verified', 'sanctioned', 'paid'];

export const ApplicationsScreen: React.FC<ApplicationsScreenProps> = ({
  language,
  applications,
  members,
  onAdvanceApplication,
  onConfirmOcr,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL');
  const [ocrModalVisible, setOcrModalVisible] = useState(false);
  const [selectedSample, setSelectedSample] = useState<OcrSampleDocument>(OCR_SAMPLE_DOCUMENTS[0]);
  const [ocrTargetMemberId, setOcrTargetMemberId] = useState<string>(members[0]?.id || 'mem_001');
  const [customOcrText, setCustomOcrText] = useState(OCR_SAMPLE_DOCUMENTS[0].rawText);
  const [ocrExtracted, setOcrExtracted] = useState(OCR_SAMPLE_DOCUMENTS[0].extractedFields);
  const [ocrConfirmedMsg, setOcrConfirmedMsg] = useState('');

  const filteredApps = applications.filter((a) =>
    statusFilter === 'ALL' ? true : a.status === statusFilter
  );

  const handleSelectSample = (sample: OcrSampleDocument) => {
    setSelectedSample(sample);
    setCustomOcrText(sample.rawText);
    setOcrExtracted(sample.extractedFields);
    setOcrConfirmedMsg('');
  };

  const handleParseCustomText = () => {
    const upper = customOcrText.toUpperCase();
    const nextFields: OcrSampleDocument['extractedFields'] = { ...ocrExtracted };
    if (upper.includes('AAY')) nextFields.rationCardType = 'AAY';
    else if (upper.includes('PHH')) nextFields.rationCardType = 'PHH';
    if (upper.includes('BPL')) nextFields.incomeBand = 'BPL';
    else if (upper.includes('LOW') || upper.includes('28,000')) nextFields.incomeBand = 'LOW';
    const pctMatch = customOcrText.match(/(\d{2,3})\s*%/);
    if (pctMatch) nextFields.disabilityPct = parseInt(pctMatch[1], 10);
    setOcrExtracted(nextFields);
  };

  const handleConfirmAndAutoFill = () => {
    onConfirmOcr(ocrTargetMemberId, selectedSample.docType, ocrExtracted);
    const targetName = members.find((m) => m.id === ocrTargetMemberId)?.name || 'Member';
    setOcrConfirmedMsg(
      `✓ Verified "${selectedSample.docType}" and auto-filled facts for ${targetName}.`
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* OCR Banner Card */}
      <View style={[sharedStyles.card, { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary }]}>
        <View style={sharedStyles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[sharedStyles.sectionTitle, { color: COLORS.primaryDark, marginBottom: 2 }]}>
              Document Readiness & On-Device OCR
            </Text>
            <Text style={{ fontSize: 12, color: COLORS.primaryDark }}>
              Scan Ration Card, Income or UDID Certificate to auto-fill fields (ASHA confirms values).
            </Text>
          </View>
          <Pressable style={sharedStyles.primaryBtn} onPress={() => setOcrModalVisible(true)}>
            <Text style={sharedStyles.primaryBtnText}>{t(language, 'runOcr')}</Text>
          </Pressable>
        </View>
      </View>

      {/* Filter Pills */}
      <View style={[sharedStyles.row, { flexWrap: 'wrap', marginBottom: 8 }]}>
        {(['ALL', ...STAGES] as ('ALL' | ApplicationStatus)[]).map((st) => (
          <Pressable
            key={st}
            style={[sharedStyles.pill, statusFilter === st && sharedStyles.pillActive]}
            onPress={() => setStatusFilter(st)}
          >
            <Text style={[sharedStyles.pillText, statusFilter === st && sharedStyles.pillTextActive]}>
              {st.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={sharedStyles.sectionTitle}>
        Tracked Applications ({filteredApps.length})
      </Text>

      {filteredApps.map((app) => {
        const currentIdx = STAGES.indexOf(app.status);
        const isPaid = app.status === 'paid';
        return (
          <View key={app.id} style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.appTitle}>{app.schemeName}</Text>
                <Text style={sharedStyles.subtitle}>Applicant: {app.memberName}</Text>
              </View>
              <View
                style={[
                  sharedStyles.badge,
                  {
                    backgroundColor: isPaid
                      ? COLORS.successLight
                      : app.stuckReason
                      ? COLORS.dangerLight
                      : COLORS.infoLight,
                  },
                ]}
              >
                <Text
                  style={[
                    sharedStyles.badgeText,
                    {
                      color: isPaid
                        ? COLORS.success
                        : app.stuckReason
                        ? COLORS.danger
                        : COLORS.info,
                    },
                  ]}
                >
                  {app.status.toUpperCase()}
                </Text>
              </View>
            </View>

            {/* Stepper */}
            <View style={styles.stepperRow}>
              {STAGES.map((stage, idx) => {
                const done = idx <= currentIdx;
                return (
                  <View key={stage} style={styles.stepItem}>
                    <View
                      style={[
                        styles.stepDot,
                        done ? { backgroundColor: COLORS.primary } : { backgroundColor: '#D1D5DB' },
                      ]}
                    />
                    <Text style={[styles.stepLabel, done && { color: COLORS.primary, fontWeight: '700' }]}>
                      {stage}
                    </Text>
                  </View>
                );
              })}
            </View>

            {app.stuckReason && (
              <View style={styles.stuckBanner}>
                <Text style={styles.stuckText}>⚠️ Stuck: {app.stuckReason}</Text>
              </View>
            )}

            <Text style={styles.metaText}>
              OCR Verified Docs: {app.ocrVerifiedDocs.length > 0 ? app.ocrVerifiedDocs.join(', ') : 'None yet'}
            </Text>
            {app.renewOn && (
              <Text style={[styles.metaText, { color: COLORS.accent, fontWeight: '700' }]}>
                🔔 Life Certificate / Renewal Reminder: {app.renewOn}
              </Text>
            )}

            {!isPaid && (
              <Pressable
                style={[sharedStyles.secondaryBtn, { marginTop: 10 }]}
                onPress={() => onAdvanceApplication(app.id)}
              >
                <Text style={sharedStyles.secondaryBtnText}>
                  {t(language, 'advanceStatus')} → {STAGES[currentIdx + 1]?.toUpperCase()}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}

      {/* OCR Modal */}
      <Modal visible={ocrModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalCard} contentContainerStyle={{ paddingBottom: 24 }}>
            <Text style={sharedStyles.sectionTitle}>On-Device Certificate OCR (ML Kit Demo)</Text>
            <Text style={sharedStyles.subtitle}>
              1. Pick sample certificate photo • 2. Inspect extracted fields • 3. ASHA confirms auto-fill
            </Text>

            <Text style={styles.fieldLabel}>Select Certificate Sample</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {OCR_SAMPLE_DOCUMENTS.map((doc) => (
                <Pressable
                  key={doc.id}
                  style={[sharedStyles.pill, selectedSample.id === doc.id && sharedStyles.pillActive]}
                  onPress={() => handleSelectSample(doc)}
                >
                  <Text
                    style={[
                      sharedStyles.pillText,
                      selectedSample.id === doc.id && sharedStyles.pillTextActive,
                    ]}
                  >
                    {doc.docType}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Target Member</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {members.slice(0, 5).map((mem) => (
                <Pressable
                  key={mem.id}
                  style={[sharedStyles.pill, ocrTargetMemberId === mem.id && sharedStyles.pillActive]}
                  onPress={() => setOcrTargetMemberId(mem.id)}
                >
                  <Text
                    style={[
                      sharedStyles.pillText,
                      ocrTargetMemberId === mem.id && sharedStyles.pillTextActive,
                    ]}
                  >
                    {mem.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>
              Extracted OCR Text (Confidence {(selectedSample.confidence * 100).toFixed(0)}%)
            </Text>
            <TextInput
              style={[
                sharedStyles.input,
                {
                  minHeight: 96,
                  textAlignVertical: 'top',
                  fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
                },
              ]}
              multiline
              value={customOcrText}
              onChangeText={setCustomOcrText}
            />
            <Pressable
              style={[sharedStyles.secondaryBtn, { marginTop: 6, alignSelf: 'flex-start' }]}
              onPress={handleParseCustomText}
            >
              <Text style={sharedStyles.secondaryBtnText}>Re-parse Fields</Text>
            </Pressable>

            <View style={styles.ocrResultBox}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.primaryDark, marginBottom: 4 }}>
                Parsed Fields for ASHA Confirmation:
              </Text>
              <Text style={styles.ocrFieldLine}>• Document Type: {selectedSample.docType}</Text>
              {ocrExtracted.rationCardType && (
                <Text style={styles.ocrFieldLine}>• Ration Card: {ocrExtracted.rationCardType}</Text>
              )}
              {ocrExtracted.incomeBand && (
                <Text style={styles.ocrFieldLine}>• Income Band: {ocrExtracted.incomeBand}</Text>
              )}
              {ocrExtracted.disabilityPct !== undefined && (
                <Text style={styles.ocrFieldLine}>• Disability %: {ocrExtracted.disabilityPct}%</Text>
              )}
              {ocrExtracted.aadhaarLast4 && (
                <Text style={styles.ocrFieldLine}>• Aadhaar Last 4: ****{ocrExtracted.aadhaarLast4}</Text>
              )}
            </View>

            {!!ocrConfirmedMsg && (
              <Text style={{ fontSize: 12, color: COLORS.success, fontWeight: '700', marginTop: 8 }}>
                {ocrConfirmedMsg}
              </Text>
            )}

            <View style={[sharedStyles.row, { gap: 10, marginTop: 14 }]}>
              <Pressable
                style={[sharedStyles.secondaryBtn, { flex: 1 }]}
                onPress={() => setOcrModalVisible(false)}
              >
                <Text style={sharedStyles.secondaryBtnText}>Close</Text>
              </Pressable>
              <Pressable
                style={[sharedStyles.primaryBtn, { flex: 1 }]}
                onPress={handleConfirmAndAutoFill}
              >
                <Text style={sharedStyles.primaryBtnText}>Confirm & Auto-Fill</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 14, paddingBottom: 32 },
  appTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  stepItem: { alignItems: 'center', flex: 1 },
  stepDot: { width: 10, height: 10, borderRadius: 5, marginBottom: 4 },
  stepLabel: { fontSize: 10, color: COLORS.textLight, textTransform: 'capitalize' },
  stuckBanner: {
    backgroundColor: COLORS.dangerLight,
    padding: 8,
    borderRadius: 6,
    marginTop: 6,
  },
  stuckText: { fontSize: 12, color: COLORS.danger, fontWeight: '600' },
  metaText: { fontSize: 11, color: COLORS.textMuted, marginTop: 6 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    maxHeight: '90%',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginTop: 10,
    marginBottom: 4,
  },
  ocrResultBox: {
    backgroundColor: COLORS.primaryLight,
    padding: 10,
    borderRadius: 8,
    marginTop: 10,
  },
  ocrFieldLine: { fontSize: 12, color: COLORS.text, marginBottom: 2 },
});
