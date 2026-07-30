# PERSONAL DASHBOARD

A private calendar-first dashboard for tracking duty shifts, extension hours
(EXT), rest-day overtime (RDOT), qualifying nights, and estimated monthly pay.
The responsive interface follows the PaceUI Ultimate Dashboard calendar pattern
and includes persistent light and dark modes.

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

Use **Shift pattern** in the calendar toolbar to copy the rotation and paste it
over any chosen date range. Pasting replaces roster shifts in that range while
preserving EXT and RDOT entries.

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

## Local development

Requires Node.js 20 or newer and pnpm.

```bash
pnpm install
pnpm dev
```

Run the checks:

```bash
pnpm test
pnpm build
```

## Cloud data and access

Duty entries, salary settings, and the selected theme are stored in a dedicated
Cloudflare D1 database. Each person creates a username and password, receives a
private data space, and can use the same account on multiple devices. Passwords
are derived with PBKDF2 and a unique salt. Pages Functions store only hashed
session tokens and issue secure, HTTP-only cookies. The browser does not keep a
persistent copy of dashboard data.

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
