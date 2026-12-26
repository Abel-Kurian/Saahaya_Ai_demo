# Sahaaya AI — Citizen Welfare & Public Health Recommendation Platform

> **Proactive, offline-first, ASHA-mediated welfare scheme matching and maternal/child/elderly health tracking for rural and semi-urban households in Kerala.**

Working **React Native (Expo + TypeScript)** prototype built for the **S7 B.Tech CSE Project Phase I** at **Toc H Institute of Science & Technology (TIST), Arakkunnam, Kerala**.

---

## Problem Statement

Most government welfare portals are pull-based: citizens must know a scheme exists, check eligibility, gather documents, and apply on their own. Vulnerable households—elderly citizens, widows, persons with disabilities, low-income families, and digitally underserved households—often miss benefits they are entitled to.

**Sahaaya AI** flips this to a **proactive, household-first model**:
- Profiles a household once (online or offline via an ASHA / Anganwadi worker) with explicit consent.
- Matches every family member against **19 Kerala and Central welfare schemes** using a **transparent, versioned deterministic rules engine** with human-readable reasons and document checklists.
- Tracks applications end-to-end (`recommended → applied → verified → sanctioned → paid`) with simulated on-device certificate OCR.
- Tracks childhood vaccinations, maternal antenatal care (ANC), and elderly chronic-care (BP/diabetes) follow-ups with tiered escalation (**Parent SMS → ASHA → Health Inspector**).
- Provides a **constrained Malayalam / English chatbot** that explains schemes and logs grievances from the database, **never decides eligibility or gives medical advice**, and directs emergencies to **108**.

---

## Key Capabilities Implemented in This Demo

| Area | Implemented Behavior | Source File |
| :--- | :--- | :--- |
| **Offline-First & Outbox Sync** | Toggle `ONLINE` / `OFFLINE (SQLite+Outbox)`, queue offline registrations & updates, flush via batch sync with audit logging | [`App.tsx`](App.tsx), [`src/storage/offlineStore.ts`](src/storage/offlineStore.ts) |
| **19+ Welfare Schemes Catalogue** | English + Malayalam names, benefits, required documents, application portals, and versioned JSON eligibility rules | [`src/data/schemesCatalog.ts`](src/data/schemesCatalog.ts) |
| **Deterministic Eligibility Engine** | Evaluates `all` / `any` / `none` rules, returns `eligible` / `missing_info` / `not_eligible` with exact reasons and ranking score | [`src/engine/eligibilityEngine.ts`](src/engine/eligibilityEngine.ts) |
| **Hybrid ML Ranking Ensemble (RF+GB+NN)** | Stage-2 trained Random Forest + Gradient Boosting + Neural Network ranker with explainable drivers (`income × region × caste`, benefit, readiness) | [`ml/trainHybridRanker.cjs`](ml/trainHybridRanker.cjs), [`src/engine/mlRanker.ts`](src/engine/mlRanker.ts), [`src/engine/hybridRankerModel.json`](src/engine/hybridRankerModel.json) |
| **Household Profiling & Printed Card** | Register households/members with consent, Aadhaar last-4-digit privacy limit, and SMS/printable benefit card preview | [`src/screens/HouseholdsScreen.tsx`](src/screens/HouseholdsScreen.tsx) |
| **Application Tracker & OCR** | 5-stage application stepper, stuck-application flags, and simulated certificate OCR auto-fill with ASHA confirmation | [`src/screens/ApplicationsScreen.tsx`](src/screens/ApplicationsScreen.tsx) |
| **Vaccination, ANC & Elderly Care** | Tiered escalation (`L1 → L2 +3d → L3 +7d`), daily scheduler simulation, dose completion, ANC & BP/DM/bedridden logs | [`src/screens/CareScreen.tsx`](src/screens/CareScreen.tsx) |
| **Constrained EN/ML Chatbot** | Grounded scheme/vaccine/application Q&A, `SMS: VACCINE`/`SCHEMES` keywords, policy refusals, `108` guardrail, grievance logging | [`src/engine/chatbotEngine.ts`](src/engine/chatbotEngine.ts), [`src/screens/ChatbotScreen.tsx`](src/screens/ChatbotScreen.tsx) |
| **Ward Dashboard & No-Code Rule Editor** | Role switcher (`ASHA`, `HI`, `ADMIN`, `CITIZEN`), uptake gap metrics, grievance ticketing, rule testing & household re-check alerts | [`src/screens/DashboardScreen.tsx`](src/screens/DashboardScreen.tsx) |

---

## Schemes Covered (19 Kerala & Central Schemes)

