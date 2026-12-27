import { addDays, groupByDate } from "./calendar";
import { getRosterTimes, isRosterShiftType, parseDateKey, toDateKey, type DutyShift } from "./duty";
import { rangeError } from "./shiftPattern";

export function copyDates(shifts: DutyShift[], from: string, to: string) {
  const [start,end] = [from,to].sort();
  if (rangeError(start,end)) return null;
  const schedule = groupByDate(shifts);
  const first = parseDateKey(start);
  const length = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  // One slot per calendar day, including gaps. Never copy comments or OT hours.
  const slots = Array.from({length}, (_,i) => {
    const rows = schedule.get(toDateKey(addDays(first,i)))?.filter(s => isRosterShiftType(s.type));
    if (!rows || rows.length !== 1 || !isRosterShiftType(rows[0].type)) return null;
    return { type: rows[0].type, cycleIndex: rows[0].cycleIndex };
  });
  return {start, end, slots};
}

export type DateCopy = NonNullable<ReturnType<typeof copyDates>>;

export function pasteDates(shifts: DutyShift[], copy: DateCopy, target: string) {
  const occupied = new Set(shifts.map(s => s.date));
  const first = parseDateKey(target);
  const end = toDateKey(addDays(first, copy.slots.length - 1));
  const entries: DutyShift[] = [];
  let kept = 0;
  if (!rangeError(target, end)) copy.slots.forEach((slot,i) => {
    if (!slot) return;
    const date = toDateKey(addDays(first,i));
    if (occupied.has(date)) {
      kept++;
      return;
    }
    entries.push({
      id: "shift-pattern-" + date, date, ...slot, ...getRosterTimes(slot.type), hours: 0,
      nightEligible: slot.type === "night", notes: "", source: "pattern"
    });
  });
  return { entries, kept, end };
}
