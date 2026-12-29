import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar, Badge, Button, Card, Empty, Icon, Input, PageHeader, Screen, Text, useShowMore } from '../components/ui';
import { HouseholdForm } from '../components/HouseholdForm';
import { FIELD_OPTIONS } from '../engine/fields';
import { buildVisitPlan } from '../engine/worklist';
import { useStore } from '../store/AppStore';
import { COLORS } from '../theme';
import { ageInYears } from '../utils/dates';
import { useLanguage } from '../utils/i18n';
import { householdFromCode } from '../utils/qr';
import { canScanCards, CardScanner } from '../components/QrCode';

export function HouseholdsScreen({ onOpen }: { onOpen: (householdId: string) => void }) {
  const { data, today, allowed } = useStore();
  const { lang, tr } = useLanguage();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [scanning, setScanning] = useState(false);

  const urgent = useMemo(() => new Map(buildVisitPlan(data, today).map((v) => [v.household.id, v.tasks.filter((x) => x.priority >= 2).length])), [data, today]);
  const q = query.trim().toLowerCase();
  const rows = data.households.filter(
    (h) => !q || h.headName.toLowerCase().includes(q) || h.phone.includes(q) || h.id.toLowerCase() === (householdFromCode(q) ?? q).toLowerCase() || data.members.some((m) => m.householdId === h.id && m.name.toLowerCase().includes(q))
  );

  const { shown, more } = useShowMore(rows);

  return (
    <Screen>
      <PageHeader
        title={tr('Households', 'കുടുംബങ്ങൾ')}
        subtitle={tr(`${data.households.length} families, ${data.members.length} people`, `${data.households.length} കുടുംബങ്ങൾ, ${data.members.length} പേർ`)}
        action={allowed('household.edit') ? <Button icon="add" label={tr('Register household', 'കുടുംബം ചേർക്കുക')} onPress={() => setAdding(true)} /> : undefined}
      />
      <View style={{ marginBottom: 16, maxWidth: 480 }}>
        <Input icon="search" label={tr('Search households', 'തിരയുക')} placeholder={tr('Name, phone number or card code', 'പേര്, ഫോൺ നമ്പർ, കാർഡ് കോഡ്')} value={query} onChange={setQuery} />
      </View>

      {canScanCards && <View style={{ marginBottom: 16, alignItems: 'flex-start' }}><Button small kind="secondary" icon="qr-code-outline" label={tr('Scan family card', 'കാർഡ് സ്കാൻ ചെയ്യുക')} onPress={() => setScanning(true)} /></View>}
      {rows.length === 0 && <Empty icon="search-outline" title={data.households.length === 0 ? tr('No families yet', 'കുടുംബങ്ങളില്ല') : tr('No household found', 'കുടുംബം കണ്ടെത്തിയില്ല')} note={data.households.length === 0 ? tr('Register the first household to begin.', 'തുടങ്ങാൻ ആദ്യ കുടുംബത്തെ ചേർക്കുക.') : tr('Check the spelling, or register a new household.', 'അക്ഷരത്തെറ്റ് നോക്കുക, അല്ലെങ്കിൽ പുതിയ കുടുംബം ചേർക്കുക.')} />}
      {rows.length > 0 && (
        <Card flush>
          {shown.map((h, i) => {
            const people = data.members.filter((m) => m.householdId === h.id);
            const n = urgent.get(h.id) ?? 0;
            return (
              <Pressable key={h.id} onPress={() => onOpen(h.id)} accessibilityRole="button" style={({ pressed }) => [styles.row, i > 0 && styles.line, pressed && { backgroundColor: COLORS.sunken }]}>
                <Avatar name={h.headName} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text v="strong">{h.headName}</Text>
                  <Text v="small" numberOfLines={2}>
                    {people.map((m) => `${m.name.split(' ')[0]} ${ageInYears(m.dob, today)}`).join(', ')}
                  </Text>
                  <Text v="small">
                    {FIELD_OPTIONS.rationCardType.find((o) => o.value === h.rationCardType)?.[lang]} · {h.ward}
                  </Text>
                </View>
                {h.syncStatus === 'pending' && <Badge label={tr('Not synced', 'സിങ്ക് ബാക്കി')} />}
                {n > 0 && <Badge tone="warning" label={tr(`${n} urgent`, `${n} അടിയന്തരം`)} />}
                <Icon name="chevron-forward" />
              </Pressable>
            );
          })}
        </Card>
      )}
      {more}
      {scanning && <CardScanner onClose={() => setScanning(false)} onFound={(id) => { const h = data.households.find((x) => x.id.toLowerCase() === id.toLowerCase()); if (h) { setScanning(false); onOpen(h.id); } return !!h; }} />}
      {adding && <HouseholdForm onClose={() => setAdding(false)} onSaved={onOpen} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 72 },
  line: { borderTopWidth: 1, borderTopColor: COLORS.line },
});
