import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { can, Permission, scopeData, Session } from '../engine/permissions';
import { Account } from '../auth/accounts';
import { eraseAccounts, forgetSignIn } from '../auth/service';
import { callServer, usesServer } from '../platform/server';
import { eraseData, loadData, saveData, savedDataUnreadable } from '../storage/offlineStore';
import { changes, newServerState, sync, unsent } from '../sync/sync';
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
  /** Changes saved here that the server does not have yet. Always 0 without a server. */
  waiting: number;
  syncNow: () => Promise<void>;
  /** For the panchayat's decisions, which need the server to answer at once. True if it agreed. Null without a server. */
  ask: ((method: string, path: string, body: unknown, done: string) => Promise<boolean>) | null;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside AppStoreProvider');
  return store;
}

export interface Gate {
  onSignedIn: (account: Account) => void | Promise<void>;
  /** Adds the sample families to a device that has none. */
  addSamples: () => void;
  /** The family with this card code and phone number, if both are right. */
  findFamily: (code: string, phone: string) => string | undefined;
  lang: Language;
  onLanguage: (l: Language) => void;
  /** Removes every account and every record from this device. */
  eraseDevice: () => Promise<void>;
  /** Someone whose changes on this device have not been sent. Nobody else can sign in until they are. */
  unsent?: { username: string; count: number };
  /** Shown when the app signed someone out by itself. */
  timedOut: boolean;
}

