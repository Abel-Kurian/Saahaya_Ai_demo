import {
  Application,
  CareEvent,
  CareKind,
  CareStatus,
  ChronicFollowUp,
  Household,
  Member,
  ReminderLog,
  Scheme,
} from '../types/models';
import { addDays, addMonths, ageInYears, daysBetween, formatDate, isValidISODate } from '../utils/dates';

/**
 * Due dates and escalation for vaccines, antenatal visits, follow-ups and renewals.
 *
 * Nothing here is stored. Everything is worked out from the member's record and today's date, so a
 * recorded dose or visit closes its chain at once and statuses can never go stale.
 */

export const ESCALATION = { remindBeforeDays: 7, ashaAfterDays: 3, inspectorAfterDays: 7 };

export interface VaccineDose {
  id: string;
  name: string;
  /** Age at which the dose falls due. */
  at: { days?: number; weeks?: number; months?: number };
  /** Oldest age at which the national programme still gives the dose, in days. */
  maxAgeDays: number;
  after?: string;
  minGapDays?: number;
  group: string;
}

const Y = 365;
const FOUR_WEEKS = 28;

/**
 * India's National Immunization Schedule (MoHFW Immunization Handbook for Medical Officers, Table 2.1;
 * third fIPV dose from the later NHM schedule). Japanese encephalitis is left out because it is only
 * given in endemic districts. Confirm with the PHC before field use.
 */
export const IMMUNIZATION_SCHEDULE: VaccineDose[] = [
  { id: 'BCG', name: 'BCG', at: { days: 0 }, maxAgeDays: Y, group: 'At birth' },
  { id: 'HEPB-0', name: 'Hepatitis B (birth dose)', at: { days: 0 }, maxAgeDays: 1, group: 'At birth' },
  { id: 'OPV-0', name: 'OPV (birth dose)', at: { days: 0 }, maxAgeDays: 15, group: 'At birth' },
  { id: 'OPV-1', name: 'OPV 1', at: { weeks: 6 }, maxAgeDays: 5 * Y, group: '6 weeks' },
  { id: 'PENTA-1', name: 'Pentavalent 1', at: { weeks: 6 }, maxAgeDays: Y, group: '6 weeks' },
  { id: 'RVV-1', name: 'Rotavirus 1', at: { weeks: 6 }, maxAgeDays: Y, group: '6 weeks' },
  { id: 'FIPV-1', name: 'fIPV 1', at: { weeks: 6 }, maxAgeDays: Y, group: '6 weeks' },
  { id: 'PCV-1', name: 'PCV 1', at: { weeks: 6 }, maxAgeDays: Y, group: '6 weeks' },
  { id: 'OPV-2', name: 'OPV 2', at: { weeks: 10 }, maxAgeDays: 5 * Y, after: 'OPV-1', minGapDays: FOUR_WEEKS, group: '10 weeks' },
  { id: 'PENTA-2', name: 'Pentavalent 2', at: { weeks: 10 }, maxAgeDays: Y, after: 'PENTA-1', minGapDays: FOUR_WEEKS, group: '10 weeks' },
  { id: 'RVV-2', name: 'Rotavirus 2', at: { weeks: 10 }, maxAgeDays: Y, after: 'RVV-1', minGapDays: FOUR_WEEKS, group: '10 weeks' },
  { id: 'OPV-3', name: 'OPV 3', at: { weeks: 14 }, maxAgeDays: 5 * Y, after: 'OPV-2', minGapDays: FOUR_WEEKS, group: '14 weeks' },
  { id: 'PENTA-3', name: 'Pentavalent 3', at: { weeks: 14 }, maxAgeDays: Y, after: 'PENTA-2', minGapDays: FOUR_WEEKS, group: '14 weeks' },
  { id: 'RVV-3', name: 'Rotavirus 3', at: { weeks: 14 }, maxAgeDays: Y, after: 'RVV-2', minGapDays: FOUR_WEEKS, group: '14 weeks' },
  { id: 'FIPV-2', name: 'fIPV 2', at: { weeks: 14 }, maxAgeDays: Y, after: 'FIPV-1', minGapDays: 56, group: '14 weeks' },
  { id: 'PCV-2', name: 'PCV 2', at: { weeks: 14 }, maxAgeDays: Y, after: 'PCV-1', minGapDays: 56, group: '14 weeks' },
  { id: 'MR-1', name: 'Measles-Rubella 1', at: { months: 9 }, maxAgeDays: 5 * Y, group: '9 months' },
  { id: 'PCV-B', name: 'PCV booster', at: { months: 9 }, maxAgeDays: Y, after: 'PCV-2', minGapDays: 56, group: '9 months' },
  { id: 'FIPV-3', name: 'fIPV 3', at: { months: 9 }, maxAgeDays: Y, after: 'FIPV-2', minGapDays: 56, group: '9 months' },
  { id: 'VITA-1', name: 'Vitamin A 1', at: { months: 9 }, maxAgeDays: 5 * Y, group: '9 months' },
  { id: 'MR-2', name: 'Measles-Rubella 2', at: { months: 16 }, maxAgeDays: 5 * Y, after: 'MR-1', minGapDays: 30, group: '16–24 months' },
  { id: 'DPT-B1', name: 'DPT booster 1', at: { months: 16 }, maxAgeDays: 7 * Y, group: '16–24 months' },
  { id: 'OPV-B', name: 'OPV booster', at: { months: 16 }, maxAgeDays: 5 * Y, after: 'OPV-3', minGapDays: 180, group: '16–24 months' },
  ...Array.from({ length: 8 }, (_, i): VaccineDose => ({
    id: `VITA-${i + 2}`,
    name: `Vitamin A ${i + 2}`,
    at: { months: 16 + i * 6 },
    maxAgeDays: 5 * Y + 1,
    after: `VITA-${i + 1}`,
    minGapDays: 180,
    group: 'Vitamin A, every 6 months',
  })),
  { id: 'DPT-B2', name: 'DPT booster 2', at: { months: 60 }, maxAgeDays: 7 * Y, after: 'DPT-B1', minGapDays: 180, group: '5–6 years' },
  { id: 'TD-10', name: 'Td (10 years)', at: { months: 120 }, maxAgeDays: 16 * Y, group: '10 years' },
  { id: 'TD-16', name: 'Td (16 years)', at: { months: 192 }, maxAgeDays: 17 * Y, group: '16 years' },
];

