import { roll } from "./NumberTicker";
import { useLayoutEffect, useRef } from "react";
import { CalendarDays, Plus } from "lucide-react";
import {
  dateLabel, dayBlocks, getWeek, isAllDay, monthGrid, monthLabel, shiftLabel,
  shiftTime, WEEKDAYS, type Schedule
} from "../lib/calendar";
import { formatHours, getShiftDefinition, toDateKey, type DutyShift } from "../lib/duty";
import { ShiftIcon } from "./CalendarParts";
import type { useDateCopy } from "./useDateCopy";
import { useTouchRange } from "./useTouchRange";
import { amountText, money, type Currency, type DailyTotal } from "../lib/expenses";

interface Spending {
  days: Map<string, DailyTotal[]>;
  open: (date: string, currency: Currency) => void;
}

function DayExpenses({ date, spending }: { date: string; spending: Spending }) {
  return spending.days.get(date)?.map(({ currency, spent, sent }) => {
    const label = [spent && money(spent, currency) + " spent", sent && money(sent) + " transferred"]
      .filter(Boolean).join(", ");
    const compact = (value: number) => amountText(value).replace(/\.00$/, "");
    return (
      <button className="day-expense" data-currency={currency} key={currency}
        title={label} aria-label={"Expenses on " + date + ": " + label}
        onClick={() => spending.open(date, currency)}>
        <span>{roll(currency)}</span>
        {spent > 0 && <b>{roll(compact(spent))}</b>}
        {sent > 0 && <b>↗ {roll(compact(sent))}</b>}
      </button>
    );
  });
}

interface ViewProps {
  spending: Spending;
  selected: Date;
  now: Date;
  schedule: Schedule;
  onDay: (day: Date) => void;
  onNew: (day: Date, hour?: number) => void;
  onEdit: (shift: DutyShift) => void;
}

function Entry({ shift, onEdit }: Pick<ViewProps, "onEdit"> & { shift: DutyShift }) {
  const { label, shortLabel } = getShiftDefinition(shift.type);
  const text = shiftLabel(shift);
  const extra = shift.type === "ext" || shift.type === "rdot";
  return (
    <button className="entry" data-type={shift.type} onClick={() => onEdit(shift)}
      aria-label={shift.date + " " + text} title={text}>
      <ShiftIcon type={shift.type} size={14} />
      <b>{shortLabel}</b>
      <strong>{extra || shift.type === "off" || shift.type === "toil" ? shortLabel : label.replace(" shift", "")}</strong>
      {!isAllDay(shift) && <time>{extra ? roll(formatHours(shift.hours) + "h") : shift.startTime}</time>}
    </button>
  );
}

