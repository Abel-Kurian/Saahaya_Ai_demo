-- Sahaaya tables. Every record belongs to one panchayat.
-- No images and no Aadhaar digits are kept. NULL means "not asked yet".

create table panchayats (
  id text primary key,
  name text not null unique
);

create table wards (
  id text primary key,
  panchayat_id text not null references panchayats,
  name text not null,
  unique (panchayat_id, name),
  unique (id, panchayat_id)
);

create table households (
  id text primary key,
  panchayat_id text not null,
  ward_id text not null,
  head_name text not null check (head_name <> ''),
  area_type text not null check (area_type in ('rural', 'urban')),
  ration_card text not null check (ration_card in ('AAY', 'PHH', 'BLUE', 'WHITE', 'NONE')),
  income_band text not null check (income_band in ('BPL', 'LOW', 'MIDDLE', 'HIGH')),
  income_up_to_1_lakh boolean,
  land_cents numeric(9, 2) check (land_cents >= 0),
  house_type text not null check (house_type in ('homeless', 'kacha', 'semi_pucca', 'pucca')),
  has_lpg boolean,
  has_pmjay_secc boolean,
  phone text check (phone ~ '^[6-9][0-9]{9}$'),
  phone_owner text,
  language text not null default 'ml' check (language in ('en', 'ml')),
  sms_consent boolean not null default false,
  -- Nothing is recorded without consent.
  data_consent boolean not null check (data_consent),
  consent_date date not null,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (ward_id, panchayat_id) references wards (id, panchayat_id),
  unique (id, panchayat_id),
  unique (id, ward_id)
);
create index on households (ward_id);

create table members (
  id text primary key,
  household_id text not null references households,
  name text not null check (name <> ''),
  dob date not null check (dob <= current_date + 1),
  gender text not null check (gender in ('female', 'male', 'transgender')),
  marital_status text not null check (marital_status in ('single', 'married', 'widowed', 'deserted', 'unmarried')),
  relation text not null,
  caste text not null check (caste in ('SC', 'ST', 'OBC', 'GENERAL')),
  is_fisher_family boolean not null default false,
  occupation text not null check (occupation in ('farmer', 'agri_worker', 'unorganised', 'govt_employee', 'unemployed', 'homemaker', 'student', 'none')),
  monthly_income numeric(12, 2) check (monthly_income >= 0),
  is_tax_payer boolean,
  has_epf_esi boolean,
  has_service_pension boolean,
  on_other_pension boolean,
  disability_type text,
  disability_pct int not null default 0 check (disability_pct between 0 and 100),
  is_bedridden boolean not null default false,
  carer_name text,
  is_pregnant boolean not null default false,
  due_date date,
  living_children int check (living_children >= 0),
  second_child_is_girl boolean,
  hospital_delivery_planned boolean,
  chronic_conditions text[] not null default '{}' check (chronic_conditions <@ array['BP', 'DM']),
  is_studying boolean not null default false,
  education_level text check (education_level in ('school', 'higher_secondary', 'diploma', 'degree', 'postgraduate')),
  course text,
  schemes_received text[] not null default '{}',
  version int not null default 1,
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);
create index on members (household_id);

-- That a document was seen, and its number so it can be checked online. Never a picture of it.
create table member_documents (
  member_id text not null references members,
  type text not null,
  certificate_no text,
  valid_until date,
  source text not null check (source in ('seen', 'scan')),
  added_on date not null,
  primary key (member_id, type)
);

create table vaccine_doses (
  member_id text not null references members,
  dose_id text not null,
  given_on date check (given_on <= current_date + 1), -- NULL when the card shows the dose but the date cannot be read
  primary key (member_id, dose_id)
);

create table pregnancy_visits (
  member_id text not null references members,
  visit_no int not null check (visit_no > 0),
  done_on date not null check (done_on <= current_date + 1),
  primary key (member_id, visit_no)
);

create table follow_ups (
  id text primary key,
  member_id text not null unique references members,
  next_visit date not null,
  refill_due date not null,
  version int not null default 1,
  updated_at timestamptz not null default now()
);

create table readings (
  id text primary key, -- made by the phone, so sending the same reading twice stores it once
  member_id text not null references members,
  taken_on date not null check (taken_on <= current_date + 1),
  systolic int check (systolic between 40 and 300),
  diastolic int check (diastolic between 20 and 200),
  sugar int check (sugar between 10 and 1000),
  note text
);
create index on readings (member_id);

