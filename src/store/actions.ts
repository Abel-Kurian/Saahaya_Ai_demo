import { DocState } from '../engine/documents';
import { ParsedCertificate } from '../engine/certificateParser';
import { activeRuleFor, compareRules } from '../engine/eligibilityEngine';
import { can, Permission } from '../engine/permissions';
import { findApplication } from '../engine/worklist';
import {
  Application,
  ApplicationStatus,
  CareEvent,
  ChronicFollowUp,
  ChronicReading,
  EligibilityRule,
  Grievance,
  HeldDocument,
  Household,
  Member,
  OutboxItem,
  Scheme,
} from '../types/models';
import { addDays, addMonths } from '../utils/dates';
import { AppData, refreshReminders } from './appData';

/**
 * Every change to stored data goes through here. Actions are plain functions (data in, data out), check
 * the signed-in role first, and write the audit log themselves so that no screen can forget to.
 */

export const STAGES: ApplicationStatus[] = ['recommended', 'applied', 'verified', 'sanctioned', 'paid'];

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

interface Change {
  permission: Permission;
  action: string;
  details: string;
  /** Set for changes a server would need to hear about. */
  outbox?: Omit<OutboxItem, 'id' | 'createdAt'>;
}

function commit(before: AppData, next: Partial<AppData>, today: string, change: Change): AppData {
  const session = before.session;
  if (!session || !can(session.role, change.permission)) return before;
  const now = new Date().toISOString();
  // With a server, what is waiting is worked out by comparing records instead.
  const queued = !before.server && !before.isOnline && change.outbox;
  return refreshReminders(
    {
      ...before,
      ...next,
      auditLog: [
        { id: newId('aud'), actorRole: session.role, actorName: session.name, action: change.action, details: change.details, timestamp: now },
        ...before.auditLog,
      ].slice(0, 300),
      outbox: queued ? [{ ...change.outbox!, id: newId('ob'), createdAt: now }, ...before.outbox] : before.outbox,
    },
    today
  );
}

const replace = <T extends { id: string }>(rows: T[], row: T) =>
  rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];

/** Keeps the follow-up list in step with the conditions on the member's record. */
function syncFollowUps(list: ChronicFollowUp[], member: Member, today: string): ChronicFollowUp[] {
  const has = list.some((c) => c.memberId === member.id);
  const needs = member.chronicConditions.length > 0;
  if (needs && !has) {
    return [...list, { id: newId('chr'), memberId: member.id, householdId: member.householdId, readings: [], nextVisit: addDays(today, 30), refillDue: addDays(today, 30) }];
  }
  return !needs && has ? list.filter((c) => c.memberId !== member.id) : list;
}

export function saveHousehold(data: AppData, today: string, household: Household, firstMember?: Member): AppData {
  const isNew = !data.households.some((h) => h.id === household.id);
  const row: Household = { ...household, updatedAt: new Date().toISOString(), syncStatus: data.isOnline ? 'synced' : 'pending' };
  return commit(
    data,
    {
      households: isNew ? [row, ...data.households] : replace(data.households, row),
      members: firstMember ? [...data.members, firstMember] : data.members,
      chronicFollowUps: firstMember ? syncFollowUps(data.chronicFollowUps, firstMember, today) : data.chronicFollowUps,
    },
    today,
    {
      permission: 'household.edit',
      action: isNew ? 'Household registered' : 'Household updated',
      details: `${household.headName}, ${household.ward}`,
      outbox: { entityType: 'household', entityId: household.id, summary: `${isNew ? 'Register' : 'Update'} ${household.headName}` },
    }
  );
}

export function saveMember(data: AppData, today: string, member: Member): AppData {
  const isNew = !data.members.some((m) => m.id === member.id);
  return commit(
    data,
    {
      members: replace(data.members, member),
      chronicFollowUps: syncFollowUps(data.chronicFollowUps, member, today),
      households: data.households.map((h) =>
        h.id === member.householdId ? { ...h, syncStatus: data.isOnline ? h.syncStatus : 'pending' } : h
      ),
    },
    today,
    {
      permission: 'household.edit',
      action: isNew ? 'Member added' : 'Member updated',
      details: member.name,
      outbox: { entityType: 'member', entityId: member.id, summary: `${isNew ? 'Add' : 'Update'} ${member.name}` },
    }
  );
}