function dueFromBirth(dob: string, at: VaccineDose['at']): string {
  if (at.months) return addMonths(dob, at.months);
  return addDays(dob, (at.weeks ?? 0) * 7 + (at.days ?? 0));
}

/** Scheduled > Due (7 days before) > Overdue (+3 days) > Escalated (+7 days). */
export function statusFor(dueDate: string, today: string): Pick<CareEvent, 'status' | 'daysOverdue' | 'level'> {
  const late = daysBetween(dueDate, today);
  const daysOverdue = Math.max(0, late);
  if (late >= ESCALATION.inspectorAfterDays) return { status: 'Escalated', daysOverdue, level: 3 };
  if (late >= ESCALATION.ashaAfterDays) return { status: 'Overdue', daysOverdue, level: 2 };
  if (late >= -ESCALATION.remindBeforeDays) return { status: 'Due', daysOverdue, level: 1 };
  return { status: 'Scheduled', daysOverdue: 0, level: 0 };
}

export function vaccineEvents(member: Member, today: string): CareEvent[] {
  if (!isValidISODate(member.dob) || member.dob > today) return [];
  if (ageInYears(member.dob, today) > 16) return [];
  const given = new Map(member.doses.map((d) => [d.doseId, d]));
  const due = new Map<string, string>();

  return IMMUNIZATION_SCHEDULE.map((dose) => {
    const record = given.get(dose.id);
    let dueDate = dueFromBirth(member.dob, dose.at);
    if (dose.after) {
      // Count from the date the earlier dose was given, or from when it is expected.
      const previous = given.get(dose.after)?.givenOn ?? due.get(dose.after);
      if (previous) {
        const earliest = addDays(previous, dose.minGapDays ?? 0);
        if (earliest > dueDate) dueDate = earliest;
      }
    }
    due.set(dose.id, dueDate);

    const base = {
      id: `${member.id}:vaccine:${dose.id}`,
      kind: 'vaccine' as CareKind,
      memberId: member.id,
      householdId: member.householdId,
      title: dose.name,
      titleMl: dose.name,
      dueDate,
    };
    if (record) return { ...base, doneOn: record.givenOn ?? dueDate, status: 'Given' as CareStatus, daysOverdue: 0, level: 0 as const };

    const lastDay = addDays(member.dob, dose.maxAgeDays);
    if (today > lastDay || dueDate > lastDay) return { ...base, status: 'Closed' as CareStatus, daysOverdue: 0, level: 0 as const };

    if (dose.after && !given.has(dose.after)) {
      const waitingFor = IMMUNIZATION_SCHEDULE.find((d) => d.id === dose.after)!.name;
      return { ...base, status: 'Scheduled' as CareStatus, daysOverdue: 0, level: 0 as const, waitingFor };
    }
    return { ...base, ...statusFor(dueDate, today) };
  });
}

