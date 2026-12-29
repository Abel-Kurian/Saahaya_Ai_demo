import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { can, Permission, scopeData, Session } from '../engine/permissions';
import { loadData, saveData } from '../storage/offlineStore';
import { Language } from '../types/models';
import { todayISO } from '../utils/dates';
import { LanguageContext } from '../utils/i18n';
import { AppData, createInitialData, refreshReminders } from './appData';

interface Store {
  /** What the signed-in person may see. Screens read this and nothing else. */
  data: AppData;
  session: Session;
  today: string;
  allowed: (p: Permission) => boolean;
  /** Runs an action on the full data. Shows the message if anything changed. */
  run: (action: (data: AppData, today: string) => AppData, message?: string) => void;
  signIn: (session: Session) => void;
  signOut: () => void;
  setLanguage: (lang: Language) => void;
  toggleOnline: () => void;
  advanceDay: (days: number) => void;
  resetDemo: () => void;
  notify: (message: string) => void;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside AppStoreProvider');
  return store;
}

interface ProviderProps {
  children: React.ReactNode;
  loading: React.ReactNode;
  signedOut: (signIn: (s: Session) => void, lang: Language, setLanguage: (l: Language) => void) => React.ReactNode;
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
      if (!ok) notify(full.language === 'ml' ? 'ഈ ഉപകരണത്തിൽ സേവ് ചെയ്യാനായില്ല.' : 'Could not save on this device. Free up some space and try again.');
    });
  }, [full, notify]);

  const today = todayISO(full?.clockOffset ?? 0);
  const session = full?.session ?? null;
  const scoped = useMemo(() => (full && session ? scopeData(full, session) : null), [full, session]);

  const store = useMemo<Store | null>(() => {
    if (!full || !session || !scoped) return null;
    const patch = (change: Partial<AppData>) => setFull((d) => (d ? { ...d, ...change } : d));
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
      signIn: (s) => patch({ session: s }),
      signOut: () => patch({ session: null }),
      setLanguage: (language) => patch({ language }),
      toggleOnline: () => patch({ isOnline: !full.isOnline }),
      advanceDay: (days) => {
        const clockOffset = Math.max(0, full.clockOffset + days);
        setFull(refreshReminders({ ...full, clockOffset }, todayISO(clockOffset)));
      },
      resetDemo: () => setFull({ ...createInitialData(), session, language: full.language }),
      notify,
    };
  }, [full, session, scoped, today, notify]);

  if (!full) return <>{loading}</>;
  return (
    <LanguageContext.Provider value={full.language}>
      {store ? (
        <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
      ) : (
        signedOut(
          (s) => setFull({ ...full, session: s }),
          full.language,
          (language) => setFull({ ...full, language })
        )
      )}
      {message && toast(message)}
    </LanguageContext.Provider>
  );
}