export function startApplication(data: AppData, today: string, member: Member, scheme: Scheme): AppData {
  if (scheme.availability !== 'open' || scheme.noApplication || findApplication(data.applications, scheme, member)) return data;
  const app: Application = {
    id: newId('app'),
    memberId: member.id,
    householdId: member.householdId,
    schemeId: scheme.id,
    status: 'recommended',
    history: [{ status: 'recommended', on: today }],
  };
  return commit(data, { applications: [app, ...data.applications] }, today, {
    permission: 'application.update',
    action: 'Application started',
    details: `${scheme.name} for ${member.name}`,
    outbox: { entityType: 'application', entityId: app.id, summary: `Start ${scheme.name} for ${member.name}` },
  });
}

/** Moves an application one stage forward, or back one stage to undo a mistake. */
export function moveApplication(data: AppData, today: string, appId: string, step: 1 | -1): AppData {
  const app = data.applications.find((a) => a.id === appId);
  if (!app) return data;
  const status = STAGES[STAGES.indexOf(app.status) + step];
  if (!status || (step === -1 && app.history.length < 2)) return data;
  const scheme = data.schemes.find((s) => s.id === app.schemeId);
  const renewOn = status === 'paid' && scheme?.renewalMonths ? addMonths(today, scheme.renewalMonths) : undefined;
  const next: Application = {
    ...app,
    status,
    history: step === 1 ? [...app.history, { status, on: today }] : app.history.slice(0, -1),
    renewOn,
  };
  return commit(data, { applications: replace(data.applications, next) }, today, {
    permission: 'application.update',
    action: step === 1 ? 'Application moved on' : 'Application moved back',
    details: `${scheme?.name ?? app.schemeId}: ${app.status} to ${status}`,
    outbox: { entityType: 'application', entityId: app.id, summary: `${scheme?.name ?? app.schemeId}: ${status}` },
  });
}

export function setDocument(data: AppData, today: string, memberId: string, type: string, state: Exclude<DocState, 'expired'>, validUntil?: string): AppData {
  const member = data.members.find((m) => m.id === memberId);
  if (!member) return data;
  const others = member.documents.filter((d) => d.type !== type);
  const doc: HeldDocument = { type, validUntil, source: 'seen', addedOn: today };
  return commit(data, { members: replace(data.members, { ...member, documents: state === 'held' ? [...others, doc] : others }) }, today, {
    permission: 'household.edit',
    action: state === 'held' ? 'Document recorded' : 'Document removed',
    details: `${type}, ${member.name}`,
    outbox: { entityType: 'member', entityId: member.id, summary: `${type} for ${member.name}` },
  });
}

/** Saves a scanned certificate after the ASHA worker has confirmed the values. */
export function applyCertificate(data: AppData, today: string, memberId: string, parsed: ParsedCertificate): AppData {
  const member = data.members.find((m) => m.id === memberId);
  if (!member || !parsed.docType) return data;
  const docType = parsed.docType;
  const updated: Member = {
    ...member,
    disabilityPct: parsed.disabilityPct ?? member.disabilityPct,
    aadhaarLast4: parsed.aadhaarLast4 ?? member.aadhaarLast4,
    documents: [
      ...member.documents.filter((d) => d.type !== docType),
      { type: docType, validUntil: parsed.validUntil, source: 'scan', addedOn: today },
    ],
  };
  const households = data.households.map((h) => {
    if (h.id !== member.householdId) return h;
    // A low income figure does not take away a household's BPL status, which comes from the BPL list.
    const incomeBand = parsed.incomeBand === 'LOW' && h.incomeBand === 'BPL' ? 'BPL' : parsed.incomeBand ?? h.incomeBand;
    return { ...h, rationCardType: parsed.rationCardType ?? h.rationCardType, incomeBand, incomeUpTo1Lakh: parsed.annualIncome === undefined ? h.incomeUpTo1Lakh : parsed.annualIncome <= 100000 };
  });
  return commit(data, { members: replace(data.members, updated), households }, today, {
    permission: 'household.edit',
    action: 'Certificate confirmed',
    details: `${docType}, ${member.name}`,
    outbox: { entityType: 'member', entityId: member.id, summary: `${docType} for ${member.name}` },
  });
}

