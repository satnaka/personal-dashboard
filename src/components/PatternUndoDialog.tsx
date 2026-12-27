import { addDays, dateLabel } from "../lib/calendar";
import { parseDateKey, toDateKey, type DutyShift } from "../lib/duty";
import { fitsCalendar, undoLatest, type CalendarState, type PatternHistory } from "../lib/patternUndo";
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
  undo: PatternHistory;
  onClose: () => void;
  onConfirm: (state: CalendarState, firstDate?: string) => void;
}

export function PatternUndoDialog({ shifts, undo, onClose, onConfirm }: Props) {
  const plan = undoLatest(shifts, undo);
  const count = plan.dates.length;
  const remaining = undo.earlier?.length ?? 0;
  const tooLarge = !fitsCalendar(plan.state);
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
        </> : <p>All entries in this step have changed. Skipping it will leave your calendar untouched.</p>}
        {plan.skipped > 0 && <p role="status">{plan.skipped} {plan.skipped === 1 ? "date has" : "dates have"} later changes and will be skipped.</p>}
        {remaining > 0 && <small>{remaining} earlier {remaining === 1 ? "step" : "steps"} available after this one.</small>}
        {tooLarge && <p className="pattern-error" role="alert">Restoring these shifts would exceed the calendar storage limit.</p>}
        <footer className="pattern-modal-actions">
          <button className="secondary-button" onClick={onClose}>Cancel</button>
          <button className="primary-button" disabled={tooLarge}
            onClick={() => onConfirm(plan.state, plan.dates[0])}>{count ? "Undo pattern" : "Skip this step"}</button>
        </footer>
      </div>
    </Dialog>
  );
}
