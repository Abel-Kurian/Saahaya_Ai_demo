import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, IconName, Screen, Text } from '../components/ui';
import { DEMO_PROFILES } from '../data/seedData';
import { Session } from '../engine/permissions';
import { COLORS, RADIUS, TOUCH } from '../theme';
import { Language } from '../types/models';
import { pick, ROLE_TEXT } from '../utils/i18n';

const PROFILES: { session: Session; icon: IconName; en: string; ml: string }[] = [
  { session: { role: 'ASHA', ...DEMO_PROFILES.asha }, icon: 'walk-outline', en: 'Visits families in Ward 4, checks schemes and records care', ml: 'വാർഡ് 4-ലെ കുടുംബങ്ങൾ സന്ദർശിക്കുന്നു, പദ്ധതികളും പരിചരണവും നോക്കുന്നു' },
  { session: { role: 'CITIZEN', ...DEMO_PROFILES.citizen }, icon: 'home-outline', en: 'Sees one family’s schemes, applications and due dates', ml: 'സ്വന്തം കുടുംബത്തിന്റെ പദ്ധതികളും അപേക്ഷകളും തീയതികളും കാണുന്നു' },
  { session: { role: 'HI', ...DEMO_PROFILES.inspector }, icon: 'medkit-outline', en: 'Follows up care that is a week or more late', ml: 'ഒരാഴ്ചയിലേറെ വൈകിയ പരിചരണം പിന്തുടരുന്നു' },
  { session: { role: 'ADMIN', ...DEMO_PROFILES.admin }, icon: 'business-outline', en: 'Edits scheme rules, answers grievances, sees ward totals', ml: 'പദ്ധതി ചട്ടങ്ങൾ, പരാതികൾ, വാർഡ് കണക്കുകൾ' },
];

export function SignInScreen({ onSignIn, lang, onLanguage }: { onSignIn: (s: Session) => void; lang: Language; onLanguage: (l: Language) => void }) {
  const tr = (en: string, ml: string) => (lang === 'ml' ? ml : en);
  return (
    <Screen narrow>
      <View style={styles.top}>
        <View style={styles.mark}>
          <Icon name="people" size={24} color="#FFFFFF" />
        </View>
        <Pressable onPress={() => onLanguage(lang === 'en' ? 'ml' : 'en')} accessibilityRole="button" style={styles.lang}>
          <Text v="strong" color={COLORS.brand} style={{ fontSize: 14 }}>{lang === 'en' ? 'മലയാളം' : 'English'}</Text>
        </Pressable>
      </View>
      <Text v="title" style={{ fontSize: 28, lineHeight: 38 }} accessibilityRole="header">{tr('Sahaaya', 'സഹായ')}</Text>
      <Text style={{ fontSize: 17, lineHeight: 26, marginTop: 4, marginBottom: 32, maxWidth: 520 }}>
        {tr('Welfare schemes and health reminders for every household, through the ASHA worker.', 'ആശാ പ്രവർത്തകയിലൂടെ എല്ലാ കുടുംബങ്ങൾക്കും ക്ഷേമ പദ്ധതികളും ആരോഗ്യ ഓർമ്മപ്പെടുത്തലുകളും.')}
      </Text>
      <Text v="heading" style={{ marginBottom: 10 }}>{tr('Continue as', 'ഇങ്ങനെ തുടരുക')}</Text>
      <View style={styles.list}>
        {PROFILES.map((p, i) => (
          <Pressable
            key={p.session.role}
            onPress={() => onSignIn(p.session)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.item, i > 0 && { borderTopWidth: 1, borderTopColor: COLORS.line }, pressed && { backgroundColor: COLORS.sunken }]}
          >
            <Icon name={p.icon} size={24} color={COLORS.brand} />
            <View style={{ flex: 1 }}>
              <Text v="strong">{pick(lang, ROLE_TEXT[p.session.role])}</Text>
              <Text v="small" style={{ fontSize: 14 }}>{tr(p.en, p.ml)}</Text>
            </View>
            <Icon name="chevron-forward" size={20} />
          </Pressable>
        ))}
      </View>
      <Text v="small" style={{ marginTop: 16 }}>
        {tr('Demonstration version. All families are invented, and no password is needed. Real sign-in arrives with the server.', 'ഇത് ഒരു ഡെമോ പതിപ്പാണ്. എല്ലാ കുടുംബങ്ങളും സാങ്കൽപ്പികമാണ്; പാസ്‌വേഡ് ആവശ്യമില്ല.')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 20 },
  mark: { width: 48, height: 48, borderRadius: 12, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' },
  lang: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 14, borderRadius: RADIUS.sm + 2, borderWidth: 1, borderColor: COLORS.lineStrong, backgroundColor: COLORS.surface },
  list: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.line, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, minHeight: 72 },
});