/** Signs people out after this long without a tap or key press. */
const IDLE_LIMIT_MS = 15 * 60_000;
/** How often to look for other people's changes. Anything waiting to be sent is tried every minute. */
const REFRESH_MS = 5 * 60_000;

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
  /** The newest data, for work that carries on while the screen changes. Every change goes through `change`. */
  const latest = useRef<AppData | null>(null);
  const change = useCallback((f: (d: AppData) => AppData) => {
    if (!latest.current) return;
    latest.current = f(latest.current);
    setFull(latest.current);
  }, []);

  const notify = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), 3200);
  }, []);

  useEffect(() => {
    loadData().then((d) => {
      latest.current = d;
      setFull(d);
    });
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
      change((d) => ({ ...d, session: null }));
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
  }, [signedIn, change]);

  const running = useRef<Promise<void> | null>(null);
  const wanted = useRef(false);
  const lastSync = useRef(0);
  const syncNow = useCallback((): Promise<void> => {
    wanted.current = usesServer;
    running.current ??= (async () => {
      while (wanted.current) {
        wanted.current = false;
        const id = latest.current?.server?.accountId;
        if (!id) return;
        // If someone else has signed in meanwhile, the answer is not for them.
        const result = await sync(() => latest.current!, (f) => change((d) => (d.server?.accountId === id ? f(d) : d)), callServer, () => todayISO());
        if (latest.current?.server?.accountId !== id) continue;
        if (result === 'done') lastSync.current = Date.now();
        if (result === 'signed_out') {
          await forgetSignIn();
          const ml = latest.current.language === 'ml';
          notify(ml ? 'നിങ്ങളുടെ സൈൻ ഇൻ അവസാനിച്ചു. വീണ്ടും സൈൻ ഇൻ ചെയ്യുക.' : 'Your sign-in has ended. Sign in again. Nothing on this device was lost.');
        }
        change((d) => ({ ...d, isOnline: result !== 'offline', session: result === 'signed_out' ? null : d.session }));
      }
    })().finally(() => (running.current = null));
    return running.current;
  }, [change, notify]);

  useEffect(() => {
    if (!signedIn || !usesServer) return;
    syncNow();
    const every = setInterval(() => {
      const d = latest.current!;
      if (!d.isOnline || Date.now() - lastSync.current > REFRESH_MS || changes(d).some((c) => !d.server!.problems[c.key])) syncNow();
    }, 60_000);
    const state = AppState.addEventListener('change', (s) => s === 'active' && syncNow());
    return () => {
      clearInterval(every);
      state.remove();
    };
  }, [signedIn, syncNow]);
  const soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useMemo(() => (full ? unsent(full) : 0), [full]);

  const today = todayISO(full?.clockOffset ?? 0);
  const session = full?.session ?? null;
  const scoped = useMemo(() => (full && session ? scopeData(full, session) : null), [full, session]);

  const patch = useCallback((part: Partial<AppData>) => change((d) => ({ ...d, ...part })), [change]);
  const store = useMemo<Store | null>(() => {
    if (!full || !session || !scoped) return null;
    return {
      data: scoped,
      session,
      today,
      allowed: (p) => can(session.role, p),
      run: (action, text) => {
        const before = latest.current!;
        const next = action(before, today);
        if (next === before) return;
        change(() => next);
        if (text) notify(text);
        clearTimeout(soon.current);
        // Saved on the device first. A short wait lets quick taps go together.
        if (usesServer) soon.current = setTimeout(syncNow, 1500);
      },
      signOut: async () => {
        patch({ session: null });
        if (!usesServer) return;
        const ml = full.language === 'ml';
        const left = unsent(latest.current!) > 0 || (await callServer('POST', '/sign-out', {})).status === 0;
        if (latest.current?.session) return;
        if (left) return notify(ml ? 'അയയ്ക്കാത്ത വിവരങ്ങൾ ഈ ഉപകരണത്തിൽ സൂക്ഷിക്കുന്നു. കണക്ഷനുള്ളപ്പോൾ വീണ്ടും സൈൻ ഇൻ ചെയ്യുക.' : 'Signed out. Your records stay on this device until you sign in again with a connection.');
        // Everything is on the server, so nobody's records are left behind on this device.
        await forgetSignIn();
        change((d) => ({ ...createEmptyData(), language: d.language }));
      },
      setLanguage: (language) => patch({ language }),
      toggleOnline: () => patch({ isOnline: !full.isOnline }),
      advanceDay: (days) => {
        const clockOffset = Math.max(0, full.clockOffset + days);
        change((d) => refreshReminders({ ...d, clockOffset }, todayISO(clockOffset)));
      },
      loadSamples: () =>
        change(() => ({
          ...createInitialData(), session, language: full.language,
          auditLog: [{ id: `aud_${Date.now().toString(36)}_samples`, actorRole: session.role, actorName: session.name, action: 'Loaded sample families', details: `Replaced ${full.households.length} households`, timestamp: new Date().toISOString() }, ...full.auditLog],
        })),
      removeFamilies: () => change((d) => removeFamilies(d, today)),
      notify,
      waiting,
      syncNow,
      ask: !usesServer ? null : async (method, path, body, done) => {
        const r = await callServer(method, path, body);
        const ml = full.language === 'ml';
        if (r.status === 200) notify(done);
        else if (r.status === 0) notify(ml ? 'സെർവറുമായി ബന്ധപ്പെടാനായില്ല. ഒന്നും മാറ്റിയിട്ടില്ല.' : 'The server can’t be reached. Nothing was changed.');
        else if (r.status === 409) notify(ml ? 'മറ്റൊരാൾ ഇത് ആദ്യം മാറ്റി. പുതിയ വിവരം നോക്കി വീണ്ടും ശ്രമിക്കുക.' : 'Someone else changed this first. Look at the new version, then try again.');
        else notify(ml ? 'സെർവർ ഇത് സ്വീകരിച്ചില്ല. ഒന്നും മാറ്റിയിട്ടില്ല.' : 'The server did not accept this. Nothing was changed.');
        await syncNow();
        return r.status === 200;
      },
    };
  }, [full, session, scoped, today, notify, patch, change, waiting, syncNow]);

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
          onSignedIn: async (a) => {
            setTimedOut(false);
            if (usesServer && latest.current?.server?.accountId !== a.id) {
              change((d) => ({ ...createEmptyData(), language: d.language, server: newServerState(a) }));
              await syncNow();
            }
            patch({ session: { accountId: a.id, role: a.role, name: a.name, jobTitle: a.jobTitle, ward: a.ward, householdId: a.householdId } });
          },
          addSamples: () => change((d) => (d.households.length === 0 ? { ...createInitialData(), session: d.session, language: d.language } : d)),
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
            change((d) => ({ ...createEmptyData(), language: d.language }));
          },
          unsent: full.server && waiting > 0 ? { username: full.server.username, count: waiting } : undefined,
          timedOut,
        })
      )}
      {message && toast(message)}
      </View>
    </LanguageContext.Provider>
  );
}
