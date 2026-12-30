# Sahaaya AI

Welfare scheme matching and health reminders for households in Kerala, through the field officer.

React Native (Expo SDK 58, TypeScript) prototype for the S7 B.Tech CSE Project Phase I at Toc H Institute of Science & Technology, Arakkunnam. All families in the app are invented.

## Run it

Needs Node.js 22.13 or newer.

```bash
npm install
npm run web        # in a browser
npm start          # on a phone with Expo Go, same Wi-Fi
npm run tunnel     # on a phone, any network
```

The first run asks you to create the panchayat admin account. Tick **Also add three demo accounts** to get a field officer, a Health Inspector and a citizen as well. [MANUAL.md](MANUAL.md) has a walkthrough for presenting.

## Check it

```bash
npm run typecheck
npm test
npm run train-ml       # retrains the ranking model, about 10 seconds
npm run review-sheets  # rebuilds the sheets in docs/review
```

## What it does

| Role | Sees | Can do |
| :--- | :--- | :--- |
| Field officer | Households in their ward | Register families, record care, move applications on |
| Citizen | Their own household | Read schemes and dates, ask the assistant, raise a grievance |
| Health Inspector | Late care across wards | Record care |
| Panchayat admin | Ward totals, no names | Edit scheme rules, assign and close grievances |

- **Rules decide eligibility.** 29 Kerala and central schemes, each with a versioned rule. Every result is eligible, not eligible, or needs more information, with the reason for each condition.
- **One visit plan.** Late care, missing documents, stuck applications and unanswered questions are grouped by household, most urgent first.
- **Care schedule.** Vaccines from the national schedule, antenatal visits, chronic-care visits and refills. Family a week before, field officer after 3 days, Health Inspector after 7.
- **Assistant.** Answers from one household's records in English or Malayalam. A small classifier learns from example questions in `src/data/chatExamples.ts`; it runs on the phone and is not a large language model. Scheme explanations and answers to common doubts are in `src/data/chatAnswers.ts`. Under scheme answers it quotes official pages, with a link (`src/data/officialSources.ts`). It does not decide eligibility or give medical advice, and sends emergencies to 108.

## Accounts and passwords

What you see after signing in depends on your account type. Nobody chooses their own type:

- The first account on a device is the panchayat admin.
- The admin adds field officers (with a ward) and Health Inspectors.
- A field officer adds sign-ins for families in their ward. A citizen can also sign up with the code on their family card and the family's mobile number.
- New accounts get a temporary password, shown once, that must be changed at first sign-in.

**Demo accounts.** In a development run, an empty device offers **Use demo accounts**: `admin`, `sunitha`, `biju` and `rajan`, password `demo1234`. The password is public, so this is for invented data only. It is never offered in a released app or on a device that already has accounts.

**How passwords are kept.** The app stores a random salt and a PBKDF2-HMAC-SHA256 hash, never the password. Browsers use 600,000 rounds. Phones use 30,000, because they have no fast built-in version, and keep the hashes in the phone's encrypted keystore instead of ordinary storage.

**Other protection.** Five wrong tries lock the name for 30 seconds, doubling up to 15 minutes. The app signs out after 15 minutes without use, and whenever it is closed or reloaded.

**What this does not do.** Without a server, accounts live on one device. Household records are not encrypted in a browser, so someone with developer tools on an unlocked computer could read them. Use invented families only, for now.

## Where records are kept

- **Phones:** an SQLite database, `sahaaya.db`, with one table per kind of record (`households`, `members`, `applications`, `reminders` and so on). Only changed rows are written, and a save that fails halfway is undone. Records from before SQLite are moved across the first time the app opens.
- **Browsers:** the browser's own storage. SQLite there needs extra server settings.
- **Passwords:** never in that database. See above.

A new device has the scheme list and no families. The 8 sample families are optional: `src/data/seedData.ts` writes them once, and from then on they are ordinary records. The admin can load or remove them in **Settings**. The database itself is not encrypted.

## Using the server

Set `EXPO_PUBLIC_SERVER_URL` to connect the app to the server in `server/`. Without it, everything stays on the device as described above. Steps are in [server/README.md](server/README.md).

