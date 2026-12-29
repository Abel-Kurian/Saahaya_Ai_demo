import { DEFAULT_RULES, SCHEMES_CATALOG } from '../data/schemesCatalog';
import { buildSeed } from '../data/seedData';
import { allCareEvents, runReminders } from '../engine/careSchedule';
import { Session } from '../engine/permissions';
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
  ReminderLog,
  Scheme,
  SchemeAlert,
} from '../types/models';
import { todayISO } from '../utils/dates';

/** Everything the app stores on the device. Due dates, statuses and matches are worked out from this. */
export interface AppData {
  version: 2;
  session: Session | null;
  language: Language;
  isOnline: boolean;
  /** Demo clock: days added to the real date. */
  clockOffset: number;
  households: Household[];
  members: Member[];
  schemes: Scheme[];
  rules: EligibilityRule[];
  applications: Application[];
  chronicFollowUps: ChronicFollowUp[];
  reminders: ReminderLog[];
  grievances: Grievance[];
  schemeAlerts: SchemeAlert[];
  outbox: OutboxItem[];
  auditLog: AuditLogEntry[];
}

/** Brings reminders up to date. Safe to call as often as needed. */
export function refreshReminders(data: AppData, today: string): AppData {
  return { ...data, reminders: runReminders(data.reminders, allCareEvents(data, today), data.members, data.households, today) };
}

/** A new device: the scheme list and its rules, and no families. */
export function createEmptyData(): AppData {
  return {
    version: 2,
    session: null,
    language: 'en',
    isOnline: true,
    clockOffset: 0,
    households: [],
    members: [],
    applications: [],
    chronicFollowUps: [],
    grievances: [],
    schemes: SCHEMES_CATALOG,
    rules: DEFAULT_RULES,
    reminders: [],
    schemeAlerts: [],
    outbox: [],
    auditLog: [],
  };
}

/** Schemes added to the app since this device last saved. Rules the admin has edited are left alone. */
export function addNewSchemes<T extends Pick<AppData, 'schemes' | 'rules'>>(data: T): T {
  const known = new Set(data.schemes.map((s) => s.id));
  const added = SCHEMES_CATALOG.filter((s) => !known.has(s.id));
  if (added.length === 0) return data;
  return { ...data, schemes: [...data.schemes, ...added], rules: [...data.rules, ...DEFAULT_RULES.filter((r) => !known.has(r.schemeId))] };
}

/** Takes every family off the device. Schemes, published rules and the audit log stay. */
export function removeFamilies(data: AppData, today: string = todayISO()): AppData {
  const { session, language, isOnline, clockOffset, schemes, rules, auditLog } = data;
  const entry: AuditLogEntry = {
    id: `aud_${Date.now().toString(36)}_clear`,
    actorRole: session?.role ?? 'ADMIN',
    actorName: session?.name,
    action: 'Removed all families',
    details: `${data.households.length} households on ${today}`,
    timestamp: new Date().toISOString(),
  };
  return { ...createEmptyData(), session, language, isOnline, clockOffset, schemes, rules, auditLog: [entry, ...auditLog] };
}

/** A fresh start with the sample families from seedData.ts. After loading they are ordinary records. */
export function createInitialData(today: string = todayISO()): AppData {
  return refreshReminders({ ...createEmptyData(), ...buildSeed(today) }, today);
}
