import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { can, Permission, scopeData, Session } from '../engine/permissions';
import { Account } from '../auth/accounts';
import { eraseAccounts } from '../auth/service';
import { eraseData, loadData, saveData, savedDataUnreadable } from '../storage/offlineStore';
import { Language } from '../types/models';
import { todayISO } from '../utils/dates';
import { LanguageContext } from '../utils/i18n';
import { householdFromCode } from '../utils/qr';
import { AppData, createEmptyData, createInitialData, refreshReminders, removeFamilies } from './appData';

interface Store {
  /** What the signed-in person may see. Screens read this and nothing else. */
  data: AppData;
  session: Session;
  today: string;
  allowed: (p: Permission) => boolean;
  /** Runs an action on the full data. Shows the message if anything changed. */
  run: (action: (data: AppData, today: string) => AppData, message?: string) => void;
  signOut: () => void;
  setLanguage: (lang: Language) => void;
  toggleOnline: () => void;
  advanceDay: (days: number) => void;
  /** Replaces everything on the device with the sample families. */
  loadSamples: () => void;
  removeFamilies: () => void;
  notify: (message: string) => void;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside AppStoreProvider');
  return store;
}

export interface Gate {
  onSignedIn: (account: Account) => void;
  /** Adds the sample families to a device that has none. */
  addSamples: () => void;
  /** The family with this card code and phone number, if both are right. */
  findFamily: (code: string, phone: string) => string | undefined;
  lang: Language;
  onLanguage: (l: Language) => void;
  /** Removes every account and every record from this device. */
  eraseDevice: () => Promise<void>;
  /** Shown when the app signed someone out by itself. */
  timedOut: boolean;
}

/** Signs people out after this long without a tap or key press. */
const IDLE_LIMIT_MS = 15 * 60_000;

interface ProviderProps {
  children: React.ReactNode;
  loading: React.ReactNode;
  signedOut: (gate: Gate) => React.ReactNode;
  toast: (message: string) => React.ReactNode;
}

export function AppStoreProvider({ children, loading, signedOut, toast }: ProviderProps) {
  const [full, setFull] = useState<AppData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), 3200);
  }, []);

  useEffect(() => {
    loadData().then(setFull);
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (!full) return;
    saveData(full).then((ok) => {
      if (ok) return;
      if (savedDataUnreadable()) return notify(full.language === 'ml' ? 'സേവ് ചെയ്ത വിവരങ്ങൾ തുറക്കാനായില്ല. ആപ്പ് അടച്ച് വീണ്ടും തുറക്കുക.' : 'Your saved records could not be opened. They have not been changed. Close the app and open it again.');
      notify(full.language === 'ml' ? 'ഈ ഉപകരണത്തിൽ സേവ് ചെയ്യാനായില്ല.' : 'Could not save on this device. Free up some space and try again.');
    });
  }, [full, notify]);

  const [timedOut, setTimedOut] = useState(false);
  const lastActive = useRef(Date.now());
  const signedIn = !!full?.session;
  useEffect(() => {
    if (!signedIn) return;
    lastActive.current = Date.now();
    const touch = () => (lastActive.current = Date.now());
    const check = () => {
      if (Date.now() - lastActive.current < IDLE_LIMIT_MS) return;
      setTimedOut(true);
      setFull((d) => (d ? { ...d, session: null } : d));
    };
    const every = setInterval(check, 15_000);
    // Checked at once when the app comes back, because timers stop in the background.
    const state = AppState.addEventListener('change', (s) => s === 'active' && check());
    if (Platform.OS === 'web') document.addEventListener('keydown', touch);
    return () => {
      clearInterval(every);
      state.remove();
      if (Platform.OS === 'web') document.removeEventListener('keydown', touch);
    };
  }, [signedIn]);

  const today = todayISO(full?.clockOffset ?? 0);
  const session = full?.session ?? null;
  const scoped = useMemo(() => (full && session ? scopeData(full, session) : null), [full, session]);

  const patch = useCallback((change: Partial<AppData>) => setFull((d) => (d ? { ...d, ...change } : d)), []);
  const store = useMemo<Store | null>(() => {
    if (!full || !session || !scoped) return null;
    return {
      data: scoped,
      session,
      today,
      allowed: (p) => can(session.role, p),
      run: (action, text) => {
        const next = action(full, today);
        if (next === full) return;
        setFull(next);
        if (text) notify(text);
      },
      signOut: () => patch({ session: null }),
      setLanguage: (language) => patch({ language }),
      toggleOnline: () => patch({ isOnline: !full.isOnline }),
      advanceDay: (days) => {
        const clockOffset = Math.max(0, full.clockOffset + days);
        setFull(refreshReminders({ ...full, clockOffset }, todayISO(clockOffset)));
      },
      loadSamples: () =>
        setFull({
          ...createInitialData(), session, language: full.language,
          auditLog: [{ id: `aud_${Date.now().toString(36)}_samples`, actorRole: session.role, actorName: session.name, action: 'Loaded sample families', details: `Replaced ${full.households.length} households`, timestamp: new Date().toISOString() }, ...full.auditLog],
        }),
      removeFamilies: () => setFull(removeFamilies(full, today)),
      notify,
    };
  }, [full, session, scoped, today, notify, patch]);

  if (!full) return <>{loading}</>;
  return (
    <LanguageContext.Provider value={full.language}>
      <View
        style={{ flex: 1 }}
        onStartShouldSetResponderCapture={() => {
          lastActive.current = Date.now();
          return false;
        }}
      >
      {store ? (
        <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
      ) : (
        signedOut({
          onSignedIn: (a) => {
            setTimedOut(false);
            patch({ session: { accountId: a.id, role: a.role, name: a.name, jobTitle: a.jobTitle, ward: a.ward, householdId: a.householdId } });
          },
          addSamples: () => setFull((d) => (d && d.households.length === 0 ? { ...createInitialData(), session: d.session, language: d.language } : d)),
          findFamily: (code, phone) => {
            const id = (householdFromCode(code) ?? code.trim()).toLowerCase();
            return full.households.find((h) => h.id.toLowerCase() === id && h.phone !== '' && h.phone === phone.trim())?.id;
          },
          lang: full.language,
          onLanguage: (language) => patch({ language }),
          eraseDevice: async () => {
            await eraseAccounts();
            await eraseData();
            setTimedOut(false);
            setFull({ ...createEmptyData(), language: full.language });
          },
          timedOut,
        })
      )}
      {message && toast(message)}
      </View>
    </LanguageContext.Provider>
  );
}