- **Elderly**: Indira Gandhi National Old Age Pension (IGNOAPS), Agricultural Workers Pension, Vayomithram
- **Women**: Widow Pension, Pension for Unmarried Women (50+), Sthree Suraksha
- **Disability & Care**: Disability Pension, Aswasakiranam
- **Health**: KASP / PM-JAY Health Insurance, Ayushman Vay Vandana (70+)
- **Mother & Child**: PM Matru Vandana Yojana (PMMVY), Janani Suraksha Yojana (JSY), Universal Immunization Programme (UIP)
- **Housing & Fuel**: LIFE Mission Housing, PM Ujjwala Yojana
- **Livelihood**: PM-KISAN, PM Shram Yogi Maandhan (PM-SYM)
- **Education & Girl Child**: Post-Matric Scholarships (e-Grantz), Sukanya Samriddhi Yojana

---

## Tech Stack

- **Mobile / Web Base**: React Native (`0.88.2`) + Expo (`~58.1.3`) + TypeScript
- **Offline Storage**: `@react-native-async-storage/async-storage` with in-memory fallback adapter
- **Icons & Web Support**: `@expo/vector-icons`, `react-native-web`, `react-dom`
- **Testing**: Node built-in test runner (`node --test`) + `tsc --noEmit`

---

## Project Structure

```text
sahaaya-ai-demo/
├── App.tsx                             # Main shell, RBAC role & EN/ML toggles, offline/outbox sync
├── app.json                            # Expo configuration
├── package.json                        # Dependencies & scripts (start, tunnel, web, android, ios)
├── MANUAL.md                           # Step-by-step live demo walkthrough guide
├── assets/                             # App icons and splash assets
├── src/
│   ├── data/
│   │   ├── schemesCatalog.ts           # 19 Kerala & Central schemes + versioned JSON rules
│   │   └── seedData.ts                 # Mulanthuruthy Ward 4 & 5 synthetic demo data + OCR samples
│   ├── engine/
│   │   ├── eligibilityEngine.ts        # Fact normalizer, deterministic rule evaluator & rule re-check
│   │   ├── mlRanker.ts                 # On-device RF + GB + MLP hybrid ML ranker & drivers
│   │   ├── hybridRankerModel.json      # Trained ensemble weights, trees & scaler parameters
│   │   └── chatbotEngine.ts            # Grounded EN/ML chatbot with 108 & refusal guardrails
│   └── ...
├── ml/
│   └── trainHybridRanker.cjs           # Training & evaluation pipeline (2,880 train / 720 test)
│   ├── screens/
│   │   ├── HouseholdsScreen.tsx        # Household registration, eligibility view & printed card
│   │   ├── ApplicationsScreen.tsx      # Application lifecycle tracker & simulated certificate OCR
│   │   ├── CareScreen.tsx              # Vaccine escalation, ANC visits, chronic care & SMS log
│   │   ├── ChatbotScreen.tsx           # Constrained bilingual chatbot UI
│   │   └── DashboardScreen.tsx         # Ward analytics, no-code rule editor, grievances & audit log
│   ├── storage/
│   │   └── offlineStore.ts             # AsyncStorage persistence + fallback layer
│   ├── types/
│   │   └── models.ts                   # Domain TypeScript interfaces
│   ├── utils/
│   │   └── i18n.ts                     # English / Malayalam UI strings
│   └── theme.ts                        # Shared colors and styles
└── tests/
    └── engine.test.cjs                 # Automated unit tests for rules engine & chatbot guardrails
```

---

## Getting Started

### Prerequisites
- **Node.js** (v20+ recommended) & **npm**
- **Expo Go** (SDK 58) on Android or iOS for mobile testing

### Installation

```bash
npm install
```

### Run on Mobile (Expo Go)

- **Via ngrok tunnel (works across different Wi-Fi networks / firewalls):**
  ```bash
  npm run tunnel
  ```
  Wait for `Tunnel ready`, then scan the QR code or enter the `exps://...exp.direct` URL manually in **Expo Go**.

- **Via local Wi-Fi (LAN):**
  ```bash
  npm start
  ```

### Run in Browser

```bash
npm run web
```

For a 6-step presenter script covering every module, see [`MANUAL.md`](MANUAL.md).

---

## Verification & Testing

Run TypeScript type-checking and the engine/guardrail unit test suite:

```powershell
npx tsc --noEmit
npx tsc --ignoreConfig --outDir .tmp-test --module commonjs --target es2022 --esModuleInterop --skipLibCheck src/engine/eligibilityEngine.ts src/engine/chatbotEngine.ts src/data/schemesCatalog.ts src/data/seedData.ts
node --test tests/engine.test.cjs
Remove-Item -Recurse -Force .tmp-test
```

---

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
"# Saahaya_Ai_demo" 
