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
  | 'student';

export type SyncStatus = 'synced' | 'pending';

export interface Household {
  id: string;
  headName: string;
  ward: string;
  panchayat: string;
  areaType: AreaType;
  rationCardType: RationCardType;
  incomeBand: IncomeBand;
  landCents: number;
  houseType: HouseType;
  hasLpg: boolean;
  hasPmJaySecc: boolean;
  phone: string;
  phoneOwner: string;
  preferredLanguage: Language;
  smsConsent: boolean;
  dataConsent: boolean;
  consentDate: string;
  updatedAt: string;
  syncStatus: SyncStatus;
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
  monthlyIncome: number;
  isTaxPayer: boolean;
  hasEpfEsi: boolean;
  hasServicePension: boolean;
  onOtherPension: boolean;
  disabilityType: string;
  disabilityPct: number;
  isBedridden: boolean;
  carerName?: string;
  isPregnant: boolean;
  edd?: string; // Expected delivery date YYYY-MM-DD
  livingChildrenCount: number;
  institutionalDeliveryPlanned: boolean;
  chronicConditions: ('BP' | 'DM')[];
  isStudying: boolean;
  courseLevel?: string;
  aadhaarLast4: string;
  heldDocuments: string[];
  schemesReceived: string[];
  vaccinesGiven: string[];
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

export interface Scheme {
  id: string;
  name: string;
  nameMl: string;
  level: 'Centre' | 'Kerala';
  category: SchemeCategory;
  benefit: string;
  benefitMl: string;
  monthlyValueInr: number;
  docsRequired: string[];
  whereToApply: string;
  statusNote?: string;
}

export type RuleOperator = '=' | '!=' | '>=' | '<=' | '>' | '<' | 'in' | 'not_in';

export interface RuleCondition {
  scope: 'member' | 'household';
  field: string;
  op: RuleOperator;
  value: string | number | boolean | (string | number)[];
  label: string;
}

export interface EligibilityRule {
  id: string;
  schemeId: string;
  version: number;
  active: boolean;
  effectiveFrom: string;
  all: RuleCondition[];
  any?: RuleCondition[];
  none?: RuleCondition[];
  docs: string[];
  urgency: 1 | 2 | 3; // 3 highest
}

export type EligibilityOutcome = 'eligible' | 'missing_info' | 'not_eligible';

export interface MlRankingInfo {
  ensemblePct: number;
  rfPct: number;
  gbPct: number;
  nnPct: number;
  drivers: string[];
}

export interface EligibilityResult {
  scheme: Scheme;
  ruleVersion: number;
  outcome: EligibilityOutcome;
  matchedReasons: string[];
  failedReasons: string[];
  missingFields: string[];
  docsRequired: string[];
  docsHeld: string[];
  score: number;
  mlRanking?: MlRankingInfo;
}

export type ApplicationStatus =
  | 'recommended'
  | 'applied'
  | 'verified'
  | 'sanctioned'
  | 'paid';

export interface Application {
  id: string;
  memberId: string;
  householdId: string;
  memberName: string;
  schemeId: string;
  schemeName: string;
  status: ApplicationStatus;
  appliedOn?: string;
  verifiedOn?: string;
  sanctionedOn?: string;
  paidOn?: string;
  renewOn?: string;
  stuckReason?: string;
  ocrVerifiedDocs: string[];
}

export type VaccineStatus = 'Scheduled' | 'Due' | 'Overdue' | 'Escalated' | 'Given';

export interface ReminderLog {
  id: string;
  targetId: string;
  targetLabel: string;
  level: 1 | 2 | 3; // L1 Parent, L2 ASHA, L3 Health Inspector
  channel: 'SMS' | 'Printed Card' | 'App Alert' | 'Dashboard';
  recipient: string;
  message: string;
  sentAt: string;
  status: 'Sent' | 'Closed';
}

export interface VaccinationRecord {
  id: string;
  memberId: string;
  householdId: string;
  memberName: string;
  ward: string;
  vaccine: string;
  doseNo: number;
  dueDate: string;
  givenOn?: string;
  status: VaccineStatus;
  escalationLevel: 0 | 1 | 2 | 3;
  daysOverdue: number;
}

export interface PregnancyRecord {
  id: string;
  memberId: string;
  householdId: string;
  memberName: string;
  ward: string;
  edd: string;
  nextAncDate: string;
  ancDoneCount: number;
  ancTotalCount: number;
  linkedSchemes: string[];
  status: 'On Track' | 'ANC Due' | 'Overdue';
}

export interface ChronicFollowUp {
  id: string;
  memberId: string;
  householdId: string;
  memberName: string;
  ward: string;
  condition: 'BP' | 'DM' | 'BP & DM';
  lastReading: string;
  nextVisit: string;
  refillDue: string;
  isBedridden: boolean;
}

export type GrievanceStatus = 'Open' | 'Assigned' | 'Resolved';

export interface Grievance {
  id: string;
  householdId: string;
  householdLabel: string;
  ward: string;
  applicationId?: string;
  category: 'Rejected Application' | 'Wrong Data' | 'Missing Benefit' | 'Delay';
  text: string;
  status: GrievanceStatus;
  assignedTo: string;
  createdAt: string;
  closedOn?: string;
}

export interface SchemeAlert {
  id: string;
  schemeId: string;
  schemeName: string;
  ruleVersion: number;
  changeType: 'Rule Updated' | 'New Scheme Published';
  recheckedAt: string;
  newlyEligibleCount: number;
  newlyEligibleNames: string[];
}

export interface OutboxItem {
  id: string;
  entityType: 'household' | 'member' | 'vaccine' | 'application' | 'grievance';
  entityId: string;
  action: 'UPSERT' | 'MARK_GIVEN' | 'UPDATE_STATUS';
  summary: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorRole: UserRole;
  action: string;
  details: string;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  tag?: 'DB-GROUNDED' | 'REFUSED-POLICY' | 'EMERGENCY-108' | 'GRIEVANCE-LOGGED' | 'SMS-KEYWORD';
  timestamp: string;
}
