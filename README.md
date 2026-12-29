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

Choose a role on the first screen. No password is needed in the demo. [MANUAL.md](MANUAL.md) has a walkthrough for presenting.

## Check it

```bash
npm run typecheck
npm test
npm run train-ml   # retrains the ranking model, about 10 seconds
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
- **Assistant.** Answers from one household's records in English or Malayalam. It does not decide eligibility or give medical advice, and sends emergencies to 108.

## What is simulated

| Part | Now |
| :--- | :--- |
| Sign-in | Pick a role. No account or password |
| SMS reminders | Written to a log, never sent. "Open in SMS" uses the phone's own app |
| Certificate reading | Works on typed or sample text. No camera yet |
| Sync | Changes queue while offline, but nothing leaves the device |
| Role limits | Enforced in the app only. A server must enforce them too |

## Ranking model

The rules decide who is eligible. The model only orders the schemes that pass, and cannot move a scheme between groups.

It combines gradient boosting and a neural network. A random forest is trained too, but the tuning data gave it a weight of zero. Tested on 5,000 invented people it had not seen:

| Order by | First suggestion right | Top 3 quality (NDCG@3) |
| :--- | :--- | :--- |
| Rules only | 75.5% | 0.921 |
| Ensemble | 81.2% | 0.945 |
| Best possible on this data | 81.1% | 0.945 |

The top 3 gain is 0.024 (95% interval 0.020 to 0.028). The data is synthetic: people are invented, matched by the real rules engine, and given simulated follow-up choices. **These figures show that the method works. They do not predict results with real families.**

Version 1 reported 92% accuracy against 68% for rules. Its labels came from a fixed formula over its own inputs, so it was scored on re-learning that formula. Do not quote it.

Caste is not an input. Where a scheme gives priority by caste, its rule says so openly.

## Scheme facts

Pension amounts (₹2,000 a month since November 2025) and the status of Sthree Suraksha, LIFE Mission and Ayushman Vay Vandana were checked against public sources on 29 December 2026. The other 11 schemes have not been re-checked, and the app says so on each one.

## Where things are

```text
App.tsx                      Shell and navigation for each role
src/engine/                  Rules, schedules, ranking, assistant, access. No screens
  eligibilityEngine.ts       Checks a person against a rule
  fields.ts                  Every fact the rules can use, in both languages
  careSchedule.ts            Vaccine, antenatal and follow-up dates, reminders
  worklist.ts, analytics.ts  Visit plan and ward totals
  permissions.ts             What each role sees and does
src/data/                    Schemes, rules and demo families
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
