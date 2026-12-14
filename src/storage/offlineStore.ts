import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_RULES } from '../data/schemesCatalog';
import {
  SEED_APPLICATIONS,
  SEED_AUDIT_LOG,
  SEED_CHRONIC_FOLLOWUPS,
  SEED_GRIEVANCES,
  SEED_HOUSEHOLDS,
  SEED_MEMBERS,
  SEED_PREGNANCIES,
  SEED_REMINDERS,
  SEED_VACCINATIONS,
} from '../data/seedData';
import {
  Application,
  AuditLogEntry,
  ChronicFollowUp,
  EligibilityRule,
  Grievance,
  Household,
  Language,
  Member,
  OutboxItem,
  PregnancyRecord,
  ReminderLog,
  SchemeAlert,
  UserRole,
  VaccinationRecord,
} from '../types/models';

const STORAGE_KEY = '@sahaaya_ai_store_v1';
let memoryFallback: string | null = null;

async function safeGetItem(key: string): Promise<string | null> {
  try {
    if (AsyncStorage && typeof AsyncStorage.getItem === 'function') {
      return await AsyncStorage.getItem(key);
    }
  } catch {
    // Fallback to in-memory store when native AsyncStorage is unavailable
  }
  return memoryFallback;
}

async function safeSetItem(key: string, value: string): Promise<void> {
  memoryFallback = value;
  try {
    if (AsyncStorage && typeof AsyncStorage.setItem === 'function') {
      await AsyncStorage.setItem(key, value);
    }
  } catch {
    // Fallback to in-memory store when native AsyncStorage is unavailable
  }
}

export interface AppPersistedState {
  role: UserRole;
  language: Language;
  isOnline: boolean;
  households: Household[];
  members: Member[];
  rules: EligibilityRule[];
  applications: Application[];
  vaccinations: VaccinationRecord[];
  pregnancies: PregnancyRecord[];
  chronicFollowUps: ChronicFollowUp[];
  reminders: ReminderLog[];
  grievances: Grievance[];
  schemeAlerts: SchemeAlert[];
  outbox: OutboxItem[];
  auditLog: AuditLogEntry[];
}

export function createInitialState(): AppPersistedState {
  return {
    role: 'ASHA',
    language: 'en',
    isOnline: true,
    households: SEED_HOUSEHOLDS,
    members: SEED_MEMBERS,
    rules: DEFAULT_RULES,
    applications: SEED_APPLICATIONS,
    vaccinations: SEED_VACCINATIONS,
    pregnancies: SEED_PREGNANCIES,
    chronicFollowUps: SEED_CHRONIC_FOLLOWUPS,
    reminders: SEED_REMINDERS,
    grievances: SEED_GRIEVANCES,
    schemeAlerts: [],
    outbox: [],
    auditLog: SEED_AUDIT_LOG,
  };
}

export async function loadPersistedState(): Promise<AppPersistedState> {
  try {
    const raw = await safeGetItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppPersistedState>;
    const initial = createInitialState();
    return {
      ...initial,
      ...parsed,
    };
  } catch {
    return createInitialState();
  }
}

export async function savePersistedState(state: AppPersistedState): Promise<void> {
  try {
    await safeSetItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

export async function resetPersistedState(): Promise<AppPersistedState> {
  const fresh = createInitialState();
  await savePersistedState(fresh);
  return fresh;
}
