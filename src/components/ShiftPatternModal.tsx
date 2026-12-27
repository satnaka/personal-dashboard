import { useState } from "react";
import {
  CalendarRange,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Repeat2
} from "lucide-react";
import { Dialog } from "./CalendarParts";
import { ContinuePatternForm } from "./ContinuePatternForm";
import { rangeError } from "../lib/shiftPattern";
import { fitsCalendar, planPaste } from "../lib/patternUndo";
import {
  DEFAULT_PATTERN_END,
  DEFAULT_PATTERN_START,
  SHIFT_PATTERN_TEXT, toDateKey, type DutyShift
} from "../lib/duty";

interface ShiftPatternModalProps {
  shifts: DutyShift[];
  selected: Date;
  onContinue: (additions: DutyShift[]) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onCopyDates?: () => void;
  onClose: () => void;
  onPaste: (startDate: string, endDate: string) => void;
}

const COPY_TEXT = [
  "Personal dashboard rotation — 24-day cycle",
  "6 Early (07:00–15:30)",
  "2 Off",
  "6 Night (23:00–07:30)",
  "2 Off",
  "6 Late (15:00–23:30)",
  "2 Off",
  "Repeat from the selected start date."
].join("\n");

const CYCLE_SEGMENTS = [
  { type: "early", label: "6 Early", days: "01–06" },
  { type: "off", label: "2 Off", days: "07–08" },
  { type: "night", label: "6 Night", days: "09–14" },
  { type: "off", label: "2 Off", days: "15–16" },
  { type: "late", label: "6 Late", days: "17–22" },
  { type: "off", label: "2 Off", days: "23–24" }
];

export function ShiftPatternModal(props: ShiftPatternModalProps) {
  const [resume, setResume] = useState(true);
  return (
    <Dialog title="Shift pattern" onClose={props.onClose}>
      <div className="pattern-modal-body">
        <div className="pattern-tools">
          {props.onCopyDates && <button className="secondary-button" type="button"
            onClick={props.onCopyDates}>Copy dates</button>}
          {props.onUndo && <button className="undo-link" type="button" onClick={props.onUndo}>
            Undo last pattern
          </button>}
          {props.onRedo && <button className="undo-link" type="button" onClick={props.onRedo}>
            Redo pattern
          </button>}
        </div>
        {props.onCopyDates && <small>Hold and drag across dates, or tap the first and last day. Tap a destination to preview, then Paste. Only empty days are filled.</small>}
        <div className="switcher pattern-mode" role="group" aria-label="Pattern mode">
          <button aria-pressed={resume} onClick={() => setResume(true)}>Continue Pattern</button>
          <button aria-pressed={!resume} onClick={() => setResume(false)}>Restart cycle</button>
        </div>
        {resume ? <ContinuePatternForm {...props} /> : <PastePattern {...props} />}
      </div>
    </Dialog>
  );
}

function PastePattern({
  shifts,
  selected,
  onClose,
  onPaste
}: ShiftPatternModalProps) {
  const [startDate, setStartDate] = useState(() => shifts.length ? DEFAULT_PATTERN_START : toDateKey(selected));
  const [endDate, setEndDate] = useState(() => shifts.length ? DEFAULT_PATTERN_END :
    toDateKey(new Date(selected.getFullYear(), selected.getMonth() + 1, 0)));
  const [copied, setCopied] = useState(false);

  const [copyError, setCopyError] = useState(false);
  const invalidRange = rangeError(startDate, endDate) ||
    (!fitsCalendar(planPaste(shifts, startDate, endDate)) ? "Choose fewer dates to leave room for Undo." : "");

  async function copyPattern() {
    try {
      await navigator.clipboard.writeText(COPY_TEXT);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  }

  function pastePattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invalidRange) {
      onPaste(startDate, endDate);
    }
  }

  return (
    <>
      <section className="pattern-cycle-card">
        <header>
          <span className="pattern-cycle-icon">
            <Repeat2 size={16} />
          </span>
          <div>
            <strong>24-day repeating cycle</strong>
            <small>{SHIFT_PATTERN_TEXT}</small>
          </div>
        </header>
        <div className="pattern-ribbon" aria-label={SHIFT_PATTERN_TEXT}>
          {CYCLE_SEGMENTS.map((segment, index) => (
            <div
              className="pattern-segment" data-type={segment.type}
              key={`${segment.label}-${index}`}
            >
              <strong>{segment.label}</strong>
              <span>{segment.days}</span>
            </div>
          ))}
        </div>
        <p>
          Starts with six Early shifts. Pasting replaces scheduled shifts and off days
          in this range. Overtime and leave entries stay on your calendar.
        </p>
      </section>

      <form className="pattern-form" onSubmit={pastePattern}>
        <div className="pattern-date-grid">
          <label className="form-field">
            <span>Paste from</span>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              required
            />
          </label>
          <span className="pattern-date-arrow">
            <CalendarRange size={16} />
          </span>
          <label className="form-field">
            <span>Fill calendar through</span>
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              required
            />
          </label>
        </div>

        {invalidRange && (
          <p className="pattern-error" role="alert">{invalidRange}</p>
        )}

        <div className="pattern-copy-row">
          <span>
            <strong>{copied ? "Pattern copied" : "Copy this rotation"}</strong>
            <small>
              {copied
                ? "Choose the dates, then paste it onto the calendar."
                : "Copies the cycle and shift times to your clipboard."}
            </small>
          </span>
          <button className="secondary-button" type="button" onClick={copyPattern}>
            {copied ? <Check size={15} /> : <ClipboardCopy size={15} />}
            {copied ? "Copied" : "Copy pattern"}
          </button>
        </div>

        {copyError && <textarea aria-label="Select and copy the rotation" readOnly value={COPY_TEXT}
          rows={8} onFocus={event => event.target.select()} />}
        <footer className="pattern-modal-actions">
          <button className="secondary-button" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={!!invalidRange}>
            <ClipboardPaste size={15} />
            Paste to calendar
          </button>
        </footer>
      </form>
    </>
  );
}
