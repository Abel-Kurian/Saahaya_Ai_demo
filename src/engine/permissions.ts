import { AppData } from '../store/appData';
import { UserRole } from '../types/models';

export type Permission =
  | 'household.view'
  | 'household.edit'
  | 'application.update'
  | 'care.view'
  | 'care.update'
  | 'rules.edit'
  | 'grievance.create'
  | 'grievance.resolve'
  | 'analytics.view'
  | 'audit.view'
  | 'accounts.manage';

const GRANTS: Record<UserRole, Permission[]> = {
  ASHA: ['household.view', 'household.edit', 'application.update', 'care.view', 'care.update', 'grievance.create', 'accounts.manage'],
  HI: ['care.view', 'care.update', 'analytics.view'],
  // The panchayat works with ward totals. It never opens a household record.
  ADMIN: ['rules.edit', 'grievance.resolve', 'analytics.view', 'audit.view', 'accounts.manage'],
  CITIZEN: ['household.view', 'care.view', 'grievance.create'],
};

export function can(role: UserRole, permission: Permission): boolean {
  return GRANTS[role].includes(permission);
}

export interface Session {
  accountId?: string;
  role: UserRole;
  name: string;
  jobTitle?: string;
  ward?: string;
  householdId?: string;
}

/**
 * Cuts the data down to what the signed-in person may see: an ASHA worker's own ward, a citizen's own
 * household. This is the on-device half of access control; the server must enforce the same limits.
 */
export function scopeData(data: AppData, session: Session): AppData {
  const visible = data.households.filter((h) => {
    if (session.role === 'ASHA') return h.ward === session.ward;
    if (session.role === 'CITIZEN') return h.id === session.householdId;
    return true;
  });
  const ids = new Set(visible.map((h) => h.id));
  const inScope = <T extends { householdId: string }>(rows: T[]) => rows.filter((r) => ids.has(r.householdId));
  return {
    ...data,
    households: visible,
    members: inScope(data.members),
    applications: inScope(data.applications),
    chronicFollowUps: inScope(data.chronicFollowUps),
    reminders: inScope(data.reminders).filter((r) => session.role !== 'CITIZEN' || r.level === 1),
    // With a server the admin gets complaints but no families to match them to.
    grievances: data.server ? data.grievances : inScope(data.grievances),
    schemeAlerts:
      session.role === 'ADMIN'
        ? data.schemeAlerts
        : data.schemeAlerts.map((a) => ({ ...a, newlyEligible: inScope(a.newlyEligible) })),
    auditLog: can(session.role, 'audit.view') ? data.auditLog : [],
  };
}
