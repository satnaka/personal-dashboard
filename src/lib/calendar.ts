import {
  formatHours, getCalendarDays, getShiftDefinition, isLeaveShiftType,
  toDateKey, type DutyShift
} from "./duty";

export const VIEWS = ["Day", "Week", "Month", "Agenda"] as const;
export type CalendarView = (typeof VIEWS)[number];
export type Schedule = Map<string, DutyShift[]>;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function dateLabel(date: Date, options: Intl.DateTimeFormatOptions) {
  return date.toLocaleDateString("en-US", options);
}

export function monthLabel(date: Date) {
  return dateLabel(date, { month: "long", year: "numeric" });
}

export function addDays(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
}

export function moveDate(date: Date, view: CalendarView, direction: number) {
  if (view === "Day" || view === "Week") {
    return addDays(date, direction * (view === "Week" ? 7 : 1));
  }
  const last = new Date(date.getFullYear(), date.getMonth() + direction + 1, 0);
  last.setDate(Math.min(date.getDate(), last.getDate()));
  return last;
}

export function getWeek(date: Date) {
  const monday = addDays(date, -((date.getDay() + 6) % 7));
  return WEEKDAYS.map((_, i) => addDays(monday, i));
}

export function monthGrid(date: Date) {
  const days = getCalendarDays(date);
  return days[35].getMonth() === date.getMonth() ? days : days.slice(0, 35);
}

export function groupByDate(shifts: DutyShift[]): Schedule {
  const schedule: Schedule = new Map();
  for (const shift of shifts) {
    const entries = schedule.get(shift.date) ?? [];
    entries.push(shift);
    schedule.set(shift.date, entries);
  }
  schedule.forEach(entries => entries.sort((a, b) => a.startTime.localeCompare(b.startTime)));
  return schedule;
}

export function isAllDay(shift: DutyShift) {
  return shift.type === "off" || isLeaveShiftType(shift.type);
}

export function shiftTime(shift: DutyShift) {
  if (isAllDay(shift)) return "All day";
  const nextDay = shift.endTime < shift.startTime ? " (+1)" : "";
  return `${shift.startTime}–${shift.endTime}${nextDay}`;
}

export function overtimeDuration(shift: DutyShift) {
  return shift.type === "ext" || shift.type === "rdot" ? `${formatHours(shift.hours)}h` : null;
}

export function shiftLabel(shift: DutyShift) {
  const { label, shortLabel } = getShiftDefinition(shift.type);
  const duration = overtimeDuration(shift);
  const hours = duration ? `, ${duration}` : "";
  const note = shift.notes ? ` — ${shift.notes}` : "";
  return `${shortLabel} · ${label}, ${shiftTime(shift)}${hours}${note}`;
}

function minutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

export interface TimeBlock {
  shift: DutyShift;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

// Split the drawing at midnight. Both parts edit the original duty.
export function dayBlocks(date: Date, schedule: Schedule) {
  const blocks: TimeBlock[] = [];
  for (const offset of [-1, 0]) {
    const day = schedule.get(toDateKey(addDays(date, offset))) ?? [];
    for (const shift of day) {
      if (isAllDay(shift)) continue;
      const start = minutes(shift.startTime) + offset * 1440;
      let end = minutes(shift.endTime) + offset * 1440;
      if (end < start) end += 1440;
      if (offset === -1 && end <= 0) continue;
      blocks.push({ shift, start: Math.max(0, start), end: Math.min(end, 1440), lane: 0, lanes: 1 });
    }
  }
  blocks.sort((a, b) => a.start - b.start || b.end - a.end);
  // A cluster shares its column count until the last overlapping duty ends.
  let clusterStart = 0;
  let clusterEnd = 0;
  let laneEnds: number[] = [];
  blocks.forEach((block, index) => {
    if (block.start >= clusterEnd) {
      clusterStart = index;
      laneEnds = [];
    }
    const free = laneEnds.findIndex(end => end <= block.start);
    block.lane = free === -1 ? laneEnds.length : free;
    laneEnds[block.lane] = Math.max(block.end, block.start + 30);
    clusterEnd = Math.max(clusterEnd, laneEnds[block.lane]);
    if (free === -1) {
      for (let i = clusterStart; i < index; i++) blocks[i].lanes = laneEnds.length;
    }
    block.lanes = laneEnds.length;
  });
  return blocks;
}
