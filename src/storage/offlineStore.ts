import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppData, createInitialData, refreshReminders } from '../store/appData';
import { todayISO } from '../utils/dates';

/** Version 2 has a new record layout, so it uses its own key and leaves any version 1 data alone. */
const STORAGE_KEY = '@sahaaya_ai_store_v2';

export async function loadData(): Promise<AppData> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    const saved = JSON.parse(raw) as AppData;
    if (saved.version !== 2 || !Array.isArray(saved.households)) return createInitialData();
    return refreshReminders(saved, todayISO(saved.clockOffset));
  } catch {
    return createInitialData();
  }
}

/** Returns false when the device refused to save, so the app can tell the user. */
export async function saveData(data: AppData): Promise<boolean> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