export function Month({ selected, now, schedule, onDay, onNew, onEdit, spending, copy }: ViewProps & {
  copy: ReturnType<typeof useDateCopy>
}) {
  const today = toDateKey(now);
  const days = monthGrid(selected);
  const { grid, range } = useTouchRange(copy.pasting, copy.active, copy.copyRange);
  return (
    <div className="month" data-copying={copy.active || !!range || undefined}
      data-selecting={copy.active && !copy.pasting || undefined} onPointerLeave={copy.leave}>
      <header>{WEEKDAYS.map(day => <span key={day}>{day}</span>)}</header>
      <div ref={grid} className="month-weeks" style={{gridTemplateRows: "repeat(" + days.length / 7 + ", minmax(min-content, auto))"}}>
        {days.map(date => {
          const key = toDateKey(date);
          const rows = schedule.get(key) ?? [];
          const preview = copy.targets.get(key);
          const full = dateLabel(date, {dateStyle: "full"});
          return (
            <div className={"day-cell" + (date.getMonth() !== selected.getMonth() ? " outside" : "")}
              key={key} {...copy.cell(key, range ?? undefined)}>
              <button className="cell-add" aria-label={"Add duty on " + full} onClick={() => onNew(date)}>
                <Plus size={15} />
              </button>
              <div className="cell-heading">
                <button className="day-number" aria-current={key === today ? "date" : undefined}
                  aria-label={"View " + full} onClick={() => onDay(date)}>{date.getDate()}</button>
                {rows.length > 2 && <button className="more" aria-label={"See all duties on " + full}
                  onClick={() => onDay(date)}>+{rows.length - 2}</button>}
              </div>
              {rows.slice(0, 2).map(shift => <Entry key={shift.id} shift={shift} onEdit={onEdit} />)}
              {preview && <span className="entry preview-shift" data-type={preview} aria-hidden="true">
                {getShiftDefinition(preview).shortLabel}
              </span>}
              <DayExpenses date={key} spending={spending} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Agenda({ selected, now, schedule, onNew, onDay, onEdit, spending }: ViewProps) {
  const dates = monthGrid(selected).filter(date =>
    date.getMonth() === selected.getMonth() && (schedule.has(toDateKey(date)) || spending.days.has(toDateKey(date))));
  if (!dates.length) return (
    <div className="empty">
      <CalendarDays /><strong>No matching duties in {monthLabel(selected)}</strong>
      <button className="secondary-button" onClick={() => onNew(selected)}><Plus size={16} /> Add duty</button>
    </div>
  );
  return (
    <div className="agenda" key={monthLabel(selected)}>
      {dates.map(date => {
        const key = toDateKey(date);
        return (
          <div className="agenda-date" key={key}>
            <button className="agenda-day" onClick={() => onDay(date)}>
              <span className="day-number" aria-current={key === toDateKey(now) ? "date" : undefined}>{date.getDate()}</span>
              {dateLabel(date, {weekday: "short"})}
            </button>
            <div>
              {schedule.get(key)?.map(entry => (
                <button key={entry.id} className="agenda-item" data-type={entry.type} onClick={() => onEdit(entry)}>
                  <span className="agenda-icon"><ShiftIcon type={entry.type} size={18} /></span>
                  <span>
                    <strong>{getShiftDefinition(entry.type).label}</strong>
                    {entry.notes && <small>{entry.notes}</small>}
                  </span>
                  <time>{shiftTime(entry)}{entry.hours > 0 && <small>{roll(formatHours(entry.hours))}h OT</small>}</time>
                </button>
              ))}
              <DayExpenses date={key} spending={spending} />
            </div>
            <button className="icon" onClick={() => onNew(date)} aria-label={"Add duty on " + key}><Plus /></button>
          </div>
        );
      })}
    </div>
  );
}

const hours = Array.from({length: 24}, (_, h) => h);
const hourHeight = 60;
const percentage = (minutes: number) => minutes / 14.4 + "%";

export function TimeGrid({ selected, now, schedule, onDay, onNew, onEdit, week, spending }: ViewProps & {week: boolean}) {
  const dates = getWeek(selected);
  const columns = (week ? dates : [selected]).map(date => ({
    date, key: toDateKey(date), blocks: dayBlocks(date, schedule),
    allDay: (schedule.get(toDateKey(date)) ?? []).filter(isAllDay)
  }));
  const scroll = useRef<HTMLDivElement>(null);
  const today = toDateKey(now);
  const focus = columns.find(col => col.key === toDateKey(selected));
  const start = focus?.blocks.find(b => b.shift.date === focus.key)?.start ?? focus?.blocks[0]?.start ?? 420;
  const period = columns[0].key;
  useLayoutEffect(() => {
    const el = scroll.current!;
    const target = week ? 6 : Math.max(0, start / 60 - 1);
    el.scrollTop = target * hourHeight;
  }, [week, period, start]);

  return (
    <div className={week ? "time-view week" : "time-view day"}>
      <div className="time-days">
        {dates.map((date, i) => {
          const key = toDateKey(date);
          return (
            <button key={key} aria-pressed={!week && key === toDateKey(selected)}
              aria-label={dateLabel(date, {dateStyle: "full"})} onClick={() => onDay(date)}>
              {WEEKDAYS[i]}
              <span className="day-number" aria-current={key === today ? "date" : undefined}>{date.getDate()}</span>
              {!week && <i className="dots">{schedule.get(key)?.slice(0,3).map(s => <i key={s.id} data-type={s.type} />)}</i>}
            </button>
          );
        })}
      </div>
      <div className="all-day">
        <span>All day</span>
        {columns.map(col => (
          <div key={col.key}>
            {col.allDay.map(shift => <Entry key={shift.id} shift={shift} onEdit={onEdit} />)}
            <DayExpenses date={col.key} spending={spending} />
          </div>
        ))}
      </div>
      <div className="timeline" ref={scroll}>
        <div className="time-rows" style={{height: hourHeight * 24}}>
          <div className="hours">{hours.map(h => <span key={h}>{String(h).padStart(2, "0")}:00</span>)}</div>
          {columns.map(({date, key, blocks}) => (
            <div className="time-column" key={key}>
              {hours.map(hour => <button className="slot" key={hour} onClick={() => onNew(date, hour)}
                aria-label={"Add duty on " + key + " at " + hour + ":00"} />)}
              {blocks.map(({shift, start, end, lane, lanes}) => {
                const def = getShiftDefinition(shift.type);
                return (
                  <div className="booking" key={shift.id}
                    style={{top: percentage(start), height: percentage(end - start),
                      left: (lane * 100 / lanes) + "%", width: (100 / lanes) + "%"}}>
                    <button data-type={shift.type} onClick={() => onEdit(shift)}
                      title={shiftLabel(shift)} aria-label={shiftLabel(shift)}>
                      <strong><ShiftIcon type={shift.type} size={14} />{def.label}</strong>
                      <b>{def.shortLabel}</b>
                      <time>{shiftTime(shift)}</time>
                      {shift.notes && <small>{shift.notes}</small>}
                    </button>
                  </div>
                );
              })}
              {key === today && <div className="now" style={{top: percentage(now.getHours() * 60 + now.getMinutes())}} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