/** Four antenatal check-ups, counted back from the expected delivery date (40 weeks). */
export const ANC_VISITS = [
  { visitNo: 1, week: 12 },
  { visitNo: 2, week: 20 },
  { visitNo: 3, week: 28 },
  { visitNo: 4, week: 36 },
];

export function pregnancyWeek(edd: string, today: string): number {
  return Math.floor((280 - daysBetween(today, edd)) / 7);
}

export function ancEvents(member: Member, today: string): CareEvent[] {
  if (!member.isPregnant || !isValidISODate(member.edd)) return [];
  const edd = member.edd;
  const lastDone = Math.max(0, ...member.ancVisits.map((v) => v.visitNo));
  return ANC_VISITS.map(({ visitNo, week }) => {
    const done = member.ancVisits.find((v) => v.visitNo === visitNo);
    const dueDate = addDays(edd, -(40 - week) * 7);
    const base = {
      id: `${member.id}:anc:${visitNo}`,
      kind: 'anc' as CareKind,
      memberId: member.id,
      householdId: member.householdId,
      title: `Antenatal check-up ${visitNo}`,
      titleMl: `ഗർഭകാല പരിശോധന ${visitNo}`,
      dueDate,
    };
    if (done) return { ...base, doneOn: done.doneOn, status: 'Given' as CareStatus, daysOverdue: 0, level: 0 as const };
    // A later check-up has already happened, so there is nothing left to chase for this one.
    if (visitNo < lastDone) return { ...base, status: 'Closed' as CareStatus, daysOverdue: 0, level: 0 as const };
    return { ...base, ...statusFor(dueDate, today) };
  });
}

export function chronicEvents(followUp: ChronicFollowUp, today: string): CareEvent[] {
  const make = (kind: 'visit' | 'refill', title: string, titleMl: string, dueDate: string): CareEvent => ({
    id: `${followUp.memberId}:${kind}:${dueDate}`,
    kind,
    memberId: followUp.memberId,
    householdId: followUp.householdId,
    title,
    titleMl,
    dueDate,
    ...statusFor(dueDate, today),
  });
  return [
    make('visit', 'Follow-up visit', 'തുടർ സന്ദർശനം', followUp.nextVisit),
    make('refill', 'Medicine refill', 'മരുന്ന് വീണ്ടും വാങ്ങൽ', followUp.refillDue),
  ];
}

export function renewalEvents(applications: Application[], schemes: Scheme[], today: string): CareEvent[] {
  return applications
    .filter((a) => a.status === 'paid' && a.renewOn)
    .map((a) => {
      const scheme = schemes.find((s) => s.id === a.schemeId);
      const pension = scheme?.isSocialPension;
      return {
        id: `${a.id}:renewal:${a.renewOn}`,
        kind: 'renewal' as CareKind,
        memberId: a.memberId,
        householdId: a.householdId,
        title: `${pension ? 'Pension mustering' : 'Renewal'}: ${scheme?.name ?? a.schemeId}`,
        titleMl: `${pension ? 'പെൻഷൻ മസ്റ്ററിംഗ്' : 'പുതുക്കൽ'}: ${scheme?.nameMl ?? a.schemeId}`,
        dueDate: a.renewOn!,
        ...statusFor(a.renewOn!, today),
      };
    });
}

