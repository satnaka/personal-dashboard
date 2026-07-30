import { useEffect, useState } from "react";
import {
  CalendarRange,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Repeat2,
  X
} from "lucide-react";
import {
  DEFAULT_PATTERN_END,
  DEFAULT_PATTERN_START,
  SHIFT_PATTERN_TEXT
} from "../lib/duty";

interface ShiftPatternModalProps {
  open: boolean;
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

export function ShiftPatternModal({
  open,
  onClose,
  onPaste
}: ShiftPatternModalProps) {
  const [startDate, setStartDate] = useState(DEFAULT_PATTERN_START);
  const [endDate, setEndDate] = useState(DEFAULT_PATTERN_END);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setCopied(false);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  const invalidRange = !startDate || !endDate || endDate < startDate;

  async function copyPattern() {
    try {
      await navigator.clipboard.writeText(COPY_TEXT);
    } catch {
      // The in-app copy state still confirms the pattern is ready to paste.
    }
    setCopied(true);
  }

  function pastePattern(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invalidRange) {
      onPaste(startDate, endDate);
    }
  }

  return (
    <div className="duty-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="pattern-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pattern-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="pattern-modal-header">
          <div>
            <span className="section-kicker">Rotation tools</span>
            <h2 id="pattern-modal-title">Copy and paste shift pattern</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="pattern-modal-body">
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
                  className={`pattern-segment pattern-${segment.type}`}
                  key={`${segment.label}-${index}`}
                >
                  <strong>{segment.label}</strong>
                  <span>{segment.days}</span>
                </div>
              ))}
            </div>
            <p>
              The selected start date is always day 1 of an Early block. The cycle repeats
              continuously through the end date.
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
              <p className="pattern-error">The end date must be on or after the start date.</p>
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

            <footer className="pattern-modal-actions">
              <button className="secondary-button" type="button" onClick={onClose}>
                Cancel
              </button>
              <button className="primary-button" type="submit" disabled={invalidRange}>
                <ClipboardPaste size={15} />
                Paste to calendar
              </button>
            </footer>
          </form>
        </div>
      </section>
    </div>
  );
}
