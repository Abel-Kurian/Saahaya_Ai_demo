/** Lines copied word for word from official pages, so the assistant can show where a rule comes from. */
export interface OfficialSource {
  schemeIds: string[];
  publisher: string;
  url: string;
  /** The day the page was read. */
  checked: string;
  lines: string[];
}

const checked = '2026-12-30';

const KEEZHALLUR = {
  publisher: 'Keezhallur Grama Panchayat, Government of Kerala',
  url: 'https://keezhallurpanchayat.lsgkerala.gov.in/en/node/93',
  checked,
};

const PENSION_LINES = [
  'Under the scheme, eligible beneficiaries receive ₹2,000 per month.',
  'The applicant\'s family annual income should not exceed ₹1,00,000.',
  'The applicant or the applicant\'s family should not own more than two acres of land. (This condition does not apply to applicants belonging to the Scheduled Tribe (ST) category.)',
  'The applicant should not own or reside in a modern concrete house with a built-up area exceeding 2,000 square feet and modern flooring.',
  'The applicant should not be an income tax payer.',
];

export const OFFICIAL_SOURCES: OfficialSource[] = [
  {
    ...KEEZHALLUR,
    schemeIds: ['ignoaps'],
    lines: [
      ...PENSION_LINES,
      'The applicant must be 60 years of age or above.',
      'The applicant must have been a permanent resident of Kerala for more than three years.',
      'The applicant or the applicant\'s family should not own a non-taxi four-wheeler (or larger vehicle) with an engine capacity exceeding 1000 cc, except for an Ambassador car.',
      'Applicants receiving other social welfare pensions are not eligible (except persons with disabilities). A person is eligible to receive a maximum of two pensions, including EPF pension.',
    ],
  },
  {
    ...KEEZHALLUR,
    schemeIds: ['agri_pension'],
    lines: [
      ...PENSION_LINES,
      'The applicant must be 60 years of age or above.',
      'The applicant must have worked as an agricultural labourer under a landowner for at least 10 years.',
      'The applicant must be a member of the Agricultural Labour Welfare Fund.',
      'The applicant must have been a permanent resident of Kerala for at least 10 years.',
      'The applicant or the applicant\'s family should not own a non-taxi four-wheeler (or larger vehicle) with an engine capacity exceeding 1000 cc, except for an Ambassador car.',
      'Applicants receiving other social welfare pensions are not eligible (except persons with disabilities). A person is eligible to receive a maximum of two pensions, including EPF pension.',
    ],
  },
  {
    ...KEEZHALLUR,
    schemeIds: ['disability_pension'],
    lines: [
      ...PENSION_LINES,
      'The applicant must produce a Medical Certificate certifying the disability or an Identity Card issued by the Social Security Mission.',
      'There is no age limit for applying under this scheme.',
      'The applicant or the applicant\'s family should not own a non-taxi four-wheeler (or larger vehicle) with an engine capacity exceeding 1000 cc, except for an Ambassador car.',
      'Applicants who are receiving or have applied for another social welfare pension may also apply. However, a person is eligible to receive a maximum of two pensions, including EPF pension.',
    ],
  },
  {
    ...KEEZHALLUR,
    schemeIds: ['widow_pension'],
    // The same page also gives an age of 60 for this pension. That looks copied from the old age pension, so it is left out.
    lines: [
      ...PENSION_LINES,
      'Death Certificate of the husband / Certificate stating that the husband has been missing for 7 years or has abandoned the applicant (applicable for applicants who have completed 50 years of age).',
      'Self-certificate/affidavit proving that the applicant has not remarried.',
      'The applicant or the applicant\'s family should not own a non-taxi four-wheeler (or larger vehicle) with an engine capacity exceeding 1,000 cc, except an Ambassador car.',
      'Applicants receiving other social welfare pensions are not eligible (except persons with disabilities). A person is eligible to receive a maximum of two pensions, including EPF pension.',
    ],
  },
  {
    schemeIds: ['unmarried_women_pension'],
    publisher: 'Karukachal Grama Panchayat, Government of Kerala',
    url: 'https://karukachalpanchayat.lsgkerala.gov.in/en/node/74',
    checked,
    lines: [
      'Current Pension Amount: ₹2,000 per month',
      'The applicant must be 50 years of age or above.',
      'The applicant must be unmarried.',
      'The annual family income should be within the prescribed limit.',
      'The applicant should not be an income tax payer.',
      'Conditions relating to service / family pension must be satisfied.',
    ],
  },
  {
    schemeIds: ['vayomithram'],
    publisher: 'Kerala Social Security Mission',
    url: 'https://socialsecuritymission.gov.in/vayomithram/',
    checked,
    lines: [
      'Vayomithram provides medicines free of cost by conducting mobile clinics in ward basis in the area. There are no economic criteria for availing the service.',
      'This service intends to provide free check up and medicine and palliative care for the elderly bed ridden patients in the project area.',
      'Senior Citizens above the age of 65 years residing in the Corporation/Municipality are eligible',
    ],
  },
  {
    schemeIds: ['sthree_suraksha'],
    publisher: 'Kerala Budget Speech 2026-27',
    url: 'https://finance.kerala.gov.in/includeWeb/fileViewer.jsp?dId=d6wd6wa9zh2sg3t',
    checked,
    lines: [
      'financial assistance of Rs. 1000 per month to women, including trans-women, aged between 35 and 60 who are not the beneficiaries of any other existing social security scheme.',
    ],
  },
  {
    schemeIds: ['kasp_pmjay'],
    publisher: 'State Health Agency, Kerala',
    url: 'https://sha.kerala.gov.in/?page_id=110&lang=en',
    checked,
    lines: [
      'It provides a cover of Rs. 5 lakhs per family per year for secondary and tertiary care hospitalization across public and private empaneled hospitals.',
      'There is no restriction on the family size, age or gender.',
      'All pre-existing conditions are covered from day one.',
      'It covers up to 3 days of pre-hospitalization and 15 days post-hospitalization expenses such as diagnostics and medicines.',
    ],
  },
  {
    schemeIds: ['ayushman_vay_vandana'],
    publisher: 'Press Information Bureau, Government of India',
    url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2330009',
    checked,
    lines: [
      'Under Ayushman Vay Vandana, all senior citizens aged 70 years and above are eligible for health coverage of up to ₹5 lakh per family per year for secondary and tertiary care hospitalisation.',
    ],
  },
  {
    schemeIds: ['pmmvy'],
    publisher: 'Ministry of Women and Child Development',
    url: 'https://pmmvy.wcd.gov.in/Home/FrequentlyAskedQuestions',
    checked,
    lines: [
      'The PMMVY benefit of Rs 5000/- is given for the first child in two instalments (first instalment of ₹3000/- after Ante-Natal Check-up (ANC) and second instalment of ₹2000/- after the childbirth and 14 weeks of universal immunization).',
      'Rs. 6000/- is given for the second child (if girl child) in a single instalment after the childbirth and completion of universal immunization within 14 weeks.',
      'A beneficiary is eligible to register in PMMVY till 270 days from childbirth',
      'Women whose net family income is less than ₹8 Lakh per annum',
      'The mandatory provision of the husband’s Aadhaar has been removed.',
    ],
  },
  {
    schemeIds: ['jsy'],
    publisher: 'National Health Mission',
    url: 'https://nhm.gov.in/index1.php?lang=1&level=3&sublinkid=841&lid=309',
    checked,
    lines: [
      'All BPL/Scheduled Caste/Scheduled Tribe (SC/ST) women delivering in a government health centre, such as SC/PHC/CHC/FRU/general wards of district or state hospital',
      'BPL/SC/ST women in accredited private institutions',
    ],
  },
  {
    schemeIds: ['uip'],
    publisher: 'National Health Mission',
    url: 'https://nhm.gov.in/index1.php?lang=1&level=2&sublinkid=824&lid=220',
    checked,
    lines: [
      'Under UIP, immunization is providing free of cost against 12 vaccine preventable diseases',
      'A child is said to be fully immunized if child receives all due vaccine as per national immunization schedule within 1st year age of child.',
    ],
  },
  {
    schemeIds: ['life_mission'],
    publisher: 'Local Self Government Department, Kerala',
    url: 'https://lsgkerala.gov.in/en/projects/life_mission',
    checked,
    lines: ['A massive housing campaign to build houses for families without land or housing.', 'All landless and homeless will be rehabilitated.'],
  },
  {
    schemeIds: ['pm_ujjwala'],
    publisher: 'Pradhan Mantri Ujjwala Yojana',
    url: 'https://www.pmuy.gov.in/ujjwala2.html',
    checked,
    lines: [
      'The applicant must be a woman who has attained 18 years of age.',
      'There should be no other LPG connection from any Oil Marketing Company (OMC) within the same household.',
      'The adult woman must belong to a poor household based on submission of a deprivation declaration (as per prescribed format).',
    ],
  },
  {
    schemeIds: ['pm_kisan'],
    publisher: 'PM-KISAN Operational Guidelines, Ministry of Agriculture',
    url: 'https://fw.pmkisan.gov.in/Documents/Revised%20Operational%20Guidelines%20-%20PM-Kisan%20Scheme.pdf',
    checked,
    lines: [
      'Under the Scheme an amount of Rs.6000/- per year is released by the Central Government online directly into the bank accounts of the eligible farmers',
      'a family comprising of husband, wife and minor children who own cultivable land as per land records of the concerned State/UT',
      'All Persons who paid Income Tax in last assessment year.',
      'All superannuated/retired pensioners whose monthly pension is Rs.10,000/-or more (Excluding Multi Tasking Staff / Class IV/Group D employees)',
    ],
  },
  {
    schemeIds: ['pm_sym'],
    publisher: 'Ministry of Labour & Employment',
    url: 'https://www.labour.gov.in/static/uploads/2025/06/2e7e01b90e6358cb82f396615fc87a94.pdf',
    checked,
    lines: [
      'Age Requirement: 18 to 40 years.',
      'Income Limit: Monthly income should be 15,000 or less.',
      'Should not be receiving benefits from any other government pension scheme.',
      'If the beneficiary passes away, the spouse receives 50% of the pension amount as a family pension.',
    ],
  },
  {
    schemeIds: ['egrantz'],
    publisher: 'Scheduled Castes Development Department, Kerala (SC students only)',
    url: 'https://scdd.kerala.gov.in/post-metric-education',
    checked,
    lines: [
      'Post Matric Scholarship for SC Students 60% CSS and 40% State Govt (Income Up to 2.5 lakhs)',
      'Post Matric Scholarship for SC Students 100% State Govt.(Income above 2.5 lakhs)',
    ],
  },
  {
    schemeIds: ['sukanya_samriddhi'],
    publisher: 'National Savings Institute',
    url: 'https://www.nsiindia.gov.in/InternalPage.aspx?Id_Pk=89',
    checked,
    lines: [
      'Minimum deposit ₹ 250/- Maximum deposit ₹ 1.5 Lakh in a financial year.',
      'Account can be opened in the name of a girl child till she attains the age of 10 years.',
      'Only one account can be opened in the name of a girl child.',
      'Interest earned in the account is free from Income Tax under Section -10 of I.T.Act.',
    ],
  },
];
