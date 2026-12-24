import { useEffect, useRef, type ReactNode } from "react";
import {
  CalendarClock, ChevronLeft, ChevronRight, Clock3, Coffee, HeartPulse, Moon,
  Palmtree, Sunrise, Sunset, TimerReset, X
} from "lucide-react";
import { dateLabel, getWeek, monthGrid, monthLabel, moveDate, WEEKDAYS, type Schedule } from "../lib/calendar";
import { toDateKey, type ShiftType } from "../lib/duty";

const ICONS = {
  early: Sunrise, night: Moon, late: Sunset, off: Coffee,
  ext: Clock3, rdot: TimerReset, toil: CalendarClock, sl: HeartPulse, al: Palmtree
};

export function ShiftIcon({ type, size = 16 }: { type: ShiftType; size?: number }) {
  const Icon = ICONS[type];
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />;
}

export function Brand() {
  return <div className="brand">PERSONAL DASHBOARD</div>;
}

interface MiniProps {
  selected: Date;
  today: string;
  schedule: Schedule;
  onSelect: (date: Date) => void;
  week?: boolean;
}

export function MiniCalendar({ selected, today, schedule, onSelect, week }: MiniProps) {
  const range = week ? getWeek(selected).map(toDateKey) : [];
  const selectedKey = toDateKey(selected);
  return (
    <section className="mini" aria-label="Mini calendar">
      <header>
        <strong>{monthLabel(selected)}</strong>
        {[-1, 1].map(step => (
          <button className="icon" key={step} aria-label={step === -1 ? "Previous month" : "Next month"}
            onClick={() => onSelect(moveDate(selected, "Month", step))}>
            {step === -1 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        ))}
      </header>
      <div className="mini-grid">
        {WEEKDAYS.map(day => <span key={day} aria-hidden="true">{day[0]}</span>)}
        {monthGrid(selected).map(date => {
          const key = toDateKey(date);
          const entries = schedule.get(key) ?? [];
          const outside = date.getMonth() !== selected.getMonth();
          return (
            <button key={key} className={outside ? "outside" : ""}
              data-week={range.includes(key)} aria-pressed={selectedKey === key}
              aria-current={today === key ? "date" : undefined}
              aria-label={dateLabel(date, {dateStyle: "full"})} onClick={() => onSelect(date)}>
              <span>{date.getDate()}</span>
              <i className="dots" aria-hidden="true">
                {entries.slice(0, 3).map(entry => <i key={entry.id} data-type={entry.type} />)}
              </i>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  panel?: boolean;
}

export function Dialog({ title, onClose, children, panel }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog className={panel ? "sheet" : "modal"} aria-label={title} ref={ref}
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-content">
        <header className="dialog-head">
          <h2>{title}</h2>
          <button className="icon" type="button" onClick={onClose} aria-label="Close"><X /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
