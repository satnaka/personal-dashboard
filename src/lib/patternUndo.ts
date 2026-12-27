import { groupByDate } from "./calendar";
import {
  generateShiftPattern, getRosterTimes, isRosterShiftType, SHIFT_PATTERN_CYCLE, type DutyShift, type RosterShiftType
} from "./duty";
import { addToEmptyDates } from "./shiftPattern";

// Each step records only affected duties, never a snapshot of salary or other dates.
export interface PatternUndo {
  mode: "continue" | "paste" | "copy";
  applied: [date: string, id: string, phase: number | RosterShiftType][];
  previous: DutyShift[];
}

// Keep the original single-step format at the top. Older steps are flat, newest first.
export interface PatternHistory extends PatternUndo {
  earlier?: PatternUndo[];
}

export interface CalendarState {
  shifts: DutyShift[];
  patternUndo?: PatternHistory;
}

export function sorted(entries: DutyShift[]) {
  return entries.sort((a,b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

export function fitsCalendar(state: CalendarState) {
  // Leave room for salary, theme and the version in the state API's 900 KB limit.
  return state.shifts.length <= 5000 && new Blob([JSON.stringify(state)]).size <= 899_000;
}

// Evict only the oldest history when the cloud payload would otherwise overflow.
// Callers still check that the roster and newest step fit on their own.
export function fitHistory(state: CalendarState): CalendarState {
  if (!state.patternUndo?.earlier?.length || fitsCalendar(state)) return state;
  const { earlier, ...latest } = state.patternUndo;
  const keep = (count: number) => ({
    shifts: state.shifts, patternUndo: count ? { ...latest, earlier: earlier.slice(0,count) } : latest
  });
  let low = 0, high = earlier.length;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (fitsCalendar(keep(mid))) low = mid;
    else high = mid;
  }
  return keep(low);
}

export function recordPattern(current: CalendarState, change: ReturnType<typeof applyPattern>): CalendarState {
  if (!change.patternUndo.applied.length) return current;
  if (!current.patternUndo) return change;
  const { earlier = [], ...previous } = current.patternUndo;
  return fitHistory({
    shifts: change.shifts,
    patternUndo: { ...change.patternUndo, earlier: [previous, ...earlier] }
  });
}

export function undoLatest(shifts: DutyShift[], history: PatternHistory) {
  const plan = planUndo(shifts, history);
  const [next, ...earlier] = history.earlier ?? [];
  const state = fitHistory({
    shifts: plan.dates.length ? plan.shifts : shifts,
    patternUndo: next && earlier.length ? { ...next, earlier } : next
  });
  return { ...plan, state };
}

export function applyPattern(current: DutyShift[], additions: DutyShift[], mode: PatternUndo["mode"]) {
  const dates = new Set(additions.map(s => s.date));
  const previous: DutyShift[] = [];
  const keep: DutyShift[] = [];
  for (const entry of current) {
    if (mode === "paste" && dates.has(entry.date) && isRosterShiftType(entry.type)) previous.push(entry);
    else keep.push(entry);
  }
  // Paste can coexist with leave or OT. Continue only targets wholly empty dates.
  const combined = addToEmptyDates(keep, additions, mode === "paste");
  const applied: PatternUndo["applied"] = combined.slice(keep.length)
    .map(s => [s.date, s.id, s.cycleIndex ?? s.type as RosterShiftType]);
  return { shifts: sorted(combined), patternUndo: { mode, applied, previous } };
}

export function planPaste(current: DutyShift[], start: string, end: string) {
  return applyPattern(current, generateShiftPattern(start, end), "paste");
}

export function planUndo(current: DutyShift[], undo: PatternUndo) {
  const byDate = groupByDate(current);
  const byId = new Map(current.map(s => [s.id, s]));
  const before = groupByDate(undo.previous);
  const remove = new Set<DutyShift>();
  const restore: DutyShift[] = [];
  const dates: string[] = [];
  for (const [date, id, phase] of undo.applied) {
    const entry = byId.get(id);
    const index = typeof phase === "number" ? phase : undefined;
    const type = typeof phase === "number" ? SHIFT_PATTERN_CYCLE[phase] : phase;
    if (!entry || entry.date !== date || entry.source !== "pattern" ||
        entry.type !== type || entry.cycleIndex !== index) continue;
    const times = getRosterTimes(type);
    if (entry.startTime !== times.startTime || entry.endTime !== times.endTime ||
        entry.notes || entry.hours !== 0 || entry.nightEligible !== (type === "night")) continue;
    const originals = before.get(date) ?? [];
    // Never restore over a later duty or reuse an ID that has since moved.
    if (originals.length && byDate.get(date)?.some(s => s !== entry && isRosterShiftType(s.type))) continue;
    if (originals.some(s => byId.has(s.id) && byId.get(s.id) !== entry)) continue;
    remove.add(entry);
    restore.push(...originals);
    dates.push(date);
  }
  return {
    shifts: sorted([...current.filter(s => !remove.has(s)), ...restore]),
    dates, restored: restore.length, skipped: undo.applied.length - dates.length
  };
}
