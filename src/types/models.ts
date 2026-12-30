export type UserRole = 'ASHA' | 'HI' | 'ADMIN' | 'CITIZEN';
export type Language = 'en' | 'ml';

export type RationCardType = 'AAY' | 'PHH' | 'BLUE' | 'WHITE' | 'NONE';
export type IncomeBand = 'BPL' | 'LOW' | 'MIDDLE' | 'HIGH';
export type HouseType = 'homeless' | 'kacha' | 'semi_pucca' | 'pucca';
export type AreaType = 'rural' | 'urban';

export type Gender = 'female' | 'male' | 'transgender';
export type MaritalStatus = 'single' | 'married' | 'widowed' | 'deserted' | 'unmarried';
export type CasteCategory = 'SC' | 'ST' | 'OBC' | 'GENERAL';
export type Occupation =
  | 'farmer'
  | 'agri_worker'
  | 'unorganised'
  | 'govt_employee'
  | 'unemployed'
  | 'homemaker'
  | 'student'
  | 'none';
export type EducationLevel = 'school' | 'higher_secondary' | 'diploma' | 'degree' | 'postgraduate';
export type ChronicCondition = 'BP' | 'DM';

export type SyncStatus = 'synced' | 'pending';

/** Optional fields mean "not asked yet". The rules engine reports them as missing information. */
export interface Household {
  id: string;
  headName: string;
  ward: string;
  panchayat: string;
  areaType: AreaType;
  rationCardType: RationCardType;
  incomeBand: IncomeBand;
  /** Family income of ₹1 lakh a year or less. The welfare pensions need this. */
  incomeUpTo1Lakh?: boolean;
  landCents?: number;
  houseType: HouseType;
  hasLpg?: boolean;
  hasPmJaySecc?: boolean;
  phone: string;
  phoneOwner: string;
  preferredLanguage: Language;
  smsConsent: boolean;
  dataConsent: boolean;
  consentDate: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface HeldDocument {
  type: string;
  /** YYYY-MM-DD. Absent when the document does not expire. */
  validUntil?: string;
  source: 'seen' | 'scan';
  addedOn: string;
}

export interface DoseGiven {
  doseId: string;
  /** Absent when the card shows the dose but the date is unreadable. */
  givenOn?: string;
}

export interface AncVisit {
  visitNo: number;
  doneOn: string;
}

export interface Member {
  id: string;
  householdId: string;
  name: string;
  dob: string; // YYYY-MM-DD
  gender: Gender;
  maritalStatus: MaritalStatus;
  relationToHead: string;
  casteCategory: CasteCategory;
  isFisherFamily: boolean;
  occupation: Occupation;
  monthlyIncome?: number;
  isTaxPayer?: boolean;
  hasEpfEsi?: boolean;
  hasServicePension?: boolean;
  onOtherPension?: boolean;
  disabilityType: string;
  disabilityPct: number;
  isBedridden: boolean;
  carerName?: string;
  isPregnant: boolean;
  edd?: string; // Expected delivery date YYYY-MM-DD
  ancVisits: AncVisit[];
  livingChildrenCount?: number;
  secondChildIsGirl?: boolean;
  institutionalDeliveryPlanned?: boolean;
  chronicConditions: ChronicCondition[];
  isStudying: boolean;
  educationLevel?: EducationLevel;
  courseLevel?: string;
  aadhaarLast4: string;
  documents: HeldDocument[];
  schemesReceived: string[];
  doses: DoseGiven[];
}

export type SchemeCategory =
  | 'Elderly'
  | 'Women'
  | 'Disability'
  | 'Health'
  | 'Mother & Child'
  | 'Housing & Fuel'
  | 'Livelihood'
  | 'Education';

/** Whether a citizen can actually apply today, separate from whether they meet the criteria. */
export type SchemeAvailability = 'open' | 'on_hold' | 'not_in_state';

export interface Scheme {
  id: string;
  name: string;
  nameMl: string;
  level: 'Centre' | 'Kerala';
  category: SchemeCategory;
  benefit: string;
  benefitMl: string;
  /** Rough monthly worth, used only to order results. */
  monthlyValueInr: number;
  /** One application covers the whole household, so it is counted once per household. */
  perHousehold?: boolean;
  /** Only one social security pension is normally paid per person. */
  isSocialPension?: boolean;
  /** Given automatically at the health centre, so there is nothing to apply for. */
  noApplication?: boolean;
  /** Months between renewals or annual mustering. */
  renewalMonths?: number;
  whereToApply: string;
  availability: SchemeAvailability;
  statusNote?: string;
  statusNoteMl?: string;
  /** Date the amount and status were last checked against a public source. */
  lastChecked?: string;
}

export type RuleOperator = '=' | '!=' | '>=' | '<=' | '>' | '<' | 'in' | 'not_in';
export type RuleValue = string | number | boolean | (string | number)[];
export type RuleGroup = 'all' | 'any' | 'none';

export interface RuleCondition {
  scope: 'member' | 'household';
  field: string;
  op: RuleOperator;
  value: RuleValue;
  label: string;
}

export interface EligibilityRule {
  id: string;
  schemeId: string;
  version: number;
  active: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  all: RuleCondition[];
  any?: RuleCondition[];
  none?: RuleCondition[];
  docs: string[];
  urgency: 1 | 2 | 3; // 3 highest
}

export type EligibilityOutcome = 'eligible' | 'missing_info' | 'not_eligible';
export type CheckStatus = 'pass' | 'fail' | 'missing';

/** One line of the explanation: which condition was checked and how it came out. */
export interface ConditionCheck {
  group: RuleGroup;
  condition: RuleCondition;
  status: CheckStatus;
}

export interface RankFactor {
  factor: 'value' | 'urgency' | 'documents' | 'missing' | 'vulnerability' | 'income' | 'age';
  /** Change in the ensemble score, in points, when this factor is replaced by the average. */
  points: number;
}

export interface MlRankingInfo {
  ensemblePct: number;
  rfPct: number;
  gbPct: number;
  nnPct: number;
  factors: RankFactor[];
}

export interface EligibilityResult {
  scheme: Scheme;
  ruleVersion: number;
  outcome: EligibilityOutcome;
  checks: ConditionCheck[];
  matchedReasons: string[];
  failedReasons: string[];
  missingFields: string[];
  docsRequired: string[];
  docsHeld: string[];
  docsExpired: string[];
  score: number;
  mlRanking?: MlRankingInfo;
}

export type ApplicationStatus = 'recommended' | 'applied' | 'verified' | 'sanctioned' | 'paid';

export interface Application {
  id: string;
  memberId: string;
  householdId: string;
  schemeId: string;
  status: ApplicationStatus;
  /** One entry per stage reached, oldest first. */
  history: { status: ApplicationStatus; on: string }[];
  renewOn?: string;
}

export type CareStatus =
  | 'Scheduled'
  | 'Due'
  | 'Overdue'
  | 'Escalated'
  | 'Given'
  /** Past the upper age for the vaccine. The health centre decides what to do. */
  | 'Closed';

export type CareKind = 'vaccine' | 'anc' | 'visit' | 'refill' | 'renewal';

/** Anything with a due date that follows the parent > ASHA > health inspector chain. */
export interface CareEvent {
  id: string;
  kind: CareKind;
  memberId: string;
  householdId: string;
  title: string;
  titleMl: string;
  dueDate: string;
  doneOn?: string;
  status: CareStatus;
  daysOverdue: number;
  level: 0 | 1 | 2 | 3;
  /** Set when an earlier dose has to be given first. */
  waitingFor?: string;
}

export interface ReminderLog {
  id: string;
  eventId: string;
  memberId: string;
  householdId: string;
  title: string;
  level: 1 | 2 | 3; // L1 family, L2 ASHA, L3 Health Inspector
  channel: 'SMS' | 'Printed card' | 'App alert' | 'Dashboard';
  recipient: string;
  message: string;
  sentOn: string;
  status: 'Sent' | 'Closed';
}

export interface ChronicReading {
  /** Lets the server store a reading once even if it is sent twice. */
  id?: string;
  on: string;
  systolic?: number;
  diastolic?: number;
  sugar?: number;
  note?: string;
}

export interface ChronicFollowUp {
  id: string;
  memberId: string;
  householdId: string;
  readings: ChronicReading[];
  nextVisit: string;
  refillDue: string;
}

export type GrievanceStatus = 'Open' | 'Assigned' | 'Resolved';
export type GrievanceCategory = 'Rejected Application' | 'Wrong Data' | 'Missing Benefit' | 'Delay';

export interface Grievance {
  id: string;
  householdId: string;
  ward: string;
  applicationId?: string;
  category: GrievanceCategory;
  text: string;
  status: GrievanceStatus;
  assignedTo?: string;
  createdAt: string;
  closedOn?: string;
  resolution?: string;
}

export interface SchemeAlert {
  id: string;
  schemeId: string;
  ruleVersion: number;
  changeType: 'Rule updated' | 'New scheme';
  recheckedAt: string;
  newlyEligible: { memberId: string; householdId: string }[];
  noLongerEligibleCount: number;
}

export interface OutboxItem {
  id: string;
  entityType: 'household' | 'member' | 'care' | 'application' | 'grievance';
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorRole: UserRole;
  actorName?: string;
  action: string;
  details: string;
  timestamp: string;
}

export type ChatTag = 'ANSWER' | 'REFUSED' | 'EMERGENCY' | 'GRIEVANCE' | 'SMS' | 'HANDOFF';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  tag?: ChatTag;
  timestamp: string;
  /** Lines from an official page, shown under the answer. */
  official?: { lines: string[]; publisher: string; url: string; checked: string };
}
