import { addDays, dateLabel } from "../lib/calendar";
import { parseDateKey, toDateKey, type DutyShift } from "../lib/duty";
import { fitsCalendar, planUndo, type PatternUndo } from "../lib/patternUndo";
import { Dialog } from "./CalendarParts";

function dateRanges(dates: string[]) {
  const ranges: { start: string; end: string }[] = [];
  for (const date of dates) {
    const last = ranges[ranges.length - 1];
    if (last && toDateKey(addDays(parseDateKey(last.end), 1)) === date) last.end = date;
    else ranges.push({ start: date, end: date });
  }
  const label = (date: string) => dateLabel(parseDateKey(date), { dateStyle: "medium" });
  return ranges.map(({ start, end }) => start === end ? label(start) : label(start) + " – " + label(end));
}

interface Props {
  shifts: DutyShift[];
  undo: PatternUndo;
  onClose: () => void;
  onConfirm: (shifts: DutyShift[], firstDate: string) => void;
}

export function PatternUndoDialog({ shifts, undo, onClose, onConfirm }: Props) {
  const plan = planUndo(shifts, undo);
  const count = plan.dates.length;
  const tooLarge = !fitsCalendar({ shifts: plan.shifts });
  return (
    <Dialog title="Undo last pattern?" onClose={onClose}>
      <div className="pattern-modal-body">
        <strong>{{ paste: "Restart cycle", copy: "Copied dates", continue: "Continue Pattern" }[undo.mode]}</strong>
        {count ? <>
          <ul className="undo-dates" aria-label="Dates to undo" tabIndex={0}>
            {dateRanges(plan.dates).map(range => <li key={range}>{range}</li>)}
          </ul>
          <p>Remove {count} generated {count === 1 ? "entry" : "entries"}
            {plan.restored > 0 && <> and restore {plan.restored} original {plan.restored === 1 ? "entry" : "entries"}</>}.
            {" "}Overtime and leave will stay on your calendar.</p>
        </> : <p>There are no unchanged pattern entries left to undo.</p>}
        {plan.skipped > 0 && <p role="status">{plan.skipped} {plan.skipped === 1 ? "date has" : "dates have"} later changes and will be skipped.</p>}
        {tooLarge && <p className="pattern-error" role="alert">Restoring these shifts would exceed the calendar storage limit.</p>}
        <footer className="pattern-modal-actions">
          <button className="secondary-button" onClick={onClose}>Cancel</button>
          <button className="primary-button" disabled={!count || tooLarge}
            onClick={() => onConfirm(plan.shifts, plan.dates[0])}>Undo pattern</button>
        </footer>
      </div>
    </Dialog>
  );
}
