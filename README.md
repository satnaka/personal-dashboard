# PERSONAL DASHBOARD

A private calendar-first dashboard for tracking duty shifts, extension hours
(EXT), rest-day overtime (RDOT), qualifying nights, and estimated monthly pay.
The responsive Day, Week, Month and Agenda views share the same duty records,
filters and light/dark theme. Overnight blocks continue on the following day
without creating a second payroll entry. The design draws on the public beUI Pro
[calendar](https://pro.beui.dev/components/calendar) and [mobile passcode](https://pro.beui.dev/components/mobile/password-and-passcode) previews.

## Shift rotation

New accounts start with an empty calendar and no salary amounts. Enter
your own total and basic salary in **Pay summary** to enable automatic
salary payments. Existing schedules and payments are not reset.

Use **Add duty** for individual entries or **Shift pattern** to apply this
optional repeating 24-day rotation:

```text
6 Early shifts (07:00–15:30)
2 days Off
6 Night shifts (23:00–07:30)
2 days Off
6 Late shifts (15:00–23:30)
2 days Off
```

In **Month**, drag from the first to the last date to start **Multi-paste**.
Hover over a destination to preview the proposed shifts, then click its first
date to paste. On touch screens, hold the first date until highlighted and
drag to the last day. A quick swipe scrolls normally. Alternatively choose
**Shift pattern → Copy dates** and drag immediately or tap both endpoints.
Release, tap the destination to preview, then select **Paste**. Repeat at
each new destination without selecting the source again.

Reuse that selection across months and years. The ring marks the next cycle
start; **Next** jumps there without writing any shifts. A 24-day selection
pasted on January 1 suggests January 25, then February 18. You can also pick
any other start date. **Done** or Escape ends the selection without undoing
any pastes. The clipboard lasts for this calendar session only.

Only E, N, L and OFF are copied. Empty dates, leave and overtime-only dates
keep their place as gaps. No notes, leave, EXT or RDOT are copied. Occupied
destinations are skipped without shifting the days that follow.

Use **Shift pattern → Continue Pattern** below the calendar to resume after
your last scheduled shift or OFF day. Choose the end date, check the preview,
then select **Add to calendar**. Only empty dates are filled. Existing duties,
overtime and leave stay intact and still count as days in the rotation.

Change **Start from** to fill an earlier gap. Detection uses the roster before
that date. A partial work block may be marked as an estimate; check or change
**Starting shift** before adding. If the history is missing or a run of OFF
days is ambiguous, choose the position in the cycle manually.

**Restart cycle** restarts the cycle on Early and replaces roster shifts
in the selected range, preserving EXT, RDOT, TOIL, SL and AL. Leave does not
count towards pay.

Use **Undo** after a paste, continuation or restart and **Redo** to reapply
an undone step. Both work repeatedly in Multi-paste and from **Shift pattern**
after a reload. Review the affected dates before confirming. Later edits are
skipped. If a whole step has changed, skip it to access the next step without
modifying the calendar. A successful new pattern clears pending Redo steps;
previewing, cancelling and fully occupied pastes do not. Existing Undo steps
are retained on upgrade, but actions already undone before the upgrade cannot
be redone. Oldest steps expire first if the account's history reaches its
storage budget. Reload a stale tab before editing.

## Overtime calculation

Choosing EXT fills in 3.5 hours and RDOT fills in 8.5 hours. Edit **Overtime
hours** to record a different amount. Calendar blocks, Pay Summary and new
automatic salary payments use the saved hours, not the start/end time range.
Changing these defaults does not rewrite earlier duties or posted payments.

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

For **Loan** and **Tabby/Tamara**, enter the payment **per month** and an
optional **Installment months** count. For example, 100 over four months
starting January 31 deducts 100 on January 31, the last day of February,
March 31 and April 30, then stops. Transactions show the count and amount
remaining. Future months are projections, not payments already made. Clearing
the count makes the expense a single payment unless Repeat monthly is enabled.
Only the dashboard balance changes; no funds are sent to a lender.

**Record transfer** records SAR sent, a separate SAR fee and a destination
of MYR or PHP. Enter the destination currency per 1 SAR (up to eight decimal
places) to calculate the receipt, or type the actual amount received to
override it. The last edited field controls the calculation. A manual rate
is saved with that transfer; an inferred rate is for display only. The fee
is not converted. No external transfer or exchange-rate service is involved.
The paper plane on **Save transfer** indicates a pending record. A check
and confetti appear only after a new transfer is successfully saved.

## Account statements and pay history

Use **Starting balance** in each of SAR, MYR and PHP for money already held
before your first recorded transaction. This is a single starting amount,
not a monthly deposit. Each closing balance becomes next month's opening
by default. In **Expenses**, select a wallet and **Set available balance**
to switch **Include last month's balance** off for that month and currency.
This sets its opening to zero, preserves every transaction, and carries
the new closing amount forward. Turn it back on to include the previous
closing cash again. A switch alone never generates a transaction.

Click the **Opening balance** amount in Expenses (or Pay summary for SAR)
to set a specific opening for that month and currency. Press Enter or ✓
to save, or Escape or × to cancel. The number replaces the opening without
changing previous months or posting a transaction. Later months carry the
revised closing cash until the next manual opening or reset. To resume
automatic carry, click the number and choose **Use last month's balance**.

Starting with December 2026 (or the account creation month, if later),
SAR salary is scheduled for the 25th of the month after the work month.
For example, the November pay summary (total salary, EXT, RDOT and night
differential) becomes one December 25 **IN**. The scheduled amount does
not enter available cash before payday. The first authenticated ledger sync
on or after that date saves a snapshot using the saved shifts and pay
settings. If several paydays were missed, each posts with its original
date using the settings available at sync. Past deposits never reprice.

In **Pay summary → Salary history** or the SAR statement, edit the date
or amount to match the actual payment. A manual entry replaces the
automatic payment for that work month. Existing manual payments take
priority. Removing a salary skips that month's automatic credit, even
after reload; use **Record salary** to add it back. Future projections
are not saved as deposits. A read-only GET does not generate payments.

The current balance counts only dated entries through today. Later bills
and recorded pay dates appear as scheduled; future months show projections.
Transfers subtract the SAR principal and fee and add the recorded receipt
in the other currency. Filtering the log does not change running balances.
Opening amounts and payments use account-scoped keys in the existing D1
expense table. No additional migration is required after 0004.

Apply `migrations/0004_expenses.sql` after 0001–0003, before deploying the
expense-enabled Pages release. The authenticated `/api/expenses` endpoint
keeps transactions separate from dashboard autosaves and checks revisions
to prevent overwriting concurrent edits.

## Balances and investments

**Set available balance** reconciles the selected currency to today's cash
by recording the signed difference as a dated adjustment. An entered
amount is the final cash target after applying the carry choice; both
save together. Other months use their closing or projected month-end
cash and a month-end adjustment. Crypto is always separate. This does not
rewrite opening balances, income or expenses. Open an adjustment to remove
it. **Visible currencies** in Expenses saves the selected accounts per user,
including the calendar filter. The controls do not delete hidden entries.

The selected currency card lifts continuously while visible. Quotes and
balances roll to their actual formatted values; the animation never changes
the ledger. Reduced motion keeps digits, the pocket and receipts static.
Motion references: beUI [Card Folder](https://beui.dev/components/blocks/card-folder),
[Send Button](https://beui.dev/micro-interactions/send-button),
[Confetti](https://beui.dev/react-native/confetti) and
[Number Animation](https://beui.dev/react-native/number). The
[Saudi Riyal mark](https://www.sama.gov.sa/en-US/Currency/SRS/Pages/default.aspx)
uses an inline vector for devices without a U+20C1 glyph.

In **SAR → Transactions**, **IN** filters incoming funds. A confirmed
salary appears once on its payment date, not its work month. Select the
bin beside Salary to preview the cash balance and confirm deletion. This
removes the same deposit from salary history and recalculates carry-over;
other transactions, scheduled payments and pay estimates remain separate.

**Money in** is available to everyone. Choose a currency, date, and type
(money borrowed, debt repaid to me, refund, gift, side income or other).
The sender, reference and notes are optional. A receipt credits only that
account on its date. It is not payroll, a transfer, or negative spending.
Choose the transaction to edit or delete it. The app does not automatically
create a repayment schedule for borrowed money.

The server enables **Investments** only for the authorised owner, using the
authenticated session. Other users see a locked tab. Use **Add expense →
Investment** for a single debit or **Record investment** for a detailed
purchase. Enter USD unit price, quantity, USD fee and local currency per
USD. The fee is included once. No order is sent to an exchange. Open an
investment row to view the original fill, edit or delete it. Amount-only
records affect cash but not tracked units. Scheduled purchases enter
holdings on their date.

**Expenses → Investments → Spot portfolio → Record sell** logs a completed
sale. Select the asset and the original account, then enter the quantity
(or **Sell all**), execution price and fee in USD, and local currency per
USD. Net proceeds (quantity × price − fee, converted once to local cents)
appear as one **IN** transaction. The profit is not another payment.

For a new sale today, **Record sell** prefills the available CoinGecko
USD price and estimated FX (the same coin's local price divided by its
USD price). The original currency selects SAR, MYR or PHP. If necessary,
another fresh pair can supply FX for a manually priced asset. Edit either
field to match the actual sale or choose **Use latest**. Market refreshes
never overwrite typed values. Previous dates, edits and unavailable prices
require manual values or keep the existing record.

Each asset has a separate weighted average cost per source currency.
Purchase fees are included in the cost. A partial sale releases its share
of the remaining cost; the final sale releases the remaining cents.
Realised P/L is net proceeds less that cost. The trade log shows the
original account result using the recorded rates; portfolio totals use
USD. Edit or delete a sale from the trade log to update cash and holdings
together. Trades replay by date, then creation order. A change that would
oversell at any point, including a simultaneous sale, is rejected.

**Expenses → Include investments** is an owner-only preference, off by
default. In the current month, each account adds the current value of just
the remaining BTC, ETH and XRP units bought from that currency to its cash. Only
cash is reconciled, carried over and used for the transaction history.
The first price movement compares today's quantities with 24h ago. Later
readings compare those same units with the previous refresh. A gain
glows green and a loss red; reduced-motion mode uses static colours.

The browser requests [CoinGecko public prices](https://docs.coingecko.com/demo/reference/simple-price)
for a fixed basket in USD, SAR, MYR and PHP approximately every minute
while the view is visible. It sends no account data, credentials or
quantities. Missing, failed or expired (five-minute) quotes leave the
affected account on cash only. The portfolio uses USD prices for those
three coins and manual prices for other assets. Market updates never
overwrite manually entered scenario prices.

**Spot portfolio** shows market value, unrealised P/L (value minus
remaining fee-inclusive cost), realised P/L and total return. The holdings table can be sorted;
select an asset to expand its cost details. Spot market cards and table
trends use the same 1D, 1W, 1M or 1Y period and public CoinGecko USD history.
These price changes are not a return on personal purchases. Missing history
does not affect current valuation. Record buy records an existing purchase.
**Price paths** compares monthly simulated buy/hold prices across the three
plan scenarios. Select a bar to inspect a month, or use the arrow keys.

**Prices & plan** manages private reference prices and optional DCA inputs.
The 36-month schedule starts January 2027 at t=2. Scenarios assume fixed
FX and exclude fees, tax and slippage. ASB projections use positive gains
only, first filling ASB and then ASB 2, subject to the entered limits.
Simulation settings never create cash entries. The private model parameters
and workbook are not part of this repository.

New record kinds use the existing per-user D1 table after migration 0004.
Always load portfolio trades, dated adjustments and private preferences
in the active window so the archive does not also count them. Deploy
frontend and Functions together; older Functions cannot decode newer records.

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
4. Apply `0004_expenses.sql` and `0005_user_access.sql` before the admin
   release. Migration 0005 adds a nullable, case-insensitive unique login
   email; it does not change existing users, sessions, or saved records.
   Leave the original production secret in place for legacy accounts.

### Add a user

Sign in as the dashboard owner (`wmanwar`). From the calendar sidebar
(menu on mobile) open **Admin panel**, enter **Name** and **Email**, then
select **Add user**. No redeploy, Appwrite console or password is needed.
The member requests their own code from the normal login screen. Creating
an account does not send an invitation or a code.

The owner-only `/api/admin/users` endpoint lists approved accounts with
masked emails (GET, zero-based `page`, 20 per page). POST accepts only
`{name,email}` as same-origin JSON. The server generates a separate username
and inserts a regular user in D1. Duplicate emails return 409, including
addresses reserved by the legacy secret. Names do not link accounts.
The panel cannot change roles, view another user's dashboard, or remove users.

For a code rollback retain the additive schema and roll back Pages only.
Pre-panel builds can still use the original accounts but cannot issue codes
for D1-only users until this release is restored.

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
pnpm test
pnpm deploy
```

`pnpm deploy` first runs `pnpm run build:pages`. This builds the frontend and
checks the D1 binding in the compiled Functions bundle against `wrangler.jsonc`.
For direct API uploads, use the verified bundle, routes and build metadata in
`artifacts/pages/` from that same run, alongside the assets in `dist/`.
Never publish the bundle or its source maps as static assets.

After deployment, check `GET /api/auth` with a deliberately invalid session
cookie (`personal_dashboard_session=not-a-real-session`). Expect HTTP 200
with `authenticated: false`. Without a cookie the handler skips the D1 lookup,
so a successful anonymous request alone does not verify the binding.

`wrangler.jsonc` contains the Pages output and D1 binding. Database schema
changes live in `migrations/` and are applied with Wrangler before deployment.
