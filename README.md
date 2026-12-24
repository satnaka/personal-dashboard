# PERSONAL DASHBOARD

A private calendar-first dashboard for tracking duty shifts, extension hours
(EXT), rest-day overtime (RDOT), qualifying nights, and estimated monthly pay.
The responsive Day, Week, Month and Agenda views share the same duty records,
filters and light/dark theme. Overnight blocks continue on the following day
without creating a second payroll entry. The design draws on the public beUI Pro
[calendar](https://pro.beui.dev/components/calendar) and [mobile passcode](https://pro.beui.dev/components/mobile/password-and-passcode) previews.

## Shift rotation

The calendar is initially populated from August 2 through December 31, 2026
with a repeating 24-day rotation:

```text
6 Early shifts (07:00–15:30)
2 days Off
6 Night shifts (23:00–07:30)
2 days Off
6 Late shifts (15:00–23:30)
2 days Off
```

Use **Shift pattern** below the calendar to copy the rotation and paste it
over any chosen date range. Pasting replaces roster shifts in that range while
preserving EXT, RDOT, TOIL, SL and AL entries. Leave does not count towards pay.

## Overtime calculation

The calculator follows
[`satnaka/overtime-calc`](https://github.com/satnaka/overtime-calc):

```text
OT hourly rate =
  (total monthly salary / 192)
  + ((basic monthly salary / 192) * 0.5)

OT amount = (EXT hours + RDOT hours) * OT hourly rate
Night differential = qualifying nights * SAR 45
Estimated payable = total salary + OT amount + night differential
```

The pay summary is an estimate. Confirm final payroll values with the payroll
team.

## Personal expenses

Open **Expenses** below the calendar. SAR, MYR and PHP are separate logs.
Choose an account to see monthly spending, tap a day in the chart or calendar
to see its transactions, and select a transaction to edit or delete it.
The calendar eye stores a visibility preference per user. Masking amounts
in the Expenses overview is temporary.

**Repeat monthly** creates one bill series, not a payment instruction. Bills
count in each matching month, including future months, and dates like the
31st use the last day of shorter months. Edits and deletion affect the whole
series. Set the last month to stop future entries while retaining the past.

**Record transfer** records SAR sent, an additional SAR fee and the actual
amount received in MYR or PHP. No external transfer or exchange-rate service
is involved. Pay after transfers = estimated payable − SAR sent − fees.
Left after expenses further subtracts only SAR expenses. The other accounts
show receipts minus expenses for that month, not cumulative bank balances.

Apply `migrations/0004_expenses.sql` after 0001–0003, before deploying the
expense-enabled Pages release. The authenticated `/api/expenses` endpoint
keeps transactions separate from dashboard autosaves and checks revisions
to prevent overwriting concurrent edits.

## Local development

Use Node.js 24 and pnpm. The auth tests use Node’s built-in SQLite module.

```bash
pnpm install
pnpm dev
```

Vite alone serves the frontend. Use Pages Functions for the API. To run the
tests, no provider credentials, email delivery or remote database are needed:

```bash
pnpm exec vitest run --pool=threads --maxWorkers=1
pnpm build
```

## Cloud data and access

Duty entries, salary settings, and the selected theme are stored in a dedicated
Cloudflare D1 database. Login is restricted to registered email addresses mapped
to existing usernames. There is no public sign-up, password login or default code.
The existing username, user ID and dashboard records are preserved. Users
must sign in again after the password-to-OTP switch.

## Appwrite email sign-in

The Pages Function calls the [Appwrite Email OTP API](https://appwrite.io/docs/products/auth/email-otp)
using the dedicated Personal Dashboard project. Appwrite handles the message
and verifies the six-digit code. No SMTP domain or Appwrite admin key is used.
Only approved addresses reach Appwrite through this app. Signing in directly
to Appwrite does not grant access to dashboard data.

1. In the dedicated Appwrite project, register the Pages hostname as a Web
   app, enable Email OTP and disable other login methods. The public project
   ID, regional API endpoint and exact production origin are pinned in
   `functions/_appwrite.ts`. Use a separate project for development.
2. Configure `OTP_ACCOUNTS` as a production-only
   [Pages secret](https://developers.cloudflare.com/pages/functions/bindings/#secrets),
   e.g. `{"member@example.org":"staff01"}`. Match existing **usernames**, never
   display names. Don't commit addresses, use a VITE_ variable or share the
   production secret/database with preview environments. A local ignored
   `.env.otp.local` file is not deployed.
3. Apply `0002_email_codes.sql` after the original D1 schema. Deploy the
   Functions with the frontend and check the live auth endpoint, protected
   state and the email flow. Only then apply `0003_retire_password_access.sql`
   to retire legacy login and registration on older Pages URLs connected
   to the same D1. On initial cutover **do not apply both steps together**.
   Rolling back to password auth also requires reversing those three renames.
4. For changes to the approved list, update the Pages secret and redeploy.
   Revoke active sessions for a removed user in `otp_sessions` as well.

The dashboard accepts a code for up to ten minutes, with a 60-second resend
cooldown and five verification attempts. D1 stores an Appwrite token ID, not
the code. The server verifies the authenticated account and its verified email,
then closes the provider session and issues a secure HttpOnly dashboard cookie.
Only a hash of that cookie is stored in D1. Send requests return the same
response for unknown addresses. Check Appwrite and Pages logs for delivery
problems; never log codes or cookies.

The previous Workers URL performs a one-time browser-data handoff to the Pages
site, clears the old dashboard storage after a successful import, and then acts
as a redirect.

## Cloudflare Pages deployment

The production site is `https://personal-duty-dashboard.pages.dev/`. It uses
Cloudflare Pages, Pages Functions, and the `personal-duty-dashboard-db` D1
database.

```bash
pnpm build
pnpm deploy
```

`wrangler.jsonc` contains the Pages output and D1 binding. Database schema
changes live in `migrations/` and are applied with Wrangler before deployment.
