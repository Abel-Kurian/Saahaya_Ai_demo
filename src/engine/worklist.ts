import { AppData } from '../store/appData';
import { Application, CareEvent, EligibilityResult, Household, Member, Scheme } from '../types/models';
import { daysBetween } from '../utils/dates';
import { allCareEvents, isOpen } from './careSchedule';
import { documentState } from './documents';
import { activeRuleFor, evaluateMemberAllSchemes } from './eligibilityEngine';

/** Days an application may sit in one stage before it is flagged. */
export const STUCK_AFTER_DAYS = 30;

export interface ApplicationHealth {
  daysInStage: number;
  missingDocs: string[];
  expiredDocs: string[];
  stuck: boolean;
}

export function applicationHealth(app: Application, data: Pick<AppData, 'members' | 'rules'>, today: string): ApplicationHealth {
  const member = data.members.find((m) => m.id === app.memberId);
  const rule = activeRuleFor(app.schemeId, data.rules, today);
  const last = app.history[app.history.length - 1];
  const daysInStage = last ? Math.max(0, daysBetween(last.on, today)) : 0;
  const early = app.status === 'recommended' || app.status === 'applied';
  const states = early && member && rule ? rule.docs.map((d) => ({ d, s: documentState(d, member.documents, today) })) : [];
  return {
    daysInStage,
    missingDocs: states.filter((x) => x.s === 'missing').map((x) => x.d),
    expiredDocs: states.filter((x) => x.s === 'expired').map((x) => x.d),
    stuck: app.status !== 'paid' && daysInStage > STUCK_AFTER_DAYS,
  };
}

/** Groups rows by a key once, instead of searching the whole list for every household. */
export function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const list = out.get(key(row));
    if (list) list.push(row);
    else out.set(key(row), [row]);
  }
  return out;
}

export interface Match {
  household: Household;
  member: Member;
  result: EligibilityResult;
  application?: Application;
}

export function findApplication(apps: Application[], scheme: Scheme, member: Member): Application | undefined {
  return apps.find(
    (a) => a.schemeId === scheme.id && (scheme.perHousehold ? a.householdId === member.householdId : a.memberId === member.id)
  );
}

/** Every scheme result in scope. A household-wide scheme is listed once per household, not once per person. */
export function allMatches(data: AppData, today: string): Match[] {
  const out: Match[] = [];
  const seen = new Map<string, number>();
  const rank = { eligible: 2, missing_info: 1, not_eligible: 0 };
  const peopleOf = groupBy(data.members, (m) => m.householdId);
  const appsOf = groupBy(data.applications, (a) => a.householdId);
  // Rules are the same for everyone, so pick the ones in force once.
  const rules = data.schemes.flatMap((s) => activeRuleFor(s.id, data.rules, today) ?? []);
  for (const household of data.households) {
    const people = peopleOf.get(household.id) ?? [];
    const apps = appsOf.get(household.id) ?? [];
    for (const member of people) {
      for (const result of evaluateMemberAllSchemes(member, household, data.schemes, rules, { today, householdMembers: people, unranked: true })) {
        const match: Match = { household, member, result, application: findApplication(apps, result.scheme, member) };
        if (!result.scheme.perHousehold) {
          out.push(match);
          continue;
        }
        const key = `${household.id}:${result.scheme.id}`;
        const at = seen.get(key);
        if (at === undefined) {
          seen.set(key, out.length);
          out.push(match);
        } else if (rank[result.outcome] > rank[out[at].result.outcome]) {
          out[at] = match;
        }
      }
    }
  }
  return out;
}

export type TaskKind = 'care' | 'stuck' | 'documents' | 'apply' | 'missing';

export interface VisitTask {
  id: string;
  kind: TaskKind;
  member: Member;
  /** 3 is most urgent. */
  priority: 1 | 2 | 3;
  event?: CareEvent;
  application?: Application;
  scheme?: Scheme;
  count?: number;
  docs?: string[];
  days?: number;
}

export interface HouseholdVisit {
  household: Household;
  tasks: VisitTask[];
  priority: 1 | 2 | 3;
}

/** Groups everything outstanding by household, so one visit covers it all. Most urgent first. */
export function buildVisitPlan(data: AppData, today: string): HouseholdVisit[] {
  const eventsOf = groupBy(allCareEvents(data, today).filter(isOpen), (e) => e.householdId);
  const matchesOf = groupBy(allMatches(data, today), (x) => x.member.id);
  const peopleOf = groupBy(data.members, (m) => m.householdId);
  const appsOf = groupBy(data.applications, (a) => a.householdId);

  const visits = data.households.map((household): HouseholdVisit => {
    const people = peopleOf.get(household.id) ?? [];
    const apps = appsOf.get(household.id) ?? [];
    const byId = (id: string) => people.find((m) => m.id === id);
    const tasks: VisitTask[] = [];

    for (const event of eventsOf.get(household.id) ?? []) {
      const member = byId(event.memberId);
      if (member) tasks.push({ id: event.id, kind: 'care', member, event, priority: event.level === 3 ? 3 : event.level === 2 ? 2 : 1 });
    }

    for (const app of apps.filter((a) => a.status !== 'paid')) {
      const member = byId(app.memberId);
      if (!member) continue;
      const scheme = data.schemes.find((s) => s.id === app.schemeId);
      const health = applicationHealth(app, { members: people, rules: data.rules }, today);
      const docs = [...health.missingDocs, ...health.expiredDocs];
      if (docs.length > 0) tasks.push({ id: `${app.id}:docs`, kind: 'documents', member, application: app, scheme, docs, priority: health.stuck ? 2 : 1 });
      else if (health.stuck) tasks.push({ id: `${app.id}:stuck`, kind: 'stuck', member, application: app, scheme, days: health.daysInStage, priority: 2 });
    }

    for (const member of people) {
      const own = (matchesOf.get(member.id) ?? []).filter((x) => !x.application && x.result.scheme.availability === 'open' && !x.result.scheme.noApplication);
      const ready = own.filter((x) => x.result.outcome === 'eligible');
      // Pensions compete with each other, so once one is under way the rest are not outstanding work.
      const pensionSettled =
        member.onOtherPension ||
        apps.some((a) => a.memberId === member.id && data.schemes.find((s) => s.id === a.schemeId)?.isSocialPension);
      const pensions = ready.filter((x) => x.result.scheme.isSocialPension);
      const count = ready.length - pensions.length + (pensions.length > 0 && !pensionSettled ? 1 : 0);
      if (count > 0) tasks.push({ id: `${member.id}:apply`, kind: 'apply', member, count, priority: 1 });
      const fields = new Set(own.filter((x) => x.result.outcome === 'missing_info').flatMap((x) => x.result.missingFields));
      if (fields.size > 0) tasks.push({ id: `${member.id}:missing`, kind: 'missing', member, count: fields.size, priority: 1 });
    }

    tasks.sort((a, b) => b.priority - a.priority || (b.event?.daysOverdue ?? 0) - (a.event?.daysOverdue ?? 0));
    return { household, tasks, priority: (tasks[0]?.priority ?? 1) as 1 | 2 | 3 };
  });

  const urgency = (v: HouseholdVisit) => v.tasks.reduce((s, x) => s + x.priority * x.priority, 0);
  return visits.filter((v) => v.tasks.length > 0).sort((a, b) => b.priority - a.priority || urgency(b) - urgency(a));
}
