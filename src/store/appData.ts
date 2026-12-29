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

export function createInitialData(today: string = todayISO()): AppData {
  const seed = buildSeed(today);
  return refreshReminders(
    {
      version: 2,
      session: null,
      language: 'en',
      isOnline: true,
      clockOffset: 0,
      ...seed,
      schemes: SCHEMES_CATALOG,
      rules: DEFAULT_RULES,
      reminders: [],
      schemeAlerts: [],
      outbox: [],
      auditLog: [],
    },
    today
  );
}
