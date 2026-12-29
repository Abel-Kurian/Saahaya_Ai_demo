import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppData, createInitialData, refreshReminders } from '../store/appData';
import { todayISO } from '../utils/dates';
import { ChunkedStore } from './chunks';

/** The signed-in person is left out on purpose: closing the app signs them out. */
type Saved = Omit<AppData, 'session'>;
const FIELDS: (keyof Saved)[] = [
  'version', 'language', 'isOnline', 'clockOffset', 'households', 'members', 'schemes', 'rules', 'applications', 'chronicFollowUps',
  'reminders', 'grievances', 'schemeAlerts', 'outbox', 'auditLog',
];

const store = new ChunkedStore<Saved>(AsyncStorage, '@sahaaya_v3', FIELDS);
/** Versions before accounts kept everything, including the chosen role, in one value. */
const OLD_KEY = '@sahaaya_ai_store_v2';

export async function loadData(): Promise<AppData> {
  try {
    let saved = await store.load();
    if (!saved) {
      const old = await AsyncStorage.getItem(OLD_KEY);
      // Scheme facts were corrected in this version, so the old copy of those is not carried over.
      if (old) saved = { ...(JSON.parse(old) as Saved), schemes: createInitialData().schemes, rules: createInitialData().rules };
    }
    if (!saved || !Array.isArray(saved.households)) return createInitialData();
    return refreshReminders({ ...saved, session: null }, todayISO(saved.clockOffset));
  } catch {
    return createInitialData();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** Returns false when the device refused to save, so the app can tell the user. */
export function saveData({ session: _session, ...data }: AppData): Promise<boolean> {
  const next = last.then(async () => {
    try {
      await store.save(data);
      await AsyncStorage.removeItem(OLD_KEY);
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
  await store.clear();
}