/** Marks a vaccine or antenatal visit as done, which closes its reminders. */
export function completeCare(data: AppData, today: string, event: CareEvent, doneOn: string = today): AppData {
  const member = data.members.find((m) => m.id === event.memberId);
  if (!member || doneOn > today) return data;
  const key = event.id.split(':')[2];
  let next = member;
  if (event.kind === 'vaccine') next = { ...member, doses: [...member.doses.filter((d) => d.doseId !== key), { doseId: key, givenOn: doneOn }] };
  if (event.kind === 'anc') next = { ...member, ancVisits: [...member.ancVisits.filter((v) => v.visitNo !== Number(key)), { visitNo: Number(key), doneOn }] };

  let chronicFollowUps = data.chronicFollowUps;
  if (event.kind === 'refill') {
    chronicFollowUps = chronicFollowUps.map((c) => (c.memberId === member.id ? { ...c, refillDue: addDays(doneOn, 30) } : c));
  }
  let applications = data.applications;
  if (event.kind === 'renewal') {
    const appId = event.id.split(':')[0];
    applications = applications.map((a) => {
      const months = data.schemes.find((s) => s.id === a.schemeId)?.renewalMonths ?? 12;
      return a.id === appId ? { ...a, renewOn: addMonths(doneOn, months) } : a;
    });
  }
  return commit(data, { members: replace(data.members, next), chronicFollowUps, applications }, today, {
    permission: 'care.update',
    action: 'Care recorded',
    details: `${event.title}, ${member.name}`,
    outbox: { entityType: 'care', entityId: event.id, summary: `${event.title} for ${member.name}` },
  });
}

export function undoCare(data: AppData, today: string, event: CareEvent): AppData {
  const member = data.members.find((m) => m.id === event.memberId);
  if (!member) return data;
  const key = event.id.split(':')[2];
  const next: Member = {
    ...member,
    doses: event.kind === 'vaccine' ? member.doses.filter((d) => d.doseId !== key) : member.doses,
    ancVisits: event.kind === 'anc' ? member.ancVisits.filter((v) => v.visitNo !== Number(key)) : member.ancVisits,
  };
  return commit(data, { members: replace(data.members, next) }, today, {
    permission: 'care.update',
    action: 'Care entry removed',
    details: `${event.title}, ${member.name}`,
    outbox: { entityType: 'care', entityId: event.id, summary: `Undo ${event.title} for ${member.name}` },
  });
}

export function recordReading(data: AppData, today: string, memberId: string, reading: Omit<ChronicReading, 'on'>): AppData {
  const name = data.members.find((m) => m.id === memberId)?.name ?? '';
  return commit(
    data,
    {
      chronicFollowUps: data.chronicFollowUps.map((c) =>
        c.memberId === memberId ? { ...c, readings: [...c.readings, { ...reading, id: newId('rd'), on: today }], nextVisit: addDays(today, 30) } : c
      ),
    },
    today,
    { permission: 'care.update', action: 'Reading recorded', details: name, outbox: { entityType: 'care', entityId: memberId, summary: `Reading for ${name}` } }
  );
}

/** Closes a pregnancy with a live birth and starts the baby's vaccine schedule. */
export function recordBirth(data: AppData, today: string, motherId: string, baby: { name: string; dob: string; gender: 'female' | 'male' }): AppData {
  const mother = data.members.find((m) => m.id === motherId);
  if (!mother || baby.dob > today) return data;
  const children = (mother.livingChildrenCount ?? 0) + 1;
  const child: Member = {
    id: newId('mem'), householdId: mother.householdId, name: baby.name, dob: baby.dob, gender: baby.gender, maritalStatus: 'single',
    relationToHead: 'Child', casteCategory: mother.casteCategory, isFisherFamily: mother.isFisherFamily, occupation: 'none', monthlyIncome: 0,
    isTaxPayer: false, hasEpfEsi: false, hasServicePension: false, onOtherPension: false, disabilityType: '', disabilityPct: 0,
    isBedridden: false, isPregnant: false, ancVisits: [], chronicConditions: [], isStudying: false, aadhaarLast4: '', documents: [],
    schemesReceived: [], doses: [],
  };
  const updated: Member = {
    ...mother, isPregnant: false, edd: undefined, ancVisits: [], livingChildrenCount: children,
    secondChildIsGirl: children === 2 ? baby.gender === 'female' : mother.secondChildIsGirl,
  };
  return commit(data, { members: [...replace(data.members, updated), child] }, today, {
    permission: 'household.edit', action: 'Birth recorded', details: `${baby.name}, child of ${mother.name}`,
    outbox: { entityType: 'member', entityId: child.id, summary: `Birth: ${baby.name}` },
  });
}

