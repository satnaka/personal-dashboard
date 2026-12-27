import { addDays } from "./calendar";
import {
  generateShiftPattern, isRosterShiftType, parseDateKey, SHIFT_PATTERN_CYCLE as cycle,
  toDateKey, type DutyShift, type RosterShiftType
} from "./duty";

// Compare civil dates, not elapsed local hours (which can cross a DST change).
function day(key: string) {
  return Date.parse(key) / 86_400_000;
}

function valid(key: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && toDateKey(parseDateKey(key)) === key;
}

export function continuationStart(shifts: DutyShift[], fallback: Date) {
  let last = "";
  const occupied = new Set<string>();
  for (const {date, type} of shifts) {
    occupied.add(date);
    if (date > last && isRosterShiftType(type) && valid(date)) last = date;
  }
  if (!last) return toDateKey(fallback);
  let next = addDays(parseDateKey(last), 1);
  while (occupied.has(toDateKey(next))) next = addDays(next, 1);
  return toDateKey(next);
}

export function detectRotation(shifts: DutyShift[], start: string) {
  if (!valid(start)) return null;
  const roster = new Map<string, { type: RosterShiftType; cycleIndex?: number } | null>();
  for (const { date, type, cycleIndex } of shifts) {
    if (date >= start || !isRosterShiftType(type) || !valid(date)) continue;
    // Two different roster entries on a day are not a reliable anchor.
    const previous = roster.get(date);
    if (previous === null || (previous && previous.type !== type)) roster.set(date, null);
    else roster.set(date, { type, cycleIndex: cycleIndex ?? previous?.cycleIndex });
  }
  const dates = [...roster.keys()].sort().reverse();
  const last = dates[0];
  const type = roster.get(last)?.type;
  if (!type) return null;

  // Match possible positions of the last roster day, newest evidence first.
  // Gaps, overtime and leave advance the clock but never vote for a phase.
  let positions = cycle.map((_, i) => i);
  for (const date of dates) {
    const observed = roster.get(date);
    if (!observed) continue;
    const back = (day(last) - day(date)) % cycle.length;
    // New entries remember the exact phase, even after adding just one day.
    const index = observed.cycleIndex;
    const matches = positions.filter(i => {
      const phase = (i + cycle.length - back) % cycle.length;
      return index !== undefined && cycle[index] === observed.type
        ? phase === index : cycle[phase] === observed.type;
    });
    if (!matches.length) break; // An older, different rotation must not override a recent restart.
    positions = matches;
    if (positions.length === 1) break;
  }

  // OFF occurs in three different blocks; never guess which one follows a day off.
  if (type === "off" && positions.length !== 1) return null;
  // For a partial work block assume its first observed shift was day one.
  const offset = (positions[0] + day(start) - day(last)) % cycle.length;
  return { last, type, offset, estimated: positions.length > 1 };
}

export function rangeError(start: string, end: string) {
  if (!valid(start) || !valid(end)) return "Choose a start and end date.";
  if (end < start) return "The end date must be on or after the start date.";
  if (day(end) - day(start) >= 5000) return "Choose a shorter range (up to 5,000 days).";
  return "";
}

export function planContinuation(shifts: DutyShift[], start: string, end: string, offset: number) {
  if (rangeError(start, end) || !cycle[offset]) return [];
  const occupied = new Set(shifts.map(s => s.date));
  return generateShiftPattern(start, end, offset).filter(s => !occupied.has(s.date));
}

// Recheck dates at commit time, including entries hidden by calendar filters.
export function addToEmptyDates(current: DutyShift[], additions: DutyShift[], allowExtras = false) {
  const dates = new Set(current.filter(s => !allowExtras || isRosterShiftType(s.type)).map(s => s.date));
  const ids = new Set(current.map(shift => shift.id));
  const next = [...current];
  for (const entry of additions) {
    if (dates.has(entry.date)) continue;
    // A duty moved to another date can still have its original pattern ID.
    let id = entry.id;
    for (let n = 1; ids.has(id); n++) id = entry.id + "-" + n;
    next.push({ ...entry, id });
    dates.add(entry.date);
    ids.add(id);
  }
  return next;
}
