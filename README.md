# ShiftOps personal dashboard

A private calendar-first dashboard for tracking duty shifts, extension hours
(EXT), rest-day overtime (RDOT), qualifying nights, and estimated monthly pay.
The responsive interface follows the PaceUI Ultimate Dashboard calendar pattern
and includes persistent light and dark modes.

## Shift rotation

The calendar is initially populated from August 2 through December 31, 2026
with a repeating 24-day rotation:

```text
6 Early shifts (06:00–14:00)
2 days Off
6 Night shifts (22:00–06:00)
2 days Off
6 Late shifts (14:00–22:00)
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

## Data and privacy

Duty entries, salary settings, and the selected theme are stored in browser
local storage. No operational workbook or legacy workspace data is bundled with
the app, and no personal data is sent to a server. Clearing site data removes
the saved dashboard data.

## Cloudflare Workers deployment

The project is configured as a static Vite SPA on Cloudflare Workers. After
authenticating Wrangler:

```bash
pnpm deploy
```

`wrangler.jsonc` serves `dist/` as static assets and falls back to `index.html`
for client-side navigation.
