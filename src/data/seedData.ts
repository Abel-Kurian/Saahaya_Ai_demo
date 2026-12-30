import {
  Application,
  ApplicationStatus,
  ChronicFollowUp,
  DoseGiven,
  Grievance,
  HeldDocument,
  Household,
  Member,
} from '../types/models';
import { addDays, addMonths, todayISO } from '../utils/dates';
import { DOC } from '../engine/documents';
import { IMMUNIZATION_SCHEDULE } from '../engine/careSchedule';

/**
 * Invented families for demonstrations. No real person is described here.
 * Dates are set relative to the day the demo starts, so there is always something due.
 */

export const DEMO_PROFILES = {
  asha: { name: 'Sunitha M.', ward: 'Ward 4' },
  inspector: { name: 'Biju Thomas' },
  admin: { name: 'Panchayat office' },
  citizen: { name: 'Rajan K.', householdId: 'hh_002' },
};

const PANCHAYAT = 'Mulanthuruthy';

export interface SeedData {
  households: Household[];
  members: Member[];
  applications: Application[];
  chronicFollowUps: ChronicFollowUp[];
  grievances: Grievance[];
}

export function buildSeed(today: string = todayISO()): SeedData {
  const ago = (days: number) => addDays(today, -days);
  const ahead = (days: number) => addDays(today, days);
  const yearsOld = (years: number, extraDays = 40) => addDays(addMonths(today, -years * 12), -extraDays);
  const consentDate = ago(120);

  const docs = (...types: (string | [string, string])[]): HeldDocument[] =>
    types.map((t) => ({
      type: Array.isArray(t) ? t[0] : t,
      validUntil: Array.isArray(t) ? t[1] : undefined,
      source: 'seen',
      addedOn: consentDate,
    }));

  /** Every dose due by a given age, given on time, leaving out the ones listed. */
  const dosesUpTo = (dob: string, months: number, except: string[] = []): DoseGiven[] =>
    IMMUNIZATION_SCHEDULE.filter((d) => {
      const dueMonths = d.at.months ?? ((d.at.weeks ?? 0) * 7 + (d.at.days ?? 0)) / 30.4;
      return dueMonths <= months && !except.includes(d.id);
    }).map((d) => ({
      doseId: d.id,
      givenOn: d.at.months ? addMonths(dob, d.at.months) : addDays(dob, (d.at.weeks ?? 0) * 7 + (d.at.days ?? 0)),
    }));

  const household = (id: string, headName: string, ward: string, extra: Partial<Household>): Household => ({
    id,
    headName,
    ward,
    panchayat: PANCHAYAT,
    areaType: ward === 'Ward 5' ? 'urban' : 'rural',
    rationCardType: 'PHH',
    incomeBand: 'LOW',
    incomeUpTo1Lakh: true,
    landCents: 5,
    houseType: 'semi_pucca',
    hasLpg: true,
    hasPmJaySecc: true,
    phone: '',
    phoneOwner: headName,
    preferredLanguage: 'ml',
    smsConsent: true,
    dataConsent: true,
    consentDate,
    updatedAt: `${ago(12)}T09:30:00Z`,
    syncStatus: 'synced',
    ...extra,
  });

  const member = (id: string, householdId: string, name: string, dob: string, extra: Partial<Member>): Member => ({
    id,
    householdId,
    name,
    dob,
    gender: 'female',
    maritalStatus: 'married',
    relationToHead: 'Head',
    casteCategory: 'OBC',
    isFisherFamily: false,
    occupation: 'homemaker',
    monthlyIncome: 0,
    isTaxPayer: false,
    hasEpfEsi: false,
    hasServicePension: false,
    onOtherPension: false,
    disabilityType: '',
    disabilityPct: 0,
    isBedridden: false,
    isPregnant: false,
    ancVisits: [],
    chronicConditions: [],
    isStudying: false,
    aadhaarLast4: '',
    documents: [],
    schemesReceived: [],
    doses: [],
    ...extra,
  });

  const child = (id: string, hh: string, name: string, dob: string, extra: Partial<Member>): Member =>
    member(id, hh, name, dob, { maritalStatus: 'single', occupation: 'none', relationToHead: 'Child', ...extra });

  const households = [
    household('hh_001', 'Lakshmi Amma', 'Ward 4', {
      rationCardType: 'AAY', incomeBand: 'BPL', landCents: 0, houseType: 'kacha', hasLpg: false, phone: '9000000001',
    }),
    household('hh_002', 'Rajan K.', 'Ward 4', { incomeUpTo1Lakh: false, landCents: 18, phone: '9000000002', preferredLanguage: 'en' }),
    household('hh_003', 'Fathima Beevi', 'Ward 5', { landCents: 4, hasPmJaySecc: false, phone: '9000000003', phoneOwner: 'Suhara P.' }),
    household('hh_004', 'Mary Joseph', 'Ward 4', { rationCardType: 'AAY', incomeBand: 'BPL', landCents: 3, hasPmJaySecc: undefined, phone: '9000000004' }),
    household('hh_005', 'Suresh Babu', 'Ward 4', { rationCardType: 'BLUE', incomeUpTo1Lakh: false, landCents: 7, houseType: 'pucca', phone: '9000000005', preferredLanguage: 'en' }),
    household('hh_006', 'Omana Kuttan', 'Ward 4', {
      rationCardType: 'AAY', incomeBand: 'BPL', landCents: 0, houseType: 'homeless', hasLpg: false, phone: '', smsConsent: false,
    }),
    household('hh_007', 'Abdul Rahman', 'Ward 5', { landCents: 6, phone: '9000000007' }),
    household('hh_008', 'Thomas Varghese', 'Ward 5', {
      rationCardType: 'WHITE', incomeBand: 'MIDDLE', incomeUpTo1Lakh: false, landCents: 32, houseType: 'pucca', hasPmJaySecc: false, phone: '9000000008', preferredLanguage: 'en',
    }),
  ];

  const meeraDob = addMonths(ago(5), -9); // nine-month doses fell due five days ago
  const adilDob = addDays(today, -(14 * 7 + 9)); // fourteen-week doses are nine days late
  const devikaDob = addDays(addMonths(today, -16), 4); // sixteen-month doses fall due in four days
  const nihalDob = addMonths(ago(20), -60);

  const members = [
    member('mem_001', 'hh_001', 'Lakshmi Amma', '1958-05-14', {
      maritalStatus: 'widowed', casteCategory: 'SC', occupation: 'agri_worker', monthlyIncome: 1500, livingChildrenCount: 2,
      chronicConditions: ['BP', 'DM'], aadhaarLast4: '4821',
      documents: docs(DOC.aadhaar, DOC.ration, DOC.death, DOC.bank, [DOC.income, ago(25)]),
    }),
    member('mem_002', 'hh_001', 'Anitha M.', '1996-08-20', {
      relationToHead: 'Daughter-in-law', casteCategory: 'SC', isPregnant: true, edd: ahead(82), livingChildrenCount: 0,
      institutionalDeliveryPlanned: true, ancVisits: [{ visitNo: 1, doneOn: ago(110) }, { visitNo: 2, doneOn: ago(55) }],
      aadhaarLast4: '9104', documents: docs(DOC.aadhaar, DOC.mcp, DOC.ration, DOC.bank),
    }),
    member('mem_003', 'hh_002', 'Rajan K.', '1984-03-11', {
      gender: 'male', occupation: 'farmer', monthlyIncome: 9500, livingChildrenCount: 2, aadhaarLast4: '3319',
      documents: docs(DOC.aadhaar, DOC.land, DOC.bank, DOC.ration),
    }),
    child('mem_004', 'hh_002', 'Meera Rajan', meeraDob, {
      relationToHead: 'Daughter', documents: docs(DOC.birth, DOC.mcp), doses: dosesUpTo(meeraDob, 4),
    }),
    member('mem_005', 'hh_002', 'Karthik Rajan', yearsOld(19), {
      gender: 'male', maritalStatus: 'unmarried', relationToHead: 'Son', occupation: 'student', isStudying: true, educationLevel: 'degree',
      courseLevel: 'BSc Computer Science', aadhaarLast4: '7742', documents: docs(DOC.aadhaar, DOC.caste, DOC.bonafide, DOC.bank),
    }),
    member('mem_008', 'hh_002', 'Sindhu Rajan', '1987-01-22', {
      relationToHead: 'Wife', livingChildrenCount: 2, aadhaarLast4: '5530', documents: docs(DOC.aadhaar, DOC.ration, DOC.bank),
    }),
    member('mem_006', 'hh_003', 'Fathima Beevi', '1953-04-02', {
      maritalStatus: 'widowed', casteCategory: 'GENERAL', occupation: 'unemployed', onOtherPension: true, disabilityType: 'Stroke',
      disabilityPct: 75, isBedridden: true, carerName: 'Suhara P.', livingChildrenCount: 3, chronicConditions: ['BP', 'DM'],
      aadhaarLast4: '6510', documents: docs(DOC.aadhaar, DOC.ration, [DOC.disability, ahead(700)], DOC.bedridden, DOC.carerAadhaar, DOC.bank),
      schemesReceived: ['widow_pension'],
    }),
    member('mem_007', 'hh_003', 'Suhara P.', '1973-09-15', {
      maritalStatus: 'unmarried', relationToHead: 'Daughter', casteCategory: 'GENERAL', occupation: 'unorganised', monthlyIncome: 6500,
      livingChildrenCount: 0, aadhaarLast4: '2298', documents: docs(DOC.aadhaar, DOC.ration),
    }),
    member('mem_009', 'hh_004', 'Mary Joseph', '1961-11-30', {
      maritalStatus: 'deserted', casteCategory: 'OBC', occupation: 'unemployed', isTaxPayer: undefined, onOtherPension: undefined,
      chronicConditions: ['BP'], aadhaarLast4: '1187', documents: docs(DOC.aadhaar, DOC.ration, [DOC.income, ahead(18)]),
    }),
    child('mem_010', 'hh_004', 'Nihal Joseph', nihalDob, {
      gender: 'male', relationToHead: 'Grandson', doses: dosesUpTo(nihalDob, 58), documents: docs(DOC.birth, DOC.mcp),
    }),
    member('mem_011', 'hh_005', 'Suresh Babu', '1990-07-08', {
      gender: 'male', occupation: 'unorganised', monthlyIncome: 11000, hasEpfEsi: undefined, livingChildrenCount: 1, aadhaarLast4: '9043',
      documents: docs(DOC.aadhaar, DOC.bank, DOC.ration),
    }),
    member('mem_012', 'hh_005', 'Remya Suresh', '1994-02-17', {
      relationToHead: 'Wife', isPregnant: true, edd: ahead(190), livingChildrenCount: 1, institutionalDeliveryPlanned: true,
      aadhaarLast4: '6621', documents: docs(DOC.aadhaar, DOC.mcp),
    }),
    child('mem_013', 'hh_005', 'Devika Suresh', devikaDob, {
      relationToHead: 'Daughter', doses: dosesUpTo(devikaDob, 10), documents: docs(DOC.birth, DOC.mcp),
    }),
    member('mem_014', 'hh_006', 'Omana Kuttan', '1949-06-03', {
      maritalStatus: 'widowed', casteCategory: 'ST', occupation: 'agri_worker', isBedridden: true, chronicConditions: ['BP'],
      livingChildrenCount: 0, aadhaarLast4: '3075', documents: docs(DOC.aadhaar, DOC.ration),
    }),
    member('mem_015', 'hh_007', 'Abdul Rahman', '1986-12-05', {
      gender: 'male', casteCategory: 'OBC', occupation: 'unorganised', monthlyIncome: 13000, livingChildrenCount: 2, aadhaarLast4: '8816',
      documents: docs(DOC.aadhaar, DOC.bank, DOC.ration),
    }),
    member('mem_016', 'hh_007', 'Shahina Rahman', '1991-05-19', {
      relationToHead: 'Wife', livingChildrenCount: 2, aadhaarLast4: '7093', documents: docs(DOC.aadhaar, DOC.ration),
    }),
    child('mem_017', 'hh_007', 'Adil Rahman', adilDob, {
      gender: 'male', relationToHead: 'Son', doses: dosesUpTo(adilDob, 2.5), documents: docs(DOC.birth, DOC.mcp),
    }),
    member('mem_018', 'hh_008', 'Thomas Varghese', '1954-09-09', {
      gender: 'male', casteCategory: 'GENERAL', occupation: 'none', hasServicePension: true, isTaxPayer: true, chronicConditions: ['DM'],
      aadhaarLast4: '5408', documents: docs(DOC.aadhaar, DOC.ration, DOC.bank),
    }),
  ];

  const STAGES: ApplicationStatus[] = ['recommended', 'applied', 'verified', 'sanctioned', 'paid'];
  /** Days ago that "applied", "verified", "sanctioned" and "paid" were reached. */
  const application = (id: string, memberId: string, householdId: string, schemeId: string, reached: number[]): Application => ({
    id,
    memberId,
    householdId,
    schemeId,
    status: STAGES[reached.length],
    history: reached.map((d, i) => ({ status: STAGES[i + 1], on: ago(d) })),
  });

  const applications: Application[] = [
    application('app_001', 'mem_001', 'hh_001', 'widow_pension', [54, 37]),
    application('app_002', 'mem_001', 'hh_001', 'life_mission', [75]),
    { ...application('app_003', 'mem_003', 'hh_002', 'pm_kisan', [141, 126, 110, 89]) },
    application('app_004', 'mem_006', 'hh_003', 'aswasakiranam', [89, 70, 41]),
    application('app_005', 'mem_005', 'hh_002', 'egrantz', [12]),
    { ...application('app_006', 'mem_006', 'hh_003', 'widow_pension', [420, 400, 380, 362]), renewOn: ahead(3) },
    application('app_007', 'mem_015', 'hh_007', 'kasp_pmjay', [20, 8]),
  ];

  const chronicFollowUps: ChronicFollowUp[] = [
    {
      id: 'chr_001', memberId: 'mem_001', householdId: 'hh_001', nextVisit: ago(4), refillDue: ahead(2),
      readings: [
        { on: ago(94), systolic: 156, diastolic: 96, sugar: 171 },
        { on: ago(64), systolic: 152, diastolic: 94, sugar: 163 },
        { on: ago(34), systolic: 148, diastolic: 92, sugar: 156 },
      ],
    },
    {
      id: 'chr_002', memberId: 'mem_006', householdId: 'hh_003', nextVisit: ahead(5), refillDue: ahead(9),
      readings: [{ on: ago(27), systolic: 138, diastolic: 86, note: 'Palliative visit done' }],
    },
    { id: 'chr_003', memberId: 'mem_009', householdId: 'hh_004', nextVisit: ahead(12), refillDue: ahead(16), readings: [{ on: ago(18), systolic: 142, diastolic: 88 }] },
    { id: 'chr_004', memberId: 'mem_014', householdId: 'hh_006', nextVisit: ago(8), refillDue: ago(1), readings: [{ on: ago(38), systolic: 150, diastolic: 90 }] },
    { id: 'chr_005', memberId: 'mem_018', householdId: 'hh_008', nextVisit: ahead(20), refillDue: ahead(14), readings: [{ on: ago(10), sugar: 142 }] },
  ];

  const grievances: Grievance[] = [
    {
      id: 'grv_001', householdId: 'hh_001', ward: 'Ward 4', applicationId: 'app_002', category: 'Delay',
      text: 'LIFE Mission application has not moved since October.', status: 'Assigned', assignedTo: 'Panchayat clerk', createdAt: ago(24),
    },
    {
      id: 'grv_002', householdId: 'hh_003', ward: 'Ward 5', applicationId: 'app_004', category: 'Missing Benefit',
      text: 'Aswasakiranam was sanctioned but the money has not reached the bank account.', status: 'Open', createdAt: ago(18),
    },
    {
      id: 'grv_003', householdId: 'hh_002', ward: 'Ward 4', category: 'Wrong Data', text: 'Ration card shows the wrong ward number.',
      status: 'Resolved', assignedTo: 'Panchayat clerk', createdAt: ago(46), closedOn: ago(31), resolution: 'Corrected in the ration card database.',
    },
  ];

  return { households, members, applications, chronicFollowUps, grievances };
}

