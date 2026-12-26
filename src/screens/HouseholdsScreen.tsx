import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SCHEMES_CATALOG } from '../data/schemesCatalog';
import { computeAgeYears, evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { COLORS, sharedStyles } from '../theme';
import {
  AreaType,
  CasteCategory,
  EligibilityResult,
  EligibilityRule,
  Gender,
  Household,
  HouseType,
  IncomeBand,
  Language,
  MaritalStatus,
  Member,
  Occupation,
  RationCardType,
  VaccinationRecord,
} from '../types/models';
import { t } from '../utils/i18n';

interface HouseholdsScreenProps {
  language: Language;
  isOnline: boolean;
  households: Household[];
  members: Member[];
  rules: EligibilityRule[];
  vaccinations: VaccinationRecord[];
  selectedMemberId: string;
  onSelectMemberId: (memberId: string) => void;
  onRegisterHousehold: (household: Household, member: Member) => void;
  onAddMemberToHousehold: (member: Member) => void;
  onStartApplication: (member: Member, result: EligibilityResult) => void;
}

export const HouseholdsScreen: React.FC<HouseholdsScreenProps> = ({
  language,
  isOnline,
  households,
  members,
  rules,
  vaccinations,
  selectedMemberId,
  onSelectMemberId,
  onRegisterHousehold,
  onAddMemberToHousehold,
  onStartApplication,
}) => {
  const [wardFilter, setWardFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNotEligible, setShowNotEligible] = useState(false);
  const [rankByMl, setRankByMl] = useState(true);
  const [registerModalVisible, setRegisterModalVisible] = useState(false);
  const [addMemberModalVisible, setAddMemberModalVisible] = useState(false);
  const [cardModalVisible, setCardModalVisible] = useState(false);

  // Household form state
  const [headName, setHeadName] = useState('');
  const [ward, setWard] = useState('Ward 4');
  const [areaType, setAreaType] = useState<AreaType>('rural');
  const [rationCardType, setRationCardType] = useState<RationCardType>('AAY');
  const [incomeBand, setIncomeBand] = useState<IncomeBand>('BPL');
  const [landCents, setLandCents] = useState('0');
  const [houseType, setHouseType] = useState<HouseType>('kacha');
  const [hasLpg, setHasLpg] = useState(false);
  const [hasPmJaySecc, setHasPmJaySecc] = useState(true);
  const [phone, setPhone] = useState('');
  const [smsConsent, setSmsConsent] = useState(true);
  const [dataConsent, setDataConsent] = useState(true);

  // Member form state
  const [memberName, setMemberName] = useState('');
  const [dob, setDob] = useState('1960-04-15');
  const [gender, setGender] = useState<Gender>('female');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('widowed');
  const [casteCategory, setCasteCategory] = useState<CasteCategory>('SC');
  const [occupation, setOccupation] = useState<Occupation>('agri_worker');
  const [disabilityPct, setDisabilityPct] = useState('0');
  const [isBedridden, setIsBedridden] = useState(false);
  const [isPregnant, setIsPregnant] = useState(false);
  const [isStudying, setIsStudying] = useState(false);
  const [aadhaarLast4, setAadhaarLast4] = useState('1234');
  const [formError, setFormError] = useState('');

  const filteredHouseholds = useMemo(() => {
    return households.filter((h) => {
      if (wardFilter !== 'ALL' && h.ward !== wardFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hhMembers = members.filter((m) => m.householdId === h.id);
        return (
          h.headName.toLowerCase().includes(q) ||
          h.ward.toLowerCase().includes(q) ||
          hhMembers.some((m) => m.name.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [households, members, wardFilter, searchQuery]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || members[0],
    [members, selectedMemberId]
  );

  const selectedHousehold = useMemo(
    () => households.find((h) => h.id === selectedMember?.householdId) || households[0],
    [households, selectedMember]
  );

  const eligibilityResults = useMemo(() => {
    if (!selectedMember || !selectedHousehold) return [];
    return evaluateMemberAllSchemes(selectedMember, selectedHousehold, SCHEMES_CATALOG, rules);
  }, [selectedMember, selectedHousehold, rules]);

  const eligibleCount = eligibilityResults.filter((r) => r.outcome === 'eligible').length;
  const sortedResults = useMemo(() => {
    const list = showNotEligible
      ? [...eligibilityResults]
      : eligibilityResults.filter((r) => r.outcome !== 'not_eligible');
    if (!rankByMl) {
      return list.sort((a, b) => b.score - a.score);
    }
    return list;
  }, [eligibilityResults, showNotEligible, rankByMl]);
  const visibleResults = sortedResults;

  const handleCreateHousehold = () => {
    if (!headName.trim() || !dataConsent) {
      setFormError('Head name and Data Consent are required.');
      return;
    }
    const hhId = `hh_${Date.now()}`;
    const memId = `mem_${Date.now()}`;
    const newHousehold: Household = {
      id: hhId,
      headName: headName.trim(),
      ward,
      panchayat: 'Mulanthuruthy',
      areaType,
      rationCardType,
      incomeBand,
      landCents: parseInt(landCents, 10) || 0,
      houseType,
      hasLpg,
      hasPmJaySecc,
      phone: phone.trim() || '9847000000',
      phoneOwner: headName.trim(),
      preferredLanguage: language,
      smsConsent,
      dataConsent,
      consentDate: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString(),
      syncStatus: isOnline ? 'synced' : 'pending',
    };

    const newMember: Member = {
      id: memId,
      householdId: hhId,
      name: (memberName.trim() || headName.trim()),
      dob,
      gender,
      maritalStatus,
      relationToHead: 'Head',
      casteCategory,
      isFisherFamily: false,
      occupation,
      monthlyIncome: incomeBand === 'BPL' ? 2000 : 8000,
      isTaxPayer: false,
      hasEpfEsi: false,
      hasServicePension: false,
      onOtherPension: false,
      disabilityType: parseInt(disabilityPct, 10) > 0 ? 'Physical' : 'None',
      disabilityPct: parseInt(disabilityPct, 10) || 0,
      isBedridden,
      isPregnant,
      livingChildrenCount: 0,
      institutionalDeliveryPlanned: isPregnant,
      chronicConditions: [],
      isStudying,
      aadhaarLast4: aadhaarLast4.slice(-4) || '0000',
      heldDocuments: ['Aadhaar Card', 'Ration Card'],
      schemesReceived: [],
      vaccinesGiven: [],
    };

    onRegisterHousehold(newHousehold, newMember);
    onSelectMemberId(memId);
    setRegisterModalVisible(false);
    setHeadName('');
    setMemberName('');
    setFormError('');
  };

  const handleAddMemberOnly = () => {
    if (!memberName.trim() || !selectedHousehold) {
      setFormError('Member name is required.');
      return;
    }
    const memId = `mem_${Date.now()}`;
    const newMember: Member = {
      id: memId,
      householdId: selectedHousehold.id,
      name: memberName.trim(),
      dob,
      gender,
      maritalStatus,
      relationToHead: 'Member',
      casteCategory,
      isFisherFamily: false,
      occupation,
      monthlyIncome: selectedHousehold.incomeBand === 'BPL' ? 2000 : 7500,
      isTaxPayer: false,
      hasEpfEsi: false,
      hasServicePension: false,
      onOtherPension: false,
      disabilityType: parseInt(disabilityPct, 10) > 0 ? 'Physical' : 'None',
      disabilityPct: parseInt(disabilityPct, 10) || 0,
      isBedridden,
      isPregnant,
      livingChildrenCount: 0,
      institutionalDeliveryPlanned: isPregnant,
      chronicConditions: [],
      isStudying,
      aadhaarLast4: aadhaarLast4.slice(-4) || '0000',
      heldDocuments: ['Aadhaar Card'],
      schemesReceived: [],
      vaccinesGiven: [],
    };
    onAddMemberToHousehold(newMember);
    onSelectMemberId(memId);
    setAddMemberModalVisible(false);
    setMemberName('');
    setFormError('');
  };

  const hhVaccines = vaccinations.filter((v) => v.householdId === selectedHousehold?.id && v.status !== 'Given');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Action Bar */}
      <View style={[sharedStyles.rowBetween, { marginBottom: 10 }]}>
        <TextInput
          style={[sharedStyles.input, { flex: 1, marginRight: 8 }]}
          placeholder="Search household or member..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <Pressable style={sharedStyles.primaryBtn} onPress={() => setRegisterModalVisible(true)}>
          <Text style={sharedStyles.primaryBtnText}>{t(language, 'registerHousehold')}</Text>
        </Pressable>
      </View>

      {/* Ward Filter Pills */}
      <View style={[sharedStyles.row, { flexWrap: 'wrap', marginBottom: 8 }]}>
        {['ALL', 'Ward 4', 'Ward 5'].map((w) => (
          <Pressable
            key={w}
            style={[sharedStyles.pill, wardFilter === w && sharedStyles.pillActive]}
            onPress={() => setWardFilter(w)}
          >
            <Text style={[sharedStyles.pillText, wardFilter === w && sharedStyles.pillTextActive]}>
              {w === 'ALL' ? 'All Wards' : w}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Household Cards */}
      <Text style={sharedStyles.sectionTitle}>
        Registered Households ({filteredHouseholds.length})
      </Text>
      {filteredHouseholds.map((hh) => {
        const hhMembers = members.filter((m) => m.householdId === hh.id);
        const isCurrentHh = selectedHousehold?.id === hh.id;
        return (
          <View
            key={hh.id}
            style={[
              sharedStyles.card,
              isCurrentHh && { borderColor: COLORS.primary, borderWidth: 2 },
            ]}
          >
            <View style={sharedStyles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.hhTitle}>
                  {hh.headName} • {hh.ward}
                </Text>
                <Text style={sharedStyles.subtitle}>
                  {hh.rationCardType} Card • {hh.incomeBand} • {hh.landCents} cents • {hh.areaType.toUpperCase()}
                </Text>
              </View>
              <View
                style={[
                  sharedStyles.badge,
                  {
                    backgroundColor:
                      hh.syncStatus === 'synced' ? COLORS.successLight : COLORS.warningLight,
                  },
                ]}
              >
                <Text
                  style={[
                    sharedStyles.badgeText,
                    { color: hh.syncStatus === 'synced' ? COLORS.success : COLORS.warning },
                  ]}
                >
                  {hh.syncStatus === 'synced' ? 'SYNCED' : 'OUTBOX PENDING'}
                </Text>
              </View>
            </View>

            {/* Member Chips */}
            <View style={[sharedStyles.row, { flexWrap: 'wrap', marginTop: 10 }]}>
              {hhMembers.map((mem) => {
                const active = selectedMember?.id === mem.id;
                const age = computeAgeYears(mem.dob);
                return (
                  <Pressable
                    key={mem.id}
                    style={[
                      styles.memberChip,
                      active && { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
                    ]}
                    onPress={() => onSelectMemberId(mem.id)}
                  >
                    <Text
                      style={[
                        styles.memberChipText,
                        active && { color: '#FFFFFF' },
                      ]}
                    >
                      {mem.name} ({age}y)
                    </Text>
                  </Pressable>
                );
              })}
              {isCurrentHh && (
                <Pressable
                  style={[styles.memberChip, { borderStyle: 'dashed', borderColor: COLORS.primary }]}
                  onPress={() => setAddMemberModalVisible(true)}
                >
                  <Text style={[styles.memberChipText, { color: COLORS.primary }]}>+ Member</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}

      {/* Selected Member Eligibility Section */}
      {selectedMember && selectedHousehold && (
        <View style={{ marginTop: 6 }}>
          <View style={[sharedStyles.rowBetween, { marginBottom: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={sharedStyles.sectionTitle}>
                Eligibility Engine: {selectedMember.name}
              </Text>
              <Text style={sharedStyles.subtitle}>
                {eligibleCount} matched out of {SCHEMES_CATALOG.length} active schemes • Aadhaar ****{selectedMember.aadhaarLast4}
              </Text>
            </View>
            <Pressable style={sharedStyles.secondaryBtn} onPress={() => setCardModalVisible(true)}>
              <Text style={sharedStyles.secondaryBtnText}>{t(language, 'printedCard')}</Text>
            </Pressable>
          </View>

          <View style={[sharedStyles.rowBetween, { marginBottom: 8 }]}>
            <View style={sharedStyles.row}>
              <Pressable
                style={[sharedStyles.pill, rankByMl && sharedStyles.pillActive]}
                onPress={() => setRankByMl(true)}
              >
                <Text style={[sharedStyles.pillText, rankByMl && sharedStyles.pillTextActive]}>
                  Hybrid ML Rank (RF+GB+NN)
                </Text>
              </Pressable>
              <Pressable
                style={[sharedStyles.pill, !rankByMl && sharedStyles.pillActive]}
                onPress={() => setRankByMl(false)}
              >
                <Text style={[sharedStyles.pillText, !rankByMl && sharedStyles.pillTextActive]}>
                  Rules Value
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={[sharedStyles.rowBetween, { marginBottom: 10 }]}>
            <Text style={{ fontSize: 12, color: COLORS.textMuted }}>
              Show non-matching schemes too
            </Text>
            <Switch value={showNotEligible} onValueChange={setShowNotEligible} />
          </View>

          {visibleResults.map((res, idx) => {
            const isEligible = res.outcome === 'eligible';
            const isMissing = res.outcome === 'missing_info';
            const badgeBg = isEligible
              ? COLORS.successLight
              : isMissing
              ? COLORS.warningLight
              : '#F3F4F6';
            const badgeColor = isEligible
              ? COLORS.success
              : isMissing
              ? COLORS.warning
              : COLORS.textLight;

            return (
              <View key={res.scheme.id} style={sharedStyles.card}>
                <View style={sharedStyles.rowBetween}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.schemeTitle}>
                      {language === 'ml' ? res.scheme.nameMl : res.scheme.name}
                    </Text>
                    <Text style={styles.schemeBenefit}>
                      {language === 'ml' ? res.scheme.benefitMl : res.scheme.benefit}
                    </Text>
                  </View>
                  <View style={[sharedStyles.badge, { backgroundColor: badgeBg }]}>
                    <Text style={[sharedStyles.badgeText, { color: badgeColor }]}>
                      {isEligible
                        ? t(language, 'eligible').toUpperCase()
                        : isMissing
                        ? t(language, 'missingInfo').toUpperCase()
                        : t(language, 'notEligible').toUpperCase()}
                    </Text>
                  </View>
                </View>

                <Text style={styles.metaLine}>
                  {res.scheme.level} • {res.scheme.category} • Rule v{res.ruleVersion}
                  {res.scheme.statusNote ? ` • ⚠️ ${res.scheme.statusNote}` : ''}
                </Text>

                {res.mlRanking && (
                  <View style={styles.mlBox}>
                    <View style={sharedStyles.rowBetween}>
                      <Text style={styles.mlTitle}>
                        {rankByMl ? `Rank #${idx + 1} • ` : ''}Hybrid ML Priority: {res.mlRanking.ensemblePct}%
                      </Text>
                      <Text style={styles.mlVotes}>
                        RF {res.mlRanking.rfPct}% • GB {res.mlRanking.gbPct}% • NN {res.mlRanking.nnPct}%
                      </Text>
                    </View>
                    {res.mlRanking.drivers.map((drv, dIdx) => (
                      <Text key={dIdx} style={styles.mlDriver}>
                        {drv}
                      </Text>
                    ))}
                  </View>
                )}

                {res.matchedReasons.length > 0 && (
                  <View style={styles.reasonBox}>
                    <Text style={styles.reasonLabel}>Matched Reasons:</Text>
                    {res.matchedReasons.map((r, i) => (
                      <Text key={i} style={styles.reasonItem}>
                        ✓ {r}
                      </Text>
                    ))}
                  </View>
                )}

                {res.failedReasons.length > 0 && (
                  <View style={[styles.reasonBox, { backgroundColor: '#FEF2F2' }]}>
                    <Text style={[styles.reasonLabel, { color: COLORS.danger }]}>Why Not Eligible:</Text>
                    {res.failedReasons.map((r, i) => (
                      <Text key={i} style={[styles.reasonItem, { color: COLORS.danger }]}>
                        ✕ {r}
                      </Text>
                    ))}
                  </View>
                )}

                <Text style={styles.docsLine}>
                  Docs ({res.docsHeld.length}/{res.docsRequired.length} held): {res.docsRequired.join(', ')}
                </Text>

                {isEligible && (
                  <Pressable
                    style={[sharedStyles.primaryBtn, { marginTop: 10 }]}
                    onPress={() => onStartApplication(selectedMember, res)}
                  >
                    <Text style={sharedStyles.primaryBtnText}>
                      {t(language, 'startApplication')} →
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Modal: Printed Card / SMS Summary */}
      <Modal visible={cardModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={sharedStyles.sectionTitle}>Sahaaya AI — Citizen Benefit Card</Text>
            <Text style={sharedStyles.subtitle}>
              Printable / SMS Summary (No Smartphone Required)
            </Text>
            <View style={styles.printCard}>
              <Text style={styles.printHeader}>
                SAHAAYA AI • {selectedHousehold?.panchayat.toUpperCase()} ({selectedHousehold?.ward})
              </Text>
              <Text style={styles.printLine}>
                Household: {selectedHousehold?.headName} | Ration Card: {selectedHousehold?.rationCardType}
              </Text>
              <Text style={styles.printLine}>
                Member: {selectedMember?.name} (Age {selectedMember ? computeAgeYears(selectedMember.dob) : '-'})
              </Text>
              <Text style={[styles.printLine, { fontWeight: '700', marginTop: 6 }]}>
                Eligible Schemes ({eligibleCount}):
              </Text>
              {eligibilityResults
                .filter((r) => r.outcome === 'eligible')
                .slice(0, 5)
                .map((r, idx) => (
                  <Text key={r.scheme.id} style={styles.printLine}>
                    {idx + 1}. {r.scheme.name} — {r.scheme.benefit}
                  </Text>
                ))}
              {hhVaccines.length > 0 && (
                <>
                  <Text style={[styles.printLine, { fontWeight: '700', marginTop: 6 }]}>
                    Upcoming Vaccines:
                  </Text>
                  {hhVaccines.map((v) => (
                    <Text key={v.id} style={styles.printLine}>
                      • {v.memberName}: {v.vaccine} (Due {v.dueDate} — {v.status})
                    </Text>
                  ))}
                </>
              )}
              <Text style={[styles.printLine, { marginTop: 8, fontStyle: 'italic' }]}>
                ASHA Contact: Sunitha M. (Ward 4) • Reply SMS "VACCINE" or "SCHEMES"
              </Text>
            </View>
            <Pressable style={sharedStyles.primaryBtn} onPress={() => setCardModalVisible(false)}>
              <Text style={sharedStyles.primaryBtnText}>Close Preview</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal: Register Household + First Member */}
      <Modal visible={registerModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalCard} contentContainerStyle={{ paddingBottom: 24 }}>
            <Text style={sharedStyles.sectionTitle}>Register Household & Consent</Text>
            <Text style={styles.privacyBanner}>{t(language, 'privacyNotice')}</Text>

            {!!formError && <Text style={styles.errorText}>{formError}</Text>}

            <Text style={styles.fieldLabel}>Household Head Name *</Text>
            <TextInput
              style={sharedStyles.input}
              placeholder="e.g., Mary Joseph"
              value={headName}
              onChangeText={setHeadName}
            />

            <View style={[sharedStyles.row, { marginTop: 8, gap: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Ward</Text>
                <View style={sharedStyles.row}>
                  {['Ward 4', 'Ward 5'].map((w) => (
                    <Pressable
                      key={w}
                      style={[sharedStyles.pill, ward === w && sharedStyles.pillActive]}
                      onPress={() => setWard(w)}
                    >
                      <Text style={[sharedStyles.pillText, ward === w && sharedStyles.pillTextActive]}>
                        {w}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Area</Text>
                <View style={sharedStyles.row}>
                  {(['rural', 'urban'] as AreaType[]).map((a) => (
                    <Pressable
                      key={a}
                      style={[sharedStyles.pill, areaType === a && sharedStyles.pillActive]}
                      onPress={() => setAreaType(a)}
                    >
                      <Text style={[sharedStyles.pillText, areaType === a && sharedStyles.pillTextActive]}>
                        {a}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <Text style={styles.fieldLabel}>Ration Card & Income Band</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {(['AAY', 'PHH', 'BLUE', 'WHITE'] as RationCardType[]).map((rc) => (
                <Pressable
                  key={rc}
                  style={[sharedStyles.pill, rationCardType === rc && sharedStyles.pillActive]}
                  onPress={() => setRationCardType(rc)}
                >
                  <Text style={[sharedStyles.pillText, rationCardType === rc && sharedStyles.pillTextActive]}>
                    {rc}
                  </Text>
                </Pressable>
              ))}
              {(['BPL', 'LOW', 'MIDDLE'] as IncomeBand[]).map((ib) => (
                <Pressable
                  key={ib}
                  style={[sharedStyles.pill, incomeBand === ib && sharedStyles.pillActive]}
                  onPress={() => setIncomeBand(ib)}
                >
                  <Text style={[sharedStyles.pillText, incomeBand === ib && sharedStyles.pillTextActive]}>
                    {ib}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[sharedStyles.row, { gap: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Land (cents)</Text>
                <TextInput
                  style={sharedStyles.input}
                  keyboardType="numeric"
                  value={landCents}
                  onChangeText={setLandCents}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Mobile (SMS)</Text>
                <TextInput
                  style={sharedStyles.input}
                  keyboardType="phone-pad"
                  placeholder="98470..."
                  value={phone}
                  onChangeText={setPhone}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>House Type</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {(['homeless', 'kacha', 'semi_pucca', 'pucca'] as HouseType[]).map((ht) => (
                <Pressable
                  key={ht}
                  style={[sharedStyles.pill, houseType === ht && sharedStyles.pillActive]}
                  onPress={() => setHouseType(ht)}
                >
                  <Text style={[sharedStyles.pillText, houseType === ht && sharedStyles.pillTextActive]}>
                    {ht}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[sharedStyles.rowBetween, { marginTop: 6 }]}>
              <Text style={styles.fieldLabel}>Has LPG Connection?</Text>
              <Switch value={hasLpg} onValueChange={setHasLpg} />
            </View>
            <View style={sharedStyles.rowBetween}>
              <Text style={styles.fieldLabel}>PM-JAY / SECC Listed?</Text>
              <Switch value={hasPmJaySecc} onValueChange={setHasPmJaySecc} />
            </View>

            <Text style={[sharedStyles.sectionTitle, { marginTop: 12 }]}>Primary Member Details</Text>
            <View style={[sharedStyles.row, { gap: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>DOB (YYYY-MM-DD)</Text>
                <TextInput style={sharedStyles.input} value={dob} onChangeText={setDob} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Aadhaar Last 4 Digits</Text>
                <TextInput
                  style={sharedStyles.input}
                  maxLength={4}
                  keyboardType="numeric"
                  value={aadhaarLast4}
                  onChangeText={setAadhaarLast4}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>Gender & Marital Status</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {(['female', 'male', 'transgender'] as Gender[]).map((g) => (
                <Pressable
                  key={g}
                  style={[sharedStyles.pill, gender === g && sharedStyles.pillActive]}
                  onPress={() => setGender(g)}
                >
                  <Text style={[sharedStyles.pillText, gender === g && sharedStyles.pillTextActive]}>
                    {g}
                  </Text>
                </Pressable>
              ))}
              {(['single', 'married', 'widowed', 'unmarried'] as MaritalStatus[]).map((ms) => (
                <Pressable
                  key={ms}
                  style={[sharedStyles.pill, maritalStatus === ms && sharedStyles.pillActive]}
                  onPress={() => setMaritalStatus(ms)}
                >
                  <Text style={[sharedStyles.pillText, maritalStatus === ms && sharedStyles.pillTextActive]}>
                    {ms}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Occupation & Caste</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {(['agri_worker', 'farmer', 'unorganised', 'unemployed', 'homemaker', 'student'] as Occupation[]).map(
                (occ) => (
                  <Pressable
                    key={occ}
                    style={[sharedStyles.pill, occupation === occ && sharedStyles.pillActive]}
                    onPress={() => setOccupation(occ)}
                  >
                    <Text style={[sharedStyles.pillText, occupation === occ && sharedStyles.pillTextActive]}>
                      {occ}
                    </Text>
                  </Pressable>
                )
              )}
              {(['SC', 'ST', 'OBC', 'GENERAL'] as CasteCategory[]).map((cc) => (
                <Pressable
                  key={cc}
                  style={[sharedStyles.pill, casteCategory === cc && sharedStyles.pillActive]}
                  onPress={() => setCasteCategory(cc)}
                >
                  <Text style={[sharedStyles.pillText, casteCategory === cc && sharedStyles.pillTextActive]}>
                    {cc}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[sharedStyles.row, { gap: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Disability %</Text>
                <TextInput
                  style={sharedStyles.input}
                  keyboardType="numeric"
                  value={disabilityPct}
                  onChangeText={setDisabilityPct}
                />
              </View>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                <View style={sharedStyles.rowBetween}>
                  <Text style={styles.fieldLabel}>Bedridden</Text>
                  <Switch value={isBedridden} onValueChange={setIsBedridden} />
                </View>
                <View style={sharedStyles.rowBetween}>
                  <Text style={styles.fieldLabel}>Pregnant</Text>
                  <Switch value={isPregnant} onValueChange={setIsPregnant} />
                </View>
                <View style={sharedStyles.rowBetween}>
                  <Text style={styles.fieldLabel}>Studying</Text>
                  <Switch value={isStudying} onValueChange={setIsStudying} />
                </View>
              </View>
            </View>

            <View style={styles.consentBox}>
              <View style={sharedStyles.rowBetween}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.text }}>
                  Data & Rules Matching Consent *
                </Text>
                <Switch value={dataConsent} onValueChange={setDataConsent} />
              </View>
              <View style={sharedStyles.rowBetween}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.textMuted }}>
                  SMS Reminder Consent
                </Text>
                <Switch value={smsConsent} onValueChange={setSmsConsent} />
              </View>
            </View>

            <View style={[sharedStyles.row, { gap: 10, marginTop: 14 }]}>
              <Pressable
                style={[sharedStyles.secondaryBtn, { flex: 1 }]}
                onPress={() => setRegisterModalVisible(false)}
              >
                <Text style={sharedStyles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[sharedStyles.primaryBtn, { flex: 1 }]}
                onPress={handleCreateHousehold}
              >
                <Text style={sharedStyles.primaryBtnText}>
                  {isOnline ? 'Save & Sync' : 'Save Offline (Outbox)'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal: Add Member to Existing Household */}
      <Modal visible={addMemberModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={sharedStyles.sectionTitle}>
              Add Member to {selectedHousehold?.headName}
            </Text>
            {!!formError && <Text style={styles.errorText}>{formError}</Text>}
            <Text style={styles.fieldLabel}>Member Name *</Text>
            <TextInput
              style={sharedStyles.input}
              placeholder="e.g., Baby Devika"
              value={memberName}
              onChangeText={setMemberName}
            />
            <Text style={styles.fieldLabel}>DOB (YYYY-MM-DD)</Text>
            <TextInput style={sharedStyles.input} value={dob} onChangeText={setDob} />
            <Text style={styles.fieldLabel}>Gender</Text>
            <View style={[sharedStyles.row, { flexWrap: 'wrap' }]}>
              {(['female', 'male', 'transgender'] as Gender[]).map((g) => (
                <Pressable
                  key={g}
                  style={[sharedStyles.pill, gender === g && sharedStyles.pillActive]}
                  onPress={() => setGender(g)}
                >
                  <Text style={[sharedStyles.pillText, gender === g && sharedStyles.pillTextActive]}>
                    {g}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={[sharedStyles.row, { gap: 10, marginTop: 14 }]}>
              <Pressable
                style={[sharedStyles.secondaryBtn, { flex: 1 }]}
                onPress={() => setAddMemberModalVisible(false)}
              >
                <Text style={sharedStyles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[sharedStyles.primaryBtn, { flex: 1 }]}
                onPress={handleAddMemberOnly}
              >
                <Text style={sharedStyles.primaryBtnText}>Add Member</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 14, paddingBottom: 32 },
  hhTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  memberChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#F9FAFB',
    marginRight: 6,
    marginBottom: 6,
  },
  memberChipText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  schemeTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  schemeBenefit: { fontSize: 12, fontWeight: '600', color: COLORS.primary, marginTop: 2 },
  metaLine: { fontSize: 11, color: COLORS.textLight, marginTop: 4 },
  reasonBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#F0FDF4',
  },
  reasonLabel: { fontSize: 11, fontWeight: '700', color: COLORS.success, marginBottom: 2 },
  reasonItem: { fontSize: 12, color: '#166534' },
  docsLine: { fontSize: 11, color: COLORS.textMuted, marginTop: 8 },
  mlBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: COLORS.infoLight,
  },
  mlTitle: { fontSize: 11, fontWeight: '800', color: '#1E3A8A' },
  mlVotes: { fontSize: 10, fontWeight: '700', color: COLORS.info },
  mlDriver: { fontSize: 11, color: '#1E40AF', marginTop: 2 },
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
  printCard: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    borderRadius: 10,
    padding: 12,
    marginVertical: 12,
    backgroundColor: '#F8FAFC',
  },
  printHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginBottom: 6,
  },
  printLine: { fontSize: 12, color: COLORS.text, marginBottom: 2 },
  privacyBanner: {
    fontSize: 11,
    color: COLORS.primaryDark,
    backgroundColor: COLORS.primaryLight,
    padding: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 8,
    marginBottom: 4,
  },
  consentBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  errorText: { fontSize: 12, color: COLORS.danger, fontWeight: '700', marginBottom: 6 },
});
