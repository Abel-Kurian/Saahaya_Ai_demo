import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Avatar, Icon, IconName, Text, useWide } from './src/components/ui';
import { SafeArea, SafeAreaRoot } from './src/components/SafeArea';
import { SyncBar } from './src/components/SyncPanel';
import { useBack } from './src/platform/back';
import { can, Permission } from './src/engine/permissions';
import { ApplicationsScreen } from './src/screens/ApplicationsScreen';
import { CareScreen } from './src/screens/CareScreen';
import { ChatbotScreen } from './src/screens/ChatbotScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { GrievancesScreen } from './src/screens/GrievancesScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { HouseholdDetail } from './src/screens/HouseholdDetail';
import { HouseholdsScreen } from './src/screens/HouseholdsScreen';
import { SchemesScreen } from './src/screens/SchemesScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SignInScreen } from './src/screens/SignInScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { AppStoreProvider, useStore } from './src/store/AppStore';
import { COLORS, RADIUS, TOUCH } from './src/theme';
import { UserRole } from './src/types/models';
import { pick, ROLE_TEXT, useLanguage } from './src/utils/i18n';

export type PageKey = 'home' | 'today' | 'households' | 'family' | 'applications' | 'care' | 'assistant' | 'overview' | 'schemes' | 'grievances' | 'settings';

interface Page {
  icon: IconName;
  activeIcon: IconName;
  en: string;
  ml: string;
  /** Shorter label for the phone tab bar. */
  tabEn?: string;
  tabMl?: string;
  needs?: Permission;
}

const PAGES: Record<PageKey, Page> = {
  home: { icon: 'home-outline', activeIcon: 'home', en: 'Home', ml: 'ഹോം', needs: 'household.view' },
  today: { icon: 'today-outline', activeIcon: 'today', en: 'Today', ml: 'ഇന്ന്' },
  households: { icon: 'people-outline', activeIcon: 'people', en: 'Households', ml: 'കുടുംബങ്ങൾ', needs: 'household.view' },
  family: { icon: 'people-outline', activeIcon: 'people', en: 'My family', ml: 'എന്റെ കുടുംബം', tabEn: 'Family', tabMl: 'കുടുംബം', needs: 'household.view' },
  applications: { icon: 'document-text-outline', activeIcon: 'document-text', en: 'Applications', ml: 'അപേക്ഷകൾ', needs: 'household.view' },
  care: { icon: 'medkit-outline', activeIcon: 'medkit', en: 'Health care', ml: 'ആരോഗ്യ പരിചരണം', tabEn: 'Care', tabMl: 'പരിചരണം', needs: 'care.view' },
  assistant: { icon: 'chatbubbles-outline', activeIcon: 'chatbubbles', en: 'Assistant', ml: 'സഹായി', needs: 'household.view' },
  overview: { icon: 'stats-chart-outline', activeIcon: 'stats-chart', en: 'Overview', ml: 'അവലോകനം', needs: 'analytics.view' },
  schemes: { icon: 'library-outline', activeIcon: 'library', en: 'Schemes & rules', ml: 'പദ്ധതികളും ചട്ടങ്ങളും', tabEn: 'Schemes', tabMl: 'പദ്ധതികൾ', needs: 'rules.edit' },
  grievances: { icon: 'flag-outline', activeIcon: 'flag', en: 'Grievances', ml: 'പരാതികൾ' },
  settings: { icon: 'settings-outline', activeIcon: 'settings', en: 'Settings', ml: 'ക്രമീകരണങ്ങൾ' },
};

/** Phone tabs per role. Anything after the fifth is reached from Settings. */
const NAV: Record<UserRole, { tabs: PageKey[]; more: PageKey[] }> = {
  ASHA: { tabs: ['today', 'households', 'applications', 'care', 'assistant'], more: ['grievances', 'settings'] },
  HI: { tabs: ['care', 'overview', 'settings'], more: [] },
  ADMIN: { tabs: ['overview', 'schemes', 'grievances', 'settings'], more: [] },
  CITIZEN: { tabs: ['home', 'family', 'applications', 'care', 'assistant'], more: ['grievances', 'settings'] },
};

export default function App() {
  return (
    <SafeAreaRoot>
    <AppStoreProvider
      loading={
        <View style={styles.loading}>
          <ActivityIndicator color={COLORS.brand} />
        </View>
      }
      signedOut={(gate) => (
        <SafeArea style={styles.safe}>
          <StatusBar style="dark" />
          <SignInScreen {...gate} />
        </SafeArea>
      )}
      toast={(message) => (
        <View style={styles.toastWrap} pointerEvents="none">
          <View style={styles.toast} accessibilityLiveRegion="polite">
            <Icon name="checkmark-circle" size={18} color="#8FD3B6" />
            <Text style={{ flexShrink: 1, fontSize: 14 }} color="#FFFFFF">{message}</Text>
          </View>
        </View>
      )}
    >
      <Shell />
    </AppStoreProvider>
    </SafeAreaRoot>
  );
}