-- Schemes and rules belong to a panchayat, so one admin's change never reaches another panchayat.
create table schemes (
  panchayat_id text not null references panchayats,
  id text not null,
  name text not null,
  name_ml text not null,
  level text not null check (level in ('Centre', 'Kerala')),
  category text not null,
  benefit text not null,
  benefit_ml text not null,
  monthly_value_inr numeric(12, 2) not null,
  per_household boolean not null default false,
  is_social_pension boolean not null default false,
  no_application boolean not null default false,
  renewal_months int,
  where_to_apply text not null,
  availability text not null check (availability in ('open', 'on_hold', 'not_in_state')),
  status_note text,
  status_note_ml text,
  last_checked date,
  primary key (panchayat_id, id)
);

-- Old versions stay, so a past result can always be explained.
create table scheme_rules (
  panchayat_id text not null,
  scheme_id text not null,
  version int not null check (version > 0),
  active boolean not null,
  effective_from date not null,
  effective_to date,
  conditions jsonb not null, -- { all, any, none }, as the app's rule engine reads them
  documents text[] not null,
  urgency int not null check (urgency between 1 and 3),
  primary key (panchayat_id, scheme_id, version),
  foreign key (panchayat_id, scheme_id) references schemes
);

create table applications (
  id text primary key,
  panchayat_id text not null,
  household_id text not null,
  member_id text not null,
  scheme_id text not null,
  status text not null check (status in ('recommended', 'applied', 'verified', 'sanctioned', 'paid')),
  renew_on date,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (household_id, panchayat_id) references households (id, panchayat_id),
  foreign key (member_id, household_id) references members (id, household_id),
  foreign key (panchayat_id, scheme_id) references schemes,
  unique (id, household_id)
);
create index on applications (household_id);

create table application_steps (
  application_id text not null references applications,
  status text not null check (status in ('recommended', 'applied', 'verified', 'sanctioned', 'paid')),
  reached_on date not null,
  primary key (application_id, status)
);

create table grievances (
  id text primary key,
  household_id text not null,
  ward_id text not null,
  application_id text,
  category text not null check (category in ('Rejected Application', 'Wrong Data', 'Missing Benefit', 'Delay')),
  body text not null check (body <> ''),
  status text not null default 'Open' check (status in ('Open', 'Assigned', 'Resolved')),
  assigned_to text,
  created_on date not null default current_date,
  closed_on date,
  resolution text,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (household_id, ward_id) references households (id, ward_id) on update cascade,
  foreign key (application_id, household_id) references applications (id, household_id),
  check ((status = 'Resolved') = (closed_on is not null and resolution is not null))
);
create index on grievances (ward_id);

create table accounts (
  id text primary key,
  panchayat_id text not null references panchayats,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  name text not null check (name <> ''),
  role text not null check (role in ('ASHA', 'HI', 'ADMIN', 'CITIZEN')),
  job_title text,
  ward_id text,
  household_id text,
  must_change boolean not null default true,
  disabled boolean not null default false,
  created_on date not null default current_date,
  foreign key (ward_id, panchayat_id) references wards (id, panchayat_id),
  foreign key (household_id, panchayat_id) references households (id, panchayat_id),
  -- A field officer always has a ward and a citizen always has a family. Nobody else has either.
  check ((role = 'ASHA') = (ward_id is not null)),
  check ((role = 'CITIZEN') = (household_id is not null))
);

-- Kept apart from accounts because the server may not read it. signin.sql has the only ways in.
create table credentials (
  account_id text primary key references accounts,
  algorithm text not null,
  iterations int not null,
  salt text not null,
  hash text not null
);

-- Only a fingerprint of each token is kept, so a copy of this table cannot be used to sign in.
create table sessions (
  token_hash text primary key,
  account_id text not null references accounts,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on sessions (account_id);

create table failed_tries (
  name text primary key, -- a username, or +family for sign-up
  tries int not null,
  locked_until timestamptz not null,
  last_try timestamptz not null
);

-- Who changed what and when. Holds column names, never the values.
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  account_id text, -- NULL for changes made by setup scripts
  panchayat_id text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'SIGN_IN', 'PASSWORD')),
  table_name text not null,
  row_id text not null,
  columns text[]
);
create index on audit_log (panchayat_id, at desc);
