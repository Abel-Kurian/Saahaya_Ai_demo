# Demo manual

About 10 minutes. Follow the order of slide 52.

## Before you present

```powershell
cd C:\Users\PRO\.gemini\antigravity\scratch\sahaaya-ai-demo
npm run web
```

For a phone, use `npm run tunnel` and scan the code in Expo Go. In **Settings**, choose **Reset demo data** so everything starts clean. Demo dates are set from today, so something is always due.

## 1. The ASHA worker's day

Continue as **ASHA worker**. **Today** lists households by urgency. Point out Omana Kuttan: a late visit, a refill, schemes and an open question, all in one visit.

## 2. Register a household offline

1. **Settings**, then **Go offline**.
2. **Households**, then **Register household**. Press Continue on the empty form to show the checks.
3. Fill the three steps. Leave some answers as **Not asked**.
4. The new household opens with the questions still to ask. Answer them and watch schemes appear.
5. Back in **Settings**, go online and choose **Simulate sync**. Say that this part is simulated.

## 3. Schemes, with reasons

1. Open **Lakshmi Amma**. Open the old age pension to show the rules checked, the documents and why it is placed first. Her income certificate has expired.
2. Choose **See schemes that don't match, and why**.
3. Open **Rajan K.**, then **Sindhu Rajan**. She meets the rules for Sthree Suraksha, but it is on hold, so she cannot apply.
4. **Card or SMS** shows the card for families without a smartphone.

## 4. Applications and certificates

1. **Applications**: LIFE Mission has been stuck for 75 days and needs documents.
2. **Read a certificate**, choose Rajan K. and the income certificate sample. The app warns that the name does not match.
3. Change to Lakshmi Amma, tick the confirmation and save. The expired income certificate clears.

## 5. Reminders and escalation

1. **Care** shows Meera's nine-month vaccines, five days late.
2. Press **Next day** twice. At seven days they turn red and reach the Health Inspector.
3. **Mark as given** on one, then open **Reminders sent** to show its chain closed.
4. Switch role to **Health Inspector** to show the same list from the other side.

## 6. Assistant

Continue as **Citizen**, then **Assistant**:

| Type | Expect |
| :--- | :--- |
| Explain Widow Pension | Amount, documents, where to apply |
| Am I eligible for widow pension? | Declines to decide |
| Suggest medicine for fever | Declines, points to the health centre |
| My father has chest pain | Call 108, with a button |
| Complaint: scholarship is late | Files a grievance |

## 7. Panchayat: change a rule

1. Continue as **Panchayat admin**. **Overview** shows scheme gaps with no names.
2. **Schemes & rules**, old age pension. Change age 60 to 50. The panel shows who gains and who loses before anything is saved.
3. **Publish**. Every household is re-checked.
4. Switch to **ASHA worker**. If someone in Ward 4 became eligible, **Today** shows their name.
5. **Settings** as admin shows the audit log and the ranking model's test results.

## Questions to expect

- **Is the AI deciding who gets benefits?** No. Written rules decide. The model only orders schemes that already passed.
- **How accurate is the model?** On invented families, its first suggestion is right 81% of the time against 75.5% for rules alone. It has not been tested on real families.
- **Does it send SMS?** Not yet. That needs a registered gateway.