function Shell() {
  const { session, data } = useStore();
  const wide = useWide();
  const nav = NAV[session.role];
  const [pageState, setPage] = useState<PageKey>(nav.tabs[0]);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  /** Care and Applications show only this person when opened from their task. */
  const [focus, setFocus] = useState<string>();

  // A page left over from another role falls back to this role's first page.
  const reachable = [...nav.tabs, ...nav.more];
  const page = reachable.includes(pageState) ? pageState : nav.tabs[0];

  const go = (next: PageKey, member?: string) => {
    setPage(next);
    setFocus(member);
    setHouseholdId(null);
  };
  const openMember = (hh: string, member?: string) => {
    setHouseholdId(hh);
    setMemberId(member ?? null);
    setPage(session.role === 'CITIZEN' ? 'family' : 'households');
  };

  const inDetail = page === 'households' && householdId !== null;
  useBack(inDetail || page !== nav.tabs[0], () => (inDetail ? setHouseholdId(null) : go(nav.tabs[0])));

  const needs = PAGES[page].needs;
  const render = () => {
    if (needs && !can(session.role, needs)) return null;
    switch (page) {
      case 'home':
        return session.householdId ? <HomeScreen householdId={session.householdId} onOpenMember={openMember} onGo={go} /> : null;
      case 'today':
        return <TodayScreen onOpenHousehold={openMember} onGo={go} />;
      case 'households':
        return householdId ? (
          <HouseholdDetail key={householdId} householdId={householdId} initialMemberId={memberId} onBack={() => setHouseholdId(null)} onOpenApplications={() => go('applications')} />
        ) : (
          <HouseholdsScreen onOpen={openMember} />
        );
      case 'family':
        return session.householdId ? (
          <HouseholdDetail householdId={session.householdId} initialMemberId={memberId} onOpenApplications={() => go('applications')} />
        ) : null;
      case 'applications':
        return <ApplicationsScreen key={focus} memberId={focus} onOpenHousehold={openMember} />;
      case 'care':
        return <CareScreen key={focus} memberId={focus} onOpenHousehold={can(session.role, 'household.view') ? openMember : undefined} />;
      case 'assistant':
        return <ChatbotScreen />;
      case 'overview':
        return <DashboardScreen onOpenGrievances={reachable.includes('grievances') ? () => go('grievances') : undefined} />;
      case 'schemes':
        return <SchemesScreen />;
      case 'grievances':
        return <GrievancesScreen />;
      case 'settings':
        return <SettingsScreen links={wide ? [] : nav.more.filter((k) => k !== 'settings').map((k) => ({ key: k, ...PAGES[k] }))} onGo={(k) => go(k as PageKey)} />;
    }
  };

  const openGrievances = data.grievances.filter((g) => g.status !== 'Resolved').length;

  if (wide) {
    return (
      <SafeArea style={[styles.safe, { flexDirection: 'row', backgroundColor: COLORS.brandDark }]}>
        <StatusBar style="light" />
        <View style={styles.sidebar}>
          <Brand light />
          <View style={{ flex: 1, gap: 2, marginTop: 20 }}>
            {reachable.map((key) => (
              <SideItem key={key} page={PAGES[key]} active={page === key} onPress={() => go(key)} count={key === 'grievances' ? openGrievances : 0} />
            ))}
          </View>
          <SideProfile />
        </View>
        <View style={{ flex: 1, backgroundColor: COLORS.surface }}>
          <SyncBar onOpen={() => go('settings')} />
          <View style={{ flex: 1 }}>{render()}</View>
        </View>
      </SafeArea>
    );
  }

  return (
    <SafeArea style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.topbar}>
        <Brand />
        <LanguageButton />
        {nav.more.includes('settings') && (
          <Pressable onPress={() => go('settings')} accessibilityRole="button" accessibilityLabel="Settings" style={styles.iconButton}>
            <Avatar name={session.name} size={34} />
          </Pressable>
        )}
      </View>
      <SyncBar onOpen={() => go('settings')} />
      <View style={{ flex: 1 }}>{render()}</View>
      <View style={styles.tabbar} accessibilityRole="tablist">
        {nav.tabs.map((key) => (
          <TabItem key={key} page={PAGES[key]} active={page === key} onPress={() => go(key)} />
        ))}
      </View>
    </SafeArea>
  );
}

