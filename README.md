# TRUEHOCH Leave Tracker

A Keka-style HR portal for TRUEHOCH Technologies: leave management with Manager → HR approval, comp-off, attendance, employee directory, reports and Excel export.

**Stack:** React (Vite) · Supabase (Postgres, Auth, Storage) · Vercel (hosting + serverless API) · Resend (email, optional)

---

## Features

| Who | What they can do |
|---|---|
| **Employee** | Dashboard with leave balances, apply for leave on a calendar (full or half day; weekends and holidays are skipped automatically), cancel requests, request comp-off, check in and out, leave calendar, directory, profile and photo, change password |
| **Manager** (anyone with direct reports) | Everything above, plus first-level approval of the team's leave and comp-off, team balances and reports |
| **HR Admin** | Everything above, plus final approval (or a direct decision at any stage), add/import employees, reset passwords, deactivate accounts, configure leave types and holidays, adjust balances, year-end carry forward, attendance register with corrections, reports for the whole company |

**Leave rules**
- Financial year: 1 April – 31 March.
- Weekly off: Saturday and Sunday (changeable in Settings). Holidays and weekly offs are never counted as leave.
- Each leave type has its own yearly quota. Credit is either **all on 1 April** (pro-rated by joining month) or by **monthly accrual** (quota ÷ 12 per month).
- Optional per type: **half day**, **carry forward at year-end** (with a maximum), **paid/unpaid**.
- **Comp-Off** type: the balance comes from approved comp-off requests (for work on a weekly off or holiday).
- **No-limit** type (e.g. Loss of Pay): no balance check.
- A request can't exceed the available balance (balance minus pending), overlap another request, or cross 31 March.

**Approval flow:** Employee applies → reporting manager approves → HR approves → balance is deducted. With no manager set, the request goes straight to HR. HR can approve or reject at any stage.

---

## Setup (about 30 minutes, all on free plans)

### 1. Create the Supabase project
1. Go to <https://supabase.com>, sign up, and click **New project**. Pick the region **Mumbai (ap-south-1)** and save the database password somewhere safe.
2. When the project is ready, open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. You should see "Success. No rows returned".
3. Open **Authentication → Sign In / Providers → Email**:
   - Turn **OFF** "Allow new users to sign up". *(Important: employees are created only by HR. Any account created another way stays locked anyway.)*
   - Keep the Email provider enabled.
4. Open **Authentication → URL Configuration**:
   - **Site URL:** your Vercel URL (set it after step 3, e.g. `https://truehoch-leave.vercel.app`).
   - **Redirect URLs:** add `https://truehoch-leave.vercel.app/**` and `http://localhost:3000/**`.
5. Create the **first HR Admin** account: **Authentication → Users → Add user → Create new user**. Enter your email and a password and tick **Auto Confirm User**.
   The first user ever created automatically becomes an active **HR Admin**. HR creates everyone else inside the app.
6. Copy your keys from **Project Settings → API**: the **Project URL**, the **anon public** key and the **service_role** key (keep the service_role key secret).

### 2. Put the code on GitHub
```bash
cd d:\TRUEHOCH_LeaveTracker
git init
git add .
git commit -m "TRUEHOCH Leave Tracker"
```
Create an empty **private** repository on <https://github.com/new>, then:
```bash
git remote add origin https://github.com/<you>/truehoch-leave-tracker.git
git branch -M main
git push -u origin main
```

### 3. Deploy on Vercel
1. Go to <https://vercel.com>, sign in with GitHub, click **Add New → Project** and import the repository.
2. The framework preset is **Vite** (auto-detected). Leave the build settings at their defaults.
3. Add these **Environment Variables** before you click Deploy:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_URL` | Supabase Project URL (same as above) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (**secret**) |
| `APP_URL` | Your Vercel URL, e.g. `https://truehoch-leave.vercel.app` |
| `RESEND_API_KEY` | *(optional, step 4)* |
| `MAIL_FROM` | *(optional, step 4)* e.g. `TRUEHOCH HR <hr@truehoch.com>` |

4. Click **Deploy**. Then go back to Supabase step 1.4 and set the Site URL and Redirect URLs to your real Vercel URL.

After any change to environment variables, redeploy (**Deployments → ⋯ → Redeploy**).