With a server:

- Every change is saved on the phone first, then sent. Without internet it waits, and **Settings** shows how many changes are waiting.
- If two people change different facts about a family, both are kept. If they change the same fact, the app asks which is right.
- A change the server refuses stays on the phone and is listed with the reason.
- The last person to sign in can open the app again without internet. Nobody else can sign in on that phone while their changes are unsent.
- Signing out with everything sent removes the records from the phone.
- The panchayat admin gets ward totals only, so the app cannot show how many people a rule change affects or who is still to be reached.
- Aadhaar digits are not asked for or sent.

Its records are kept apart from the ones on a device without a server, in `sahaaya-server.db`. They are not encrypted yet either.

## What is simulated



| Part | Now |
| :--- | :--- |
| SMS reminders | Written to a log, never sent. "Open in SMS" uses the phone's own app |
| Certificate reading | Photos can be taken or chosen. Automatic reading needs an Android development build with ML Kit; otherwise the text is typed |
| Sync | Without a server, changes queue while offline but nothing leaves the device |
| Role limits | Without a server, enforced in the app only. The server enforces them too |

## Ranking model

The rules decide who is eligible. The model only orders the schemes that pass, and cannot move a scheme between groups.

It combines gradient boosting and a neural network. A random forest is trained too, but the tuning data gave it a weight of zero. Tested on 5,000 invented people it had not seen:

| Order by | First suggestion right | Top 3 quality (NDCG@3) |
| :--- | :--- | :--- |
| Rules only | 75.7% | 0.922 |
| Ensemble | 81.1% | 0.946 |
| Best possible on this data | 81.1% | 0.946 |

The top 3 gain is 0.024 (95% interval 0.020 to 0.028). The data is synthetic: people are invented, matched by the real rules engine, and given simulated follow-up choices. **These figures show that the method works. They do not predict results with real families.**

Version 1 reported 92% accuracy against 68% for rules. Its labels came from a fixed formula over its own inputs, so it was scored on re-learning that formula. Do not quote it.

Caste is not an input. Where a scheme gives priority by caste, its rule says so openly.

## Scheme facts

The first 19 schemes were compared with public web sources on 29 December 2026. Some of those are news or finance sites rather than government orders, so the panchayat still has to confirm them. `docs/review/schemes.html` is the sheet for that.

The other 10 (seven for SC families, PMSBY, PMJJBY and Atal Pension) were added from official pages read on 30 December 2026. Limits the app cannot check, such as an exact income or earlier help, are written in each scheme's status note. A device with saved records gets new schemes the next time it opens; rules an admin has edited stay as they are.

## Where things are

```text
App.tsx                      Shell and navigation for each role
src/engine/                  Rules, schedules, ranking, assistant, access. No screens
  eligibilityEngine.ts       Checks a person against a rule
  fields.ts                  Every fact the rules can use, in both languages
  careSchedule.ts            Vaccine, antenatal and follow-up dates, reminders
  worklist.ts, analytics.ts  Visit plan and ward totals
  permissions.ts             What each role sees and does
src/data/                    Starting schemes and rules, and the optional sample families
src/storage/                 SQLite on phones, browser storage on the web
src/auth/                    Accounts and password checks
src/platform/                Camera, printing and other phone features
src/store/                   Saved data and every action that changes it
src/screens/, src/components/  Interface
ml/trainHybridRanker.cjs     Model training
tests/                       Automated tests
```

The [action plan](ACTION_PLAN.txt) lists what is done and what comes next.

## Project Team & Guidance

**Department of Computer Science and Engineering — Toc H Institute of Science & Technology (TIST)**
- **Abel Kurian** (`TOC23CS002`)
- **Abhishek Sivadasan** (`TOC23CS007`)
- **Alvin Paul Mathew** (`TOC23CS020`)
- **Anugraha Prashanth** (`TOC23CS030`)
- **Project Guide**: Assoc. Prof. Elsaba Jacob

---

## License

This project is licensed under the terms in [`LICENSE`](LICENSE).
