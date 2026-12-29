# Demo manual

About 10 minutes. Follow the order of slide 52.

## Before you present

```powershell
cd C:\Users\PRO\.gemini\antigravity\scratch\sahaaya-ai-demo
npm run web
```

For a phone, use `npm run tunnel` and scan the code in Expo Go. Run `npm install` first if you have not since the last update.

**Quickest way in:** on a device with no accounts, press **Use demo accounts**. That adds `admin`, `sunitha`, `biju` and `rajan`, all with the password `demo1234`, and the sign-in screen then lets you tap one to go in. The button appears only while developing (`npm run web`, `npm run tunnel`), not in an exported or released app.

**Or choose your own password:** create the admin account with a name, username and password you will remember. Tick **Also add three demo accounts and 8 sample families**, or leave it unticked to start with no families. The demo accounts share the password you choose:

| Username | Account |
| :--- | :--- |
| the one you typed | Panchayat admin |
| `sunitha` | Field officer, Ward 4 |
| `biju` | Health Inspector |
| `rajan` | Citizen |

Before presenting, sign in as the admin, open **Settings**, tap **Records on this device** and choose **Load sample families**. This replaces the families on the device. Accounts stay. Demo dates are set from today, so something is always due. The app signs out after 15 minutes without use, or if the page is reloaded.

**Opening:** on the sign-in page, **See how it works** plays three slides that explain the app. They also open by themselves on a new device.

## 1. The field officer's day

Sign in as `sunitha`. **Today** opens with the family to visit first. Point out Omana Kuttan: a late visit, a refill, schemes and an open question, all in one visit. The other families are below; tap one to see its tasks.

## 2. Register a household offline

1. **Settings**, open **Working offline**, then **Go offline**.
2. **Households**, then **Register**. Press Continue on the empty form to show the checks.
3. Fill the three steps. Leave some answers as **Not asked**.
4. The new household opens with the questions still to ask. Answer them and watch schemes appear.
5. Back in **Settings**, go online and choose **Simulate sync**. Say that this part is simulated.

## 3. Schemes, with reasons

1. Open **Lakshmi Amma**. Open the old age pension to show the rules checked, the documents and why it is placed first. Her income certificate has expired.
2. Choose **See schemes that don't match, and why**.
3. Open **Rajan K.**, then **Sindhu Rajan**. She meets the rules for Sthree Suraksha, but it is on hold, so she cannot apply.
4. **Card or SMS** shows the card for families without a smartphone.

## 4. Applications and certificates

1. **Applications**: tap LIFE Mission. It has been stuck for 75 days and needs documents.
2. **Read a certificate**, choose Rajan K. and the income certificate sample. The app warns that the name does not match.
3. Change to Lakshmi Amma, tick the confirmation and save. The expired income certificate clears.

## 5. Reminders and escalation

1. **Care** shows Meera's nine-month vaccines, five days late.
2. In **Settings**, open **Demonstration** and press **Next day** twice, then go back to **Care**. At seven days they turn red and reach the Health Inspector.
3. Tap one, choose **Mark as given**, check the date and save, then open **Reminders** to show its chain closed.
4. Sign out, then sign in as `biju` to show the late ones, counted by ward, as the Health Inspector sees them.

## 6. The family's own view

Sign in as `rajan`. **Home** shows what to do next, schemes by group and where to get help. Tap **Health** to see who in the family meets the rules.

Then open **Assistant**:

| Type | Expect |
| :--- | :--- |
| Explain Widow Pension | Amount, documents, where to apply |
| What documents? | Stays on widow pension and lists them |
| Income limit for old age pension | Shows the official line, with a button to the government page. Then ask “what about owning a car” |
| my grandfather is 72 and has no income | Finds the old age pension without its name |
| Can I get two pensions? | Answers the doubt |
| vidhava pension ethra kittum | Understands Malayalam in English letters. Malayalam script works too |
| Am I eligible for widow pension? | Won't promise, but shows the result on record and why |
| Suggest medicine for fever | Declines, points to the health centre |
| My father has chest pain | Call 108, with a button |
| Complaint: scholarship is late | Files a grievance |

## 7. Panchayat: change a rule

1. Sign in as the admin. **Overview** shows what needs attention and scheme gaps, with no names.
2. **Schemes & rules**, open **Elderly**, then the old age pension. Change age 60 to 50. The panel shows who gains and who loses before anything is saved.
3. **Publish**. Every household is re-checked.
4. Sign in as `sunitha`. If someone in Ward 4 became eligible, **Today** shows their name.
5. **Settings** as admin shows the audit log and the ranking model's figures. Tap each to open it. Afterwards press **Back to today** if you moved the date.

## 8. Accounts

1. As admin, **Settings**, **Add account**: create a field officer for ward number 5. A job title, such as Anganwadi worker, is optional. The temporary password appears once.
2. Sign out and sign in with it. The app asks for a new password, then shows Ward 5 only.
3. Type a wrong password five times to show the lock.
4. On the sign-in page, choose **New here? Sign up**. With the sample families, use family code `hh_004` and mobile number `9000000004`. The new account sees only that family.

## Questions to expect

- **How are passwords stored?** Only as salted hashes. Nobody can read them back, including the admin. See the README for details.
- **Can someone make themselves an admin?** No. Only an admin can create staff accounts, and only a field officer can create one for a family.

- **Is the AI deciding who gets benefits?** No. Written rules decide. The model only orders schemes that already passed.
- **How accurate is the model?** On invented families, its first suggestion is right 81% of the time against 76% for rules alone. It has not been tested on real families.
- **Does it send SMS?** Not yet. That needs a registered gateway.
