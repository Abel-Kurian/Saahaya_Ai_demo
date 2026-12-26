# Sahaaya AI — Quick Demo Manual

A brief guide for launching and demonstrating the **Sahaaya AI** React Native (Expo) prototype on mobile (Expo Go SDK 58) or web.

---

## 1. Starting the App

Open PowerShell in the project folder:

```powershell
cd C:\Users\PRO\.gemini\antigravity\scratch\sahaaya-ai-demo
```

- **Mobile (Recommended over any network / firewall):**
  ```powershell
  npm run tunnel
  ```
  Wait for `Tunnel ready`, then in **Expo Go** on your phone tap **Enter URL manually** (or scan the QR code) using the `exps://...exp.direct` tunnel URL (or `exp://<your-PC-IP>:8081` if on the same Wi-Fi).
- **Web Browser:**
  ```powershell
  npm run web
  ```

---

## 2. Top Control Bar (Always Visible)

- **Role Switcher (`Role: ASHA | HI | ADMIN | CITIZEN`)**: Tap to switch between ASHA Worker, Health Inspector, Panchayat Admin, and Citizen views.
- **Language Toggle (`EN | മല`)**: Switch the interface, scheme names, and chatbot replies between **English** and **Malayalam (മലയാളം)**.
- **Offline / Online Toggle (`ONLINE` / `OFFLINE (SQLite+Outbox)`)**: Tap to simulate working without mobile signal; offline changes increment `Pending`, and tapping **Sync Now** when back online runs batch sync and records an audit entry.

---

## 3. 6-Step Live Demo Walkthrough

### Step 1 — Offline Household Registration & Sync (`Households` tab)
1. Tap the green **ONLINE** pill in the header to switch to **OFFLINE (SQLite+Outbox)**.
2. Tap **+ Register Household**, enter household/member details (Aadhaar last 4 digits only, with consent toggles), and tap **Save Offline (Outbox)**.
3. Notice `Pending: 1` and the `OUTBOX PENDING` badge on the household card.
4. Switch back to **ONLINE** and tap **Sync Now** to flush the outbox.

### Step 2 — Deterministic Scheme Eligibility, Hybrid ML Ranking & Printed Card (`Households` tab)
1. Tap any member chip (e.g., **Lakshmi Amma** or **Fathima Beevi**) to evaluate all **19 Kerala & Central schemes**.
2. Inspect **ELIGIBLE**, **MISSING INFO**, or **NOT ELIGIBLE** badges along with matched/excluded rule reasons, rule version, and held vs. required documents.
3. Toggle between **Hybrid ML Rank (RF+GB+NN)** and **Rules Value** to see the Stage-2 trained ensemble priority %, `RF / GB / NN` sub-scores, and explainable feature drivers (`income × region × caste`, benefit value, document readiness).
4. Tap **SMS / Printed Card** to preview the paper/SMS summary for citizens without smartphones.
5. Tap **Start Application →** on any eligible scheme to move it to the tracker.

### Step 3 — Application Lifecycle & Document OCR (`Track & OCR` tab)
1. Tap **Advance Status** on an application to step it through `recommended → applied → verified → sanctioned → paid`.
2. Tap **Scan / OCR Document** to test on-device certificate extraction (Kerala Ration Card, Income Certificate, or UDID Disability Certificate) and tap **Confirm & Auto-Fill** to update the member's verified documents and facts.

### Step 4 — Vaccination Escalation & Chronic Care (`Care & Alerts` tab)
1. In **Vaccines**, inspect `Scheduled / Due / Overdue / Escalated` doses (`L1 Parent SMS → L2 ASHA +3d → L3 Health Inspector +7d`).
2. Tap **Run Daily Scheduler (+1 Day)** to simulate overdue escalation, or **✓ Mark Dose Given** to close the reminder chain.
3. Switch to **Maternal & Elderly** to log ANC visits and BP/Diabetes readings, or **SMS & Alerts** to inspect the alert log.

### Step 5 — Constrained Malayalam / English Chatbot (`Sahaaya Chat` tab)
Tap any quick-prompt chip or type in English/Malayalam:
- **DB-Grounded**: `"Explain Widow Pension"`, `"Why is member eligible?"`, `"Next vaccine due"`, or `"SMS: VACCINE"`.
- **Policy Refusal (`REFUSED-POLICY`)**: `"Am I eligible for pension?"` or `"Suggest medicine for fever"`.
- **Emergency Guardrail (`EMERGENCY-108`)**: `"Chest pain emergency"` → immediately instructs calling **108**.
- **Grievance Logging (`GRIEVANCE-LOGGED`)**: `"Complaint: Pension delayed"` → logs directly into the grievance tracker.

### Step 6 — Ward Analytics, ML Model Card, Rule Editor & Scheme Alerts (`Ward & Rules` tab)
1. In **Ward Analytics**, review household totals, eligible-vs-applied-vs-paid uptake bars, ward workload, and the **Sahaaya-Hybrid-Ranker-v1** evaluation card (`Rules Baseline` vs `RF`, `GB`, `MLP-16`, and `Hybrid Ensemble`).
2. In **No-Code Rule Editor**, pick a scheme (e.g., IGNOAPS), lower the age threshold (e.g., `50`), tap **Test Rule on Households**, and then **Publish & Re-check Households** to generate a **Scheme-Change Alert** for newly eligible members.
3. In **Grievances**, submit or advance complaints (`Open → Assigned → Resolved`) and inspect the **Security Audit Log**.
4. Tap **↺ Reset Demo Data to Initial Seed** in **Ward Analytics** anytime before presenting to restore the clean initial dataset.