export interface CareInput {
  members: Member[];
  chronicFollowUps: ChronicFollowUp[];
  applications: Application[];
  schemes: Scheme[];
}

export function allCareEvents(input: CareInput, today: string): CareEvent[] {
  return [
    ...input.members.flatMap((m) => [...vaccineEvents(m, today), ...ancEvents(m, today)]),
    ...input.chronicFollowUps.flatMap((c) => chronicEvents(c, today)),
    ...renewalEvents(input.applications, input.schemes, today),
  ];
}

export function isOpen(event: CareEvent): boolean {
  return event.status === 'Due' || event.status === 'Overdue' || event.status === 'Escalated';
}

function reminderFor(
  event: CareEvent,
  level: 1 | 2 | 3,
  sentOn: string,
  member: Member,
  household: Household
): ReminderLog {
  const base = {
    id: `${event.id}:L${level}`,
    eventId: event.id,
    memberId: event.memberId,
    householdId: event.householdId,
    title: event.title,
    level,
    sentOn,
    status: 'Sent' as const,
  };
  if (level === 1) {
    const ml = household.preferredLanguage === 'ml';
    return {
      ...base,
      channel: household.smsConsent && household.phone ? 'SMS' : 'Printed card',
      recipient: household.smsConsent && household.phone ? `${household.phoneOwner}, ${household.phone}` : household.headName,
      message: ml
        ? `സഹായ: ${member.name} – ${event.titleMl}, ${formatDate(event.dueDate, 'ml')}. സംശയങ്ങൾക്ക് ഫീൽഡ് ഓഫീസറെ ബന്ധപ്പെടുക.`
        : `Sahaaya: ${event.title} for ${member.name} is due on ${formatDate(event.dueDate)}. Ask your field officer if you have questions.`,
    };
  }
  if (level === 2) {
    return {
      ...base,
      channel: 'App alert',
      recipient: `Field officer, ${household.ward}`,
      message: `${event.title} for ${member.name} is ${ESCALATION.ashaAfterDays} days late. Please visit.`,
    };
  }
  return {
    ...base,
    channel: 'Dashboard',
    recipient: `Health Inspector, ${household.panchayat} PHC`,
    message: `${event.title} for ${member.name} (${household.ward}) is ${ESCALATION.inspectorAfterDays} days late.`,
  };
}

/**
 * The daily run. Adds any reminder that should have gone out by today and closes reminders whose
 * event is done. Running it twice on the same day changes nothing.
 */
export function runReminders(
  existing: ReminderLog[],
  events: CareEvent[],
  members: Member[],
  households: Household[],
  today: string
): ReminderLog[] {
  const have = new Set(existing.map((r) => r.id));
  const openIds = new Set(events.filter(isOpen).map((e) => e.id));
  const added: ReminderLog[] = [];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const householdById = new Map(households.map((h) => [h.id, h]));

  for (const event of events) {
    if (!isOpen(event)) continue;
    const member = memberById.get(event.memberId);
    const household = householdById.get(event.householdId);
    if (!member || !household) continue;
    const plan: [1 | 2 | 3, number][] = [
      [1, -ESCALATION.remindBeforeDays],
      [2, ESCALATION.ashaAfterDays],
      [3, ESCALATION.inspectorAfterDays],
    ];
    for (const [level, offset] of plan) {
      const sendOn = addDays(event.dueDate, offset);
      if (level > event.level || sendOn > today || have.has(`${event.id}:L${level}`)) continue;
      // Someone registered late still gets the reminder, dated no earlier than their registration.
      const sentOn = sendOn < household.consentDate ? household.consentDate : sendOn;
      added.push(reminderFor(event, level, sentOn, member, household));
    }
  }

  return [
    ...added,
    ...existing.map((r) =>
      r.status === 'Sent' && !openIds.has(r.eventId) ? { ...r, status: 'Closed' as const } : r
    ),
  ].sort((a, b) => (a.sentOn < b.sentOn ? 1 : a.sentOn > b.sentOn ? -1 : b.level - a.level));
}
