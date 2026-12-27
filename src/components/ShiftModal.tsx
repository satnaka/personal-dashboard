import { useState } from "react";
import { Dialog, ShiftIcon } from "./CalendarParts";
import { Moon, Trash2 } from "lucide-react";
import {
  SHIFT_TYPES,
  createShiftId,
  getRosterTimes,
  isLeaveShiftType,
  isRosterShiftType,
  type DutyShift,
  type ShiftType
} from "../lib/duty";

interface ShiftModalProps {
  hour?: number;
  date: string;
  shift?: DutyShift;
  onClose: () => void;
  onSave: (shift: DutyShift) => void;
  onDelete: (shiftId: string) => void;
}

function getDutyDefaults(type: ShiftType) {
  if (isRosterShiftType(type)) {
    return { ...getRosterTimes(type), hours: 0 };
  }

  switch (type) {
    case "ext":
      return { startTime: "18:00", endTime: "21:30", hours: 3.5 };
    case "rdot":
      return { startTime: "07:00", endTime: "15:30", hours: 8.5 };
    default:
      return { startTime: "00:00", endTime: "00:00", hours: 0 };
  }
}

export function ShiftModal({
  hour,
  date,
  shift,
  onClose,
  onSave,
  onDelete
}: ShiftModalProps) {
  const [shiftDate, setShiftDate] = useState(shift?.date ?? date);
  const [type, setType] = useState<ShiftType>(shift?.type ?? "early");
  const defaults = getDutyDefaults(type);
  const fromHour = (offset: number) => String(((hour ?? 0) + offset) % 24).padStart(2, "0");
  const [startTime, setStartTime] = useState(shift?.startTime ??
    (hour == null ? defaults.startTime : `${fromHour(0)}:00`));
  const [endTime, setEndTime] = useState(shift?.endTime ??
    (hour == null ? defaults.endTime : `${fromHour(8)}:30`));
  const [hours, setHours] = useState(String(shift?.hours ?? defaults.hours));
  const [nightEligible, setNightEligible] = useState(shift?.nightEligible ?? type === "night");
  const [notes, setNotes] = useState(shift?.notes ?? "");
  const overtimeEntry = type === "ext" || type === "rdot";
  const allDayEntry = type === "off" || isLeaveShiftType(type);

  function handleTypeChange(nextType: ShiftType) {
    const defaults = getDutyDefaults(nextType);
    setType(nextType);
    setStartTime(defaults.startTime);
    setEndTime(defaults.endTime);
    setHours(String(defaults.hours));
    setNightEligible(nextType === "night");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedHours = Number.parseFloat(hours);

    onSave({
      id: shift?.id ?? createShiftId(),
      cycleIndex: shift?.date === shiftDate && shift.type === type ? shift.cycleIndex : undefined,
      date: shiftDate,
      type,
      startTime,
      endTime,
      hours: overtimeEntry && Number.isFinite(parsedHours) ? Math.max(0, parsedHours) : 0,
      nightEligible: type === "night" || (!allDayEntry && nightEligible),
      notes: notes.trim()
    });
  }

  return (
    <Dialog title={shift ? "Edit duty" : "Add duty"} onClose={onClose}>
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
                className="type-option" data-type={definition.id}
              >
                <input
                  type="radio"
                  name="shift-type"
                  value={definition.id}
                  checked={type === definition.id}
                  onChange={() => handleTypeChange(definition.id)}
                />
                <strong><ShiftIcon type={definition.id} size={15} />{definition.shortLabel}</strong>
                <span>{definition.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {!allDayEntry && <div className="form-grid">
          <label className="form-field">
            <span>Start time</span>
            <input
              type="time"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              required
            />
          </label>
          <label className="form-field">
            <span>End time</span>
            <input
              type="time"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              required
            />
          </label>
        </div>}
        {!allDayEntry && endTime < startTime && <small className="next-day">Ends the following day</small>}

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

        {!allDayEntry && type !== "night" && (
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
            maxLength={1000}
            placeholder="Add a note…"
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
    </Dialog>
  );
}
