# Sahaaya AI

Welfare scheme matching and health reminders for households in Kerala, through the ASHA worker.

React Native (Expo SDK 58, TypeScript) prototype for the S7 B.Tech CSE Project Phase I at Toc H Institute of Science & Technology, Arakkunnam. All families in the app are invented.

## Run it

Needs Node.js 22.13 or newer.

```bash
npm install
npm run web        # in a browser
npm start          # on a phone with Expo Go, same Wi-Fi
npm run tunnel     # on a phone, any network
```

The first run asks you to create the panchayat admin account. Tick **Also add three demo accounts** to get an ASHA worker, a Health Inspector and a citizen as well. [MANUAL.md](MANUAL.md) has a walkthrough for presenting.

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
| ASHA worker | Households in her ward | Register families, record care, move applications on |
| Citizen | Their own household | Read schemes and dates, ask the assistant, raise a grievance |
| Health Inspector | Late care across wards | Record care |
| Panchayat admin | Ward totals, no names | Edit scheme rules, assign and close grievances |

- **Rules decide eligibility.** 19 Kerala and central schemes, each with a versioned rule. Every result is eligible, not eligible, or needs more information, with the reason for each condition.
- **One visit plan.** Late care, missing documents, stuck applications and unanswered questions are grouped by household, most urgent first.
- **Care schedule.** Vaccines from the national schedule, antenatal visits, chronic-care visits and refills. Family a week before, ASHA worker after 3 days, Health Inspector after 7.
- **Assistant.** Understands questions typed in English, Malayalam or Malayalam in English letters, and answers from one household's records. It explains schemes, follows the conversation, and offers call buttons for help. It does not decide eligibility or give medical advice.

## Accounts and passwords

What you see after signing in depends on your account type. Nobody chooses their own type:

- The first account on a device is the panchayat admin.
- The admin adds ASHA workers (with a ward) and Health Inspectors.
- An ASHA worker adds sign-ins for families in her ward.
- New accounts get a temporary password, shown once, that must be changed at first sign-in.

**Demo accounts.** In a development run, an empty device offers **Use demo accounts**: `admin`, `sunitha`, `biju` and `rajan`, password `demo1234`. The password is public, so this is for invented data only. It is never offered in a released app or on a device that already has accounts.

**How passwords are kept.** The app stores a random salt and a PBKDF2-HMAC-SHA256 hash, never the password. Browsers use 600,000 rounds. Phones use 30,000, because they have no fast built-in version, and keep the hashes in the phone's encrypted keystore instead of ordinary storage.

**Other protection.** Five wrong tries lock the name for 30 seconds, doubling up to 15 minutes. The app signs out after 15 minutes without use, and whenever it is closed or reloaded.

**What this does not do.** Accounts live on one device until there is a server. Household records are not encrypted in a browser, so someone with developer tools on an unlocked computer could read them. Use invented families only, for now.

## Where records are kept

- **Phones:** an SQLite database, `sahaaya.db`, with one table per kind of record (`households`, `members`, `applications`, `reminders` and so on). Only changed rows are written, and a save that fails halfway is undone. Records from before SQLite are moved across the first time the app opens.
- **Browsers:** the browser's own storage. SQLite there needs extra server settings.
- **Passwords:** never in that database. See above.

A new device has the scheme list and no families. The 8 sample families are optional: `src/data/seedData.ts` writes them once, and from then on they are ordinary records. The admin can load or remove them in **Settings**. The database itself is not encrypted.

## What is simulated



| Part | Now |
| :--- | :--- |
| SMS reminders | Written to a log, never sent. "Open in SMS" uses the phone's own app |
| Certificate reading | Photos can be taken or chosen. Automatic reading needs an Android development build with ML Kit; otherwise the text is typed |
| Sync | Changes queue while offline, but nothing leaves the device |
| Role limits | Enforced in the app only. A server must enforce them too |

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

## The assistant's language model

A small model on the phone works out two things: what a message is for (25 kinds, such as "documents", "complaint" or "emergency") and which scheme it is about. **It picks the question, never the answer.** Every fact in a reply comes from the scheme list or the family's records, so it cannot make up an amount or a rule. It needs no internet and is not a generative AI.

It is trained on 1,750 example phrases, filled in with the scheme catalogue to make about 15,700 messages. Two softmax classifiers read whole words, word pairs, pieces of words (for spelling mistakes) and word groups (so "cobra" counts as "snake").

Scored once on 76 questions written before the last changes and never trained on:

| | Keyword version before | Now |
| :--- | :--- | :--- |
| Answers about the right scheme | 9 of 24 | 21 of 24 |
| Danger messages caught | 0 of 20 | 19 of 20 |
| False alarms | 0 of 56 | 2 of 56 |
| Purpose understood | not measured | 82% |

The questions were made up by the same author as the training phrases, so real people will be harder. Collect real questions from ASHA workers and families, with consent, before relying on it. The missed message and one false alarm were fixed afterwards.

**Danger words are also checked by fixed lists**, so the model can add an emergency but never remove one. No system like this catches everything.

To teach it something, add phrases to `ml/chat/trainingPhrases.cjs` or `morePhrases.cjs` and run `npm run train-chatbot`. A scheme the admin adds in the app is matched by its name, without retraining. Helpline numbers are in `src/engine/helplines.ts`.

## Scheme facts

All 19 schemes were compared with public web sources on 29 December 2026. Some of those are news or finance sites rather than government orders, so the panchayat still has to confirm them. `docs/review/schemes.html` is the sheet for that.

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
src/engine/nlu/              The assistant's language model
ml/trainHybridRanker.cjs     Scheme ranking model training
ml/trainChatbot.cjs, ml/chat/  Assistant training, phrases and held-out questions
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