/**
 * Publishes a new version of a scheme's rule. Older versions are kept, and the one in force ends the day
 * before the new one starts. Every household is re-checked at once.
 */
export function publishRule(data: AppData, today: string, draft: EligibilityRule, scheme: Scheme): AppData {
  const isNewScheme = !data.schemes.some((s) => s.id === scheme.id);
  const previous = data.rules.filter((r) => r.schemeId === scheme.id);
  const version = Math.max(0, ...previous.map((r) => r.version)) + 1;
  const effectiveFrom = draft.effectiveFrom < today ? today : draft.effectiveFrom;
  const rule: EligibilityRule = { ...draft, id: `rule_${scheme.id}_v${version}`, schemeId: scheme.id, version, effectiveFrom };
  const impact = compareRules(scheme, activeRuleFor(scheme.id, data.rules, today), rule.active ? rule : undefined, data.households, data.members, today);
  const endOn = addDays(effectiveFrom, -1);
  return commit(
    data,
    {
      schemes: isNewScheme ? [...data.schemes, scheme] : data.schemes,
      rules: [
        ...data.rules.map((r) => (r.schemeId === scheme.id && (!r.effectiveTo || r.effectiveTo > endOn) ? { ...r, effectiveTo: endOn } : r)),
        rule,
      ],
      schemeAlerts: [
        {
          id: newId('alert'), schemeId: scheme.id, ruleVersion: version, changeType: isNewScheme ? 'New scheme' as const : 'Rule updated' as const,
          recheckedAt: today, newlyEligible: impact.newlyEligible.map((x) => ({ memberId: x.member.id, householdId: x.household.id })),
          noLongerEligibleCount: impact.noLongerEligible.length,
        },
        ...data.schemeAlerts,
      ],
    },
    today,
    {
      permission: 'rules.edit',
      action: isNewScheme ? 'Scheme published' : 'Rule published',
      details: `${scheme.name} version ${version}: ${impact.newlyEligible.length} newly eligible, ${impact.noLongerEligible.length} no longer eligible`,
    }
  );
}

export function addGrievance(data: AppData, today: string, input: Pick<Grievance, 'householdId' | 'category' | 'text' | 'applicationId'>): AppData {
  const household = data.households.find((h) => h.id === input.householdId);
  if (!household || !input.text.trim()) return data;
  const row: Grievance = { ...input, text: input.text.trim(), id: newId('grv'), ward: household.ward, status: 'Open', createdAt: today };
  return commit(data, { grievances: [row, ...data.grievances] }, today, {
    permission: 'grievance.create', action: 'Grievance raised', details: `${row.category}, ${row.ward}`,
    outbox: { entityType: 'grievance', entityId: row.id, summary: `Grievance: ${row.category}` },
  });
}

export function updateGrievance(data: AppData, today: string, id: string, change: { assignedTo: string } | { resolution: string }): AppData {
  const row = data.grievances.find((g) => g.id === id);
  if (!row || row.status === 'Resolved') return data;
  const next: Grievance =
    'assignedTo' in change ? { ...row, status: 'Assigned', assignedTo: change.assignedTo } : { ...row, status: 'Resolved', closedOn: today, resolution: change.resolution };
  return commit(data, { grievances: replace(data.grievances, next) }, today, {
    permission: 'grievance.resolve', action: next.status === 'Resolved' ? 'Grievance closed' : 'Grievance assigned', details: `${row.category}, ${row.ward}`,
  });
}

/** Puts a sign-in event in the audit log. Never includes a password. */
export function logAccountEvent(data: AppData, today: string, action: string, details: string): AppData {
  return commit(data, {}, today, { permission: 'accounts.manage', action, details });
}

/** Stand-in for the real sync service, which is planned for a later phase. Nothing leaves the device. */
export function simulateSync(data: AppData): AppData {
  if (!data.isOnline || !data.session) return data;
  return { ...data, outbox: [], households: data.households.map((h) => ({ ...h, syncStatus: 'synced' as const })) };
}