/** Sample certificate text for the scan demo. The names match the demo families. */
export function certificateSamples(today: string): { id: string; en: string; ml: string; text: string }[] {
  const dmy = (iso: string) => iso.split('-').reverse().join('-');
  return [
    {
      id: 'ration', en: 'Ration card', ml: 'റേഷൻ കാർഡ്',
      text: 'GOVERNMENT OF KERALA - CIVIL SUPPLIES\nRATION CARD\nCard Type: AAY\nHead: LAKSHMI AMMA\nWard: 04, Mulanthuruthy',
    },
    {
      id: 'income', en: 'Income certificate', ml: 'വരുമാന സർട്ടിഫിക്കറ്റ്',
      text: `REVENUE DEPARTMENT - KERALA\nINCOME CERTIFICATE\nApplicant: LAKSHMI AMMA\nAnnual Family Income: Rs. 28,000/-\nValid Until: ${dmy(addDays(today, 330))}`,
    },
    {
      id: 'income_old', en: 'Expired income certificate', ml: 'കാലാവധി കഴിഞ്ഞ സർട്ടിഫിക്കറ്റ്',
      text: `REVENUE DEPARTMENT - KERALA\nINCOME CERTIFICATE\nApplicant: MARY JOSEPH\nAnnual Family Income: Rs. 41,000/-\nValid Until: ${dmy(addDays(today, -60))}`,
    },
    {
      id: 'disability', en: 'Disability certificate', ml: 'ഭിന്നശേഷി സർട്ടിഫിക്കറ്റ്',
      text: 'UNIQUE DISABILITY ID (UDID)\nName: FATHIMA BEEVI\nDisability Type: Locomotor\nPercentage of Disability: 75%\nAadhaar Ref: XXXX-XXXX-6510',
    },
  ];
}