### 4. Email notifications with Resend (optional, recommended)
1. Sign up at <https://resend.com> (free: 3,000 emails/month, 100/day).
2. **Domains → Add domain** with your company domain (e.g. `truehoch.com`), then add the DNS records it shows at your domain provider. Until the domain is verified, Resend only delivers to your own email address.
3. **API Keys → Create**. Put the key in Vercel as `RESEND_API_KEY`, set `MAIL_FROM` to an address on that domain, and redeploy.
4. Also send the **"Forgot password"** emails through Resend, because Supabase's built-in mailer is limited to a few emails per hour: in Supabase, open **Authentication → Emails → SMTP Settings → Enable custom SMTP** with
   Host `smtp.resend.com`, Port `465`, Username `resend`, Password = your Resend API key, Sender = the same address as `MAIL_FROM`.

Emails sent: a new request goes to the manager; after manager approval, it goes to HR and the employee is told; on approval or rejection, the employee is told; on cancellation, the manager and HR are told. New accounts and password resets can also email the login details.

### 5. First login as HR: set up the company
1. **Leave Types**: add your types. The quick-add buttons create CL / SL / EL / Comp-Off / LOP, which you can then edit.
2. **Holidays**: add the holiday list, or import an Excel file with `date` and `name` columns.
3. **Employees → Import**: download the template, fill in one row per employee, and upload it (see below). Or use **+ Add employee** one at a time.
4. Share each employee's temporary password (shown after creation, or emailed). Employees must set their own password at first login.

---

## Importing your existing employees and balances

**Employees → ⬆ Import → Download template** gives an Excel file with these columns:

| Column | Notes |
|---|---|
| `emp_code` | e.g. TH001 |
| `full_name` | required |
| `email` | required; this is the login. Existing emails are updated, not duplicated. |
| `role` | `employee` or `hr` |
| `manager_email` | email of the reporting manager (they can be in the same file) |
| `department`, `designation`, `phone` | optional |
| `date_of_joining`, `date_of_birth` | `YYYY-MM-DD` or `DD/MM/YYYY` |
| `opening CL`, `opening EL`, … | one column per leave type code: the balance brought forward from your old sheet into the chosen financial year. It is **added** to that year's quota. Leave blank to skip. |

**From your current sheet** (one pool: *availed, comp-off, LOP, net taken, balance*): the simplest mapping is to put each person's current **Balance** into a single `opening EL` column (or whichever type should hold the old balance) and leave the other opening columns blank. After the import, HR can fine-tune any number in **Balances & Year-End → Adjust**.

After the import, download the results file. It has the temporary passwords. Delete it once you've shared them.

---

## Year-end (every April)
Open **Balances & Year-End**, choose the year that just ended, and click **Run year-end**. Unused balance of carry-forward types moves into the new year, up to each type's maximum, and the rest lapses. You can safely run it again if leave is approved late; it replaces the earlier carry-forward. The new year's quota is credited automatically.

---

## Run locally (for development)
```bash
npm install
copy .env.example .env      # then fill in the values
npx vercel dev              # runs the React app AND the /api functions at http://localhost:3000
```
The first time, `vercel dev` asks you to log in and link the folder to your Vercel project. It reads the same environment variables from `.env`. `npm run dev` runs only the frontend (http://localhost:5173). Adding employees and sending emails need the `/api` functions, so use `npx vercel dev` for those.

Checks:
```bash
npm run lint       # ESLint
npm run test:db    # runs the schema + 50 workflow/security tests in an in-memory Postgres (PGlite)
npm run build      # production build
```

---

## Project structure
```
supabase/schema.sql        Database: tables, business rules (Postgres functions), Row Level Security
supabase/test/             Database tests (PGlite)
api/admin-users.js         HR-only: create employee, reset password, activate/deactivate, bulk import
api/notify.js              Email notifications via Resend
src/AppContext.jsx         Session, current user, reference data (people, leave types, holidays)
src/pages/                 Dashboard, Apply Leave, My Leave, Comp-Off, Attendance, Approvals,
                           Leave Calendar, Directory, Profiles, Reports
src/pages/admin/           Employees, Leave Types, Holidays, Balances & Year-End, Attendance Register, Settings
```

## Security model
- All leave logic (day count, balance check, overlap, approvals, comp-off credit, carry forward) runs **inside Postgres** as functions. The browser can't change a status or balance directly.
- **Row Level Security:** employees see only their own leave, attendance and balances; managers also see their direct reports'; HR sees everything. Colleagues see only *who* is on approved leave (not the reason).
- Account creation uses the `service_role` key, which exists only in the Vercel server functions and never reaches the browser.
- Accounts not created by HR (e.g. through a public sign-up) are locked and can't read any data.
