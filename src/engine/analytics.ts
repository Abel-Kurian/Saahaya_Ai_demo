import { AppData } from '../store/appData';
import { Scheme } from '../types/models';
import { ageInYears, daysBetween } from '../utils/dates';
import { allCareEvents, isOpen } from './careSchedule';
import { allMatches, applicationHealth } from './worklist';

export interface SchemeUptake {
  scheme: Scheme;
  eligible: number;
  applied: number;
  paid: number;
}

export interface WardSummary {
  ward: string;
  households: number;
  members: number;
  /** Vaccine doses already due that have been given. Null when no dose has fallen due yet. */
  dosesGivenPct: number | null;
  overdue: number;
  openGrievances: number;
  openTasks: number;
}

export interface WardReport {
  households: number;
  members: number;
  eligible: number;
  applied: number;
  paid: number;
  overdue: number;
  escalated: number;
  stuckApplications: number;
  openGrievances: number;
  oldestGrievanceDays: number;
  uptake: SchemeUptake[];
  wards: WardSummary[];
}

/** Ward totals only. No names leave this function. */
export function buildReport(data: AppData, today: string): WardReport {
  const matches = allMatches(data, today);
  const events = allCareEvents(data, today);
  const late = events.filter((e) => e.status === 'Overdue' || e.status === 'Escalated');
  const openGrievances = data.grievances.filter((g) => g.status !== 'Resolved');

  const uptake = data.schemes
    .map((scheme): SchemeUptake => {
      const rows = matches.filter((m) => m.result.scheme.id === scheme.id);
      // An application under way counts even if the person's facts have changed since.
      const apps = data.applications.filter((a) => a.schemeId === scheme.id && a.status !== 'recommended');
      return {
        scheme,
        eligible: rows.filter((m) => m.result.outcome === 'eligible' || (m.application && m.application.status !== 'recommended')).length,
        applied: apps.length,
        paid: apps.filter((a) => a.status === 'paid').length,
      };
    })
    .filter((u) => u.eligible > 0 && u.scheme.availability === 'open' && !u.scheme.noApplication)
    .sort((a, b) => b.eligible - b.applied - (a.eligible - a.applied) || b.eligible - a.eligible);

  const wards = Array.from(new Set(data.households.map((h) => h.ward)))
    .sort()
    .map((ward): WardSummary => {
      const ids = new Set(data.households.filter((h) => h.ward === ward).map((h) => h.id));
      const wardEvents = events.filter((e) => ids.has(e.householdId));
      const people = data.members.filter((m) => ids.has(m.householdId));
      const underFive = new Set(people.filter((m) => ageInYears(m.dob, today) < 5).map((m) => m.id));
      const due = wardEvents.filter(
        (e) => e.kind === 'vaccine' && underFive.has(e.memberId) && e.dueDate <= today && !e.waitingFor
      );
      const given = due.filter((e) => e.status === 'Given').length;
      return {
        ward,
        households: ids.size,
        members: people.length,
        dosesGivenPct: due.length ? Math.round((given / due.length) * 100) : null,
        overdue: wardEvents.filter((e) => e.status === 'Overdue' || e.status === 'Escalated').length,
        openGrievances: openGrievances.filter((g) => ids.has(g.householdId)).length,
        openTasks: wardEvents.filter(isOpen).length,
      };
    });

  const sum = (key: 'eligible' | 'applied' | 'paid') => uptake.reduce((s, u) => s + u[key], 0);
  return {
    households: data.households.length,
    members: data.members.length,
    eligible: sum('eligible'),
    applied: sum('applied'),
    paid: sum('paid'),
    overdue: late.length,
    escalated: late.filter((e) => e.status === 'Escalated').length,
    stuckApplications: data.applications.filter((a) => applicationHealth(a, data, today).stuck).length,
    openGrievances: openGrievances.length,
    oldestGrievanceDays: Math.max(0, ...openGrievances.map((g) => daysBetween(g.createdAt, today))),
    uptake,
    wards,
  };
}
