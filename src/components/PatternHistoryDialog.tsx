import { addDays, dateLabel } from "../lib/calendar";
import { parseDateKey, toDateKey } from "../lib/duty";
import { fitsCalendar, planHistory, type CalendarState, type Direction } from "../lib/patternUndo";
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
  calendar: CalendarState;
  direction: Direction;
  onClose: () => void;
  onConfirm: (state: CalendarState, firstDate?: string) => void;
}

export function PatternHistoryDialog({ calendar, direction, onClose, onConfirm }: Props) {
  const plan = planHistory(calendar, direction);
  if (!plan) return null;
  const undo = direction === "undo";
  const action = undo ? "Undo" : "Redo";
  const count = plan.dates.length;
  const remaining = plan.remaining;
  const tooLarge = !fitsCalendar(plan.state);
  return (
    <Dialog title={undo ? "Undo last pattern?" : "Redo pattern?"} onClose={onClose}>
      <div className="pattern-modal-body">
        <strong>{{ paste: "Restart cycle", copy: "Copied dates", continue: "Continue Pattern" }[plan.mode]}</strong>
        {count ? <>
          <ul className="undo-dates" aria-label={"Dates to " + direction} tabIndex={0}>
            {dateRanges(plan.dates).map(range => <li key={range}>{range}</li>)}
          </ul>
          <p>{undo ? "Remove" : "Reapply"} {count} generated {count === 1 ? "entry" : "entries"}
            {plan.restored > 0 && <> and {undo ? "restore" : "replace"} {plan.restored} original {plan.restored === 1 ? "entry" : "entries"}</>}.
            {" "}Overtime and leave will stay on your calendar.</p>
        </> : <p>All entries in this step have changed. Skipping it will leave your calendar untouched.</p>}
        {plan.skipped > 0 && <p role="status">{plan.skipped} {plan.skipped === 1 ? "date has" : "dates have"} later changes and will be skipped.</p>}
        {remaining > 0 && <small>{remaining} more {remaining === 1 ? "step" : "steps"} to {direction} after this one.</small>}
        {tooLarge && <p className="pattern-error" role="alert">Restoring these shifts would exceed the calendar storage limit.</p>}
        <footer className="pattern-modal-actions">
          <button className="secondary-button" onClick={onClose}>Cancel</button>
          <button className="primary-button" disabled={tooLarge}
            onClick={() => onConfirm(plan.state, plan.dates[0])}>{count ? action + " pattern" : "Skip this step"}</button>
        </footer>
      </div>
    </Dialog>
  );
}
