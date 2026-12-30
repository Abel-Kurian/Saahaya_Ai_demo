import AsyncStorage from '@react-native-async-storage/async-storage';
import { usesServer } from '../platform/server';
import { addNewSchemes, AppData, createEmptyData, refreshReminders } from '../store/appData';
import { todayISO } from '../utils/dates';
import { ChunkedStore } from './chunks';
import { openDatabase } from './database';
import { SqlStore } from './sqlStore';

/** The signed-in person is left out on purpose: closing the app signs them out. */
type Saved = Omit<AppData, 'session'>;
const FIELDS: (keyof Saved)[] = [
  'version', 'language', 'isOnline', 'clockOffset', 'households', 'members', 'schemes', 'rules', 'applications', 'chronicFollowUps',
  'reminders', 'grievances', 'schemeAlerts', 'outbox', 'auditLog', 'server',
];

/** Browser storage. Phones used it too before SQLite, so their records are moved across on first opening. */
const basic = new ChunkedStore<Saved>(AsyncStorage, usesServer ? '@sahaaya_server_v1' : '@sahaaya_v3', FIELDS);
/** Versions before accounts kept everything, including the chosen role, in one value. */
const OLD_KEY = '@sahaaya_ai_store_v2';

let sql: SqlStore<Saved> | null = null;
/** Set when saved records exist but could not be read. Saving is refused then, so they are not overwritten. */
let unreadable = false;

export const usesSqlite = () => sql !== null;
export const savedDataUnreadable = () => unreadable;

async function loadBasic(): Promise<Saved | null> {
  const saved = await basic.load();
  if (saved) return saved;
  const old = usesServer ? null : await AsyncStorage.getItem(OLD_KEY);
  if (!old) return null;
  // Scheme facts were corrected in this version, so the old copy of those is not carried over.
  const { schemes, rules } = createEmptyData();
  return { ...(JSON.parse(old) as Saved), schemes, rules };
}

/** The records on this device. A new device starts with the scheme list and no families. */
export async function loadData(): Promise<AppData> {
  try {
    const db = await openDatabase();
    let saved: Saved | null = null;
    if (db) {
      const store = new SqlStore<Saved>(db, FIELDS);
      await store.prepare();
      saved = await store.load();
      if (!saved) {
        saved = await loadBasic();
        if (saved) {
          await store.save(saved);
          await basic.clear();
          if (!usesServer) await AsyncStorage.removeItem(OLD_KEY);
        }
      }
      sql = store;
    } else {
      saved = await loadBasic();
    }
    if (!saved || !Array.isArray(saved.households)) return createEmptyData();
    const data: AppData = { ...saved, server: saved.server ?? undefined, session: null };
    // With a server, the scheme list comes from there.
    return refreshReminders(data.server ? data : addNewSchemes(data), todayISO(saved.clockOffset));
  } catch {
    unreadable = true;
    return createEmptyData();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** Returns false when the device refused to save, so the app can tell the user. */
export function saveData({ session: _session, ...data }: AppData): Promise<boolean> {
  const next = last.then(async () => {
    if (unreadable) return false;
    try {
      if (sql) {
        await sql.save(data);
      } else {
        await basic.save(data);
        if (!usesServer) await AsyncStorage.removeItem(OLD_KEY);
      }
      return true;
    } catch {
      return false;
    }
  });
  last = next;
  return next;
}

export async function eraseData(): Promise<void> {
  await last;
  if (!sql) {
    const db = await openDatabase();
    if (db) {
      const store = new SqlStore<Saved>(db, FIELDS);
      await store.prepare();
      sql = store;
    }
  }
  await sql?.clear();
  await basic.clear();
  if (!usesServer) await AsyncStorage.removeItem(OLD_KEY);
  unreadable = false;
}