function Brand({ light }: { light?: boolean }) {
  const { tr } = useLanguage();
  return (
    <View style={styles.brand}>
      <View style={[styles.mark, light && { backgroundColor: '#FFFFFF' }]}>
        <Icon name="people" size={18} color={light ? COLORS.brandDark : '#FFFFFF'} />
      </View>
      <Text v="heading" style={{ fontSize: 18 }} color={light ? '#FFFFFF' : COLORS.ink}>{tr('Sahaaya', 'സഹായ')}</Text>
    </View>
  );
}

function LanguageButton({ light }: { light?: boolean }) {
  const { data, setLanguage } = useStore();
  const next = data.language === 'en' ? 'ml' : 'en';
  return (
    <Pressable onPress={() => setLanguage(next)} accessibilityRole="button" accessibilityLabel={next === 'ml' ? 'മലയാളത്തിലേക്ക് മാറ്റുക' : 'Switch to English'} style={[styles.langButton, light && { borderColor: 'rgba(255,255,255,0.3)' }]}>
      <Text v="strong" style={{ fontSize: 13 }} color={light ? '#FFFFFF' : COLORS.brand}>{next === 'ml' ? 'മലയാളം' : 'English'}</Text>
    </Pressable>
  );
}

function SideItem({ page, active, onPress, count }: { page: Page; active: boolean; onPress: () => void; count: number }) {
  const { tr } = useLanguage();
  const color = active ? '#FFFFFF' : '#B9CDC9';
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityState={{ selected: active }} style={[styles.sideItem, active && { backgroundColor: 'rgba(255,255,255,0.13)' }]}>
      <Icon name={active ? page.activeIcon : page.icon} size={19} color={color} />
      <Text v="strong" style={{ flex: 1, fontSize: 14 }} color={color}>{tr(page.en, page.ml)}</Text>
      {count > 0 && <Text style={{ fontSize: 13 }} color={color}>{count}</Text>}
    </Pressable>
  );
}

function SideProfile() {
  const { session, signOut } = useStore();
  const { lang, tr } = useLanguage();
  return (
    <View style={{ gap: 12 }}>
      <LanguageButton light />
      <View style={styles.profile}>
        <Avatar name={session.name} size={34} />
        <View style={{ flex: 1 }}>
          <Text v="strong" style={{ fontSize: 14, lineHeight: 19 }} color="#FFFFFF" numberOfLines={1}>{session.name}</Text>
          <Text v="small" style={{ fontSize: 12, lineHeight: 16 }} color="#B9CDC9">{session.jobTitle ?? pick(lang, ROLE_TEXT[session.role])}{session.ward ? `, ${session.ward}` : ''}</Text>
        </View>
        <Pressable onPress={signOut} accessibilityRole="button" accessibilityLabel={tr('Sign out', 'സൈൻ ഔട്ട്')} style={styles.iconButton}>
          <Icon name="log-out-outline" size={20} color="#B9CDC9" />
        </Pressable>
      </View>
    </View>
  );
}

function TabItem({ page, active, onPress }: { page: Page; active: boolean; onPress: () => void }) {
  const { tr } = useLanguage();
  const color = active ? COLORS.brand : COLORS.muted;
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: active }} style={styles.tabItem}>
      <View style={[styles.tabMark, active && { backgroundColor: COLORS.accent }]} />
      <Icon name={active ? page.activeIcon : page.icon} size={22} color={color} />
      <Text style={{ fontSize: 11, lineHeight: 15, fontWeight: active ? '700' : '500' }} color={color} numberOfLines={1}>
        {tr(page.tabEn ?? page.en, page.tabMl ?? page.ml)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
  safe: { flex: 1, backgroundColor: COLORS.surface },
  sidebar: { width: 236, padding: 16, backgroundColor: COLORS.brandDark },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH, paddingHorizontal: 12, borderRadius: RADIUS.sm + 2 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 56, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, flexGrow: 1, minHeight: 34, maxHeight: 40 },
  mark: { width: 32, height: 32, borderRadius: 8, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  langButton: { minHeight: TOUCH, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, borderRadius: RADIUS.sm + 2, borderWidth: 1, borderColor: COLORS.lineStrong },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.surface, paddingTop: 6, paddingBottom: 8 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: TOUCH, gap: 2 },
  tabMark: { width: 24, height: 3, borderRadius: RADIUS.pill },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 84, alignItems: 'center', paddingHorizontal: 16 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 480, paddingHorizontal: 16, paddingVertical: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.ink },
});
