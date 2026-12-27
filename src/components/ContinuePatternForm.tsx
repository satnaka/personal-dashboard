import { useMemo, useState } from "react";
import { dateLabel, groupByDate, monthGrid, monthLabel, moveDate, WEEKDAYS } from "../lib/calendar";
import {
  getShiftDefinition, parseDateKey, SHIFT_PATTERN_CYCLE as cycle, toDateKey, type DutyShift
} from "../lib/duty";
import { continuationStart, detectRotation, planContinuation, rangeError } from "../lib/shiftPattern";

interface Props {
  shifts: DutyShift[];
  selected: Date;
  onContinue: (entries: DutyShift[]) => void;
  onClose: () => void;
}

function positionLabel(index: number) {
  const type = cycle[index];
  if (type === "off") {
    const previous = getShiftDefinition(cycle[index - (cycle[index - 1] === "off" ? 2 : 1)]);
    return `Off after ${previous.shortLabel} · day ${cycle[index - 1] === "off" ? 2 : 1} of 2`;
  }
  return getShiftDefinition(type).label + " · day " + (index - cycle.indexOf(type) + 1) + " of 6";
}

function monthEnd(key: string) {
  const date = parseDateKey(key);
  return toDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

export function ContinuePatternForm({shifts, selected, onContinue, onClose}: Props) {
  const [start, setStart] = useState(() => continuationStart(shifts, selected));
  const [end, setEnd] = useState(() => monthEnd(start > toDateKey(selected) ? start : toDateKey(selected)));
  const [manual, setManual] = useState("");
  const detected = useMemo(() => detectRotation(shifts, start), [shifts, start]);
  const offset = manual === "" ? detected?.offset : Number(manual);
  const error = rangeError(start, end);
  const plan = useMemo(() => offset === undefined ? [] : planContinuation(shifts, start, end, offset),
    [shifts, start, end, offset]);
  // Leave room for the settings envelope in the state API's 900 KB limit.
  const tooLarge = shifts.length + plan.length > 5000 ||
    (plan.length > 0 && new Blob([JSON.stringify([...shifts, ...plan])]).size > 899_000);
  const warning = error || (tooLarge ? "This range exceeds the calendar storage limit. Choose fewer dates." : "");
  const ready = !warning && plan.length > 0;

  return (
    <form className="pattern-form" onSubmit={e => {
      e.preventDefault();
      if (ready) onContinue(plan);
    }}>
      <div className="pattern-date-grid">
        <label className="form-field">
          <span>Start from</span>
          <input type="date" required value={start} onChange={e => {
            setStart(e.target.value);
            setManual("");
          }} />
        </label>
        <label className="form-field">
          <span>Fill calendar through</span>
          <input type="date" required min={start} value={end} onChange={e => setEnd(e.target.value)} />
        </label>
      </div>
      {warning && <p className="pattern-error" role="alert">{warning}</p>}
      <label className="form-field pattern-phase">
        <span>Starting shift</span>
        <select value={manual} onChange={e => setManual(e.target.value)} aria-label="Starting shift">
          <option value="" disabled={!detected}>
            {detected ? "Auto · " + positionLabel(detected.offset) : "Choose a position in the cycle"}
          </option>
          {cycle.map((_, i) => <option key={i} value={i}>{positionLabel(i)}</option>)}
        </select>
        <small aria-live="polite">
          {manual !== "" ? "Using your selected position for this range." :
            detected ? (detected.estimated ? "Estimated" : "Detected") + " from " +
              getShiftDefinition(detected.type).shortLabel + " on " +
              dateLabel(parseDateKey(detected.last), {dateStyle:"medium"}) + "." :
              "Not enough shift history to detect the rotation. Choose the starting shift."}
        </small>
      </label>
      {!warning && offset !== undefined && (plan.length ?
        <PatternPreview key={start + end} shifts={shifts} plan={plan} start={start} end={end} /> :
        <p role="status">No empty dates in this range. Existing entries will stay unchanged.</p>)}
      <footer className="pattern-modal-actions">
        <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
        <button className="primary-button" type="submit" disabled={!ready}>Add to calendar</button>
      </footer>
    </form>
  );
}

function PatternPreview({ shifts, plan, start, end }: {
  shifts: DutyShift[]; plan: DutyShift[]; start: string; end: string;
}) {
  const [month, setMonth] = useState(() => parseDateKey(start));
  const monthKey = toDateKey(month).slice(0, 7);
  const existing = useMemo(() => groupByDate(shifts.filter(s => s.date >= start && s.date <= end)),
    [shifts, start, end]);
  const proposed = useMemo(() => groupByDate(plan), [plan]);
  return (
    <section className="rotation-preview" aria-label="Pattern preview">
      <header>
        <strong aria-live="polite">{monthLabel(month)}</strong>
        {start.slice(0, 7) !== end.slice(0, 7) && <>
          <button className="icon" type="button" aria-label="Previous preview month"
            disabled={monthKey === start.slice(0, 7)}
            onClick={() => setMonth(moveDate(month, "Month", -1))}>‹</button>
          <button className="icon" type="button" aria-label="Next preview month"
            disabled={monthKey === end.slice(0, 7)}
            onClick={() => setMonth(moveDate(month, "Month", 1))}>›</button>
        </>}
      </header>
      <div className="rotation-grid">
        {WEEKDAYS.map(label => <small key={label}>{label}</small>)}
        {monthGrid(month).map(date => {
          const key = toDateKey(date);
          if (key.slice(0, 7) !== monthKey) return <span key={key} />;
          const entries = proposed.get(key) ?? existing.get(key);
          const keep = existing.has(key);
          const codes = entries?.map(s => getShiftDefinition(s.type).shortLabel);
          const label = dateLabel(date, {dateStyle:"medium"}) +
            (codes ? ": " + codes.join(", ") + (keep ? " (kept)" : " (new)") : "");
          return <time key={key} dateTime={key} title={label} aria-label={label}
            data-type={keep ? undefined : entries?.[0].type} className={keep ? "kept" : undefined}>
            {date.getDate()}
            {codes && <b>{codes[0]}{codes.length > 1 && "+"}</b>}
          </time>;
        })}
      </div>
      <p role="status">
        <strong>{plan.length} {plan.length === 1 ? "day" : "days"} to add</strong>
        {" · "}{existing.size ? existing.size + " kept (underlined)" : "Only empty dates will be filled."}
      </p>
    </section>
  );
}
