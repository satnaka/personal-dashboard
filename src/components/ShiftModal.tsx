import { useEffect, useMemo, useState } from "react";
import { Moon, Trash2, X } from "lucide-react";
import {
  SHIFT_TYPES,
  createShiftId,
  type DutyShift,
  type ShiftType
} from "../lib/duty";

interface ShiftModalProps {
  open: boolean;
  date: string;
  shift?: DutyShift;
  onClose: () => void;
  onSave: (shift: DutyShift) => void;
  onDelete: (shiftId: string) => void;
}

function getDefaultTimes(type: ShiftType) {
  switch (type) {
    case "early":
      return { startTime: "06:00", endTime: "14:00" };
    case "night":
      return { startTime: "22:00", endTime: "06:00" };
    case "late":
      return { startTime: "14:00", endTime: "22:00" };
    case "ext":
      return { startTime: "18:00", endTime: "20:00" };
    case "rdot":
      return { startTime: "07:00", endTime: "15:00" };
    case "off":
      return { startTime: "00:00", endTime: "00:00" };
    default:
      return { startTime: "06:00", endTime: "14:00" };
  }
}

export function ShiftModal({
  open,
  date,
  shift,
  onClose,
  onSave,
  onDelete
}: ShiftModalProps) {
  const [shiftDate, setShiftDate] = useState(date);
  const [type, setType] = useState<ShiftType>("early");
  const [startTime, setStartTime] = useState("06:00");
  const [endTime, setEndTime] = useState("14:00");
  const [hours, setHours] = useState("2");
  const [nightEligible, setNightEligible] = useState(false);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }

    const nextType = shift?.type ?? "early";
    const defaults = getDefaultTimes(nextType);
    setShiftDate(shift?.date ?? date);
    setType(nextType);
    setStartTime(shift?.startTime ?? defaults.startTime);
    setEndTime(shift?.endTime ?? defaults.endTime);
    setHours(String(shift?.hours ?? (nextType === "rdot" ? 8 : 2)));
    setNightEligible(shift?.nightEligible ?? nextType === "night");
    setNotes(shift?.notes ?? "");
  }, [date, open, shift]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  const overtimeEntry = type === "ext" || type === "rdot";
  const selectedDefinition = useMemo(
    () => SHIFT_TYPES.find((definition) => definition.id === type),
    [type]
  );

  if (!open) {
    return null;
  }

  function handleTypeChange(nextType: ShiftType) {
    const defaults = getDefaultTimes(nextType);
    setType(nextType);
    setStartTime(defaults.startTime);
    setEndTime(defaults.endTime);
    setHours(nextType === "rdot" ? "8" : "2");
    setNightEligible(nextType === "night");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedHours = Number.parseFloat(hours);

    onSave({
      id: shift?.id ?? createShiftId(),
      date: shiftDate,
      type,
      startTime,
      endTime,
      hours: overtimeEntry && Number.isFinite(parsedHours) ? Math.max(0, parsedHours) : 0,
      nightEligible: type === "night" ? true : nightEligible,
      notes: notes.trim()
    });
  }

  return (
    <div className="duty-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="duty-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shift-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="duty-modal-header">
          <div>
            <span className="section-kicker">Duty calendar</span>
            <h2 id="shift-modal-title">{shift ? "Edit duty" : "Add duty"}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <form className="duty-modal-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Date</span>
            <input
              type="date"
              value={shiftDate}
              onChange={(event) => setShiftDate(event.target.value)}
              required
            />
          </label>

          <fieldset className="type-picker">
            <legend>Duty type</legend>
            <div>
              {SHIFT_TYPES.map((definition) => (
                <label
                  key={definition.id}
                  className={`type-option type-${definition.id}${
                    type === definition.id ? " is-selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="shift-type"
                    value={definition.id}
                    checked={type === definition.id}
                    onChange={() => handleTypeChange(definition.id)}
                  />
                  <strong>{definition.shortLabel}</strong>
                  <span>{definition.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="form-grid">
            <label className="form-field">
              <span>Start time</span>
              <input
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                disabled={type === "off"}
              />
            </label>
            <label className="form-field">
              <span>End time</span>
              <input
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                disabled={type === "off"}
              />
            </label>
          </div>

          {overtimeEntry && (
            <label className="form-field">
              <span>Overtime hours</span>
              <span className="number-input">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                  required
                />
                <b>hours</b>
              </span>
            </label>
          )}

          {type !== "off" && type !== "night" && (
            <label className="night-check">
              <input
                type="checkbox"
                checked={nightEligible}
                onChange={(event) => setNightEligible(event.target.checked)}
              />
              <span className="night-check-mark">
                <Moon size={15} />
              </span>
              <span>
                <strong>Night differential</strong>
                Count one qualifying night for this duty.
              </span>
            </label>
          )}

          <label className="form-field">
            <span>
              Notes <small>optional</small>
            </span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={`Add a note for this ${
                selectedDefinition?.label.toLowerCase() ?? "duty"
              }...`}
            />
          </label>

          <footer className="duty-modal-actions">
            {shift && (
              <button
                className="delete-button"
                type="button"
                onClick={() => onDelete(shift.id)}
              >
                <Trash2 size={15} />
                Delete
              </button>
            )}
            <span />
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit">
              {shift ? "Save changes" : "Add to calendar"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
