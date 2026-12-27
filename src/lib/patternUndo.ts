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
  patternRedo?: PatternHistory;
}

export function sorted(entries: DutyShift[]) {
  // Replaying a duty appends it to the list; break ties consistently with the roster first.
  return entries.sort((a,b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
    || Number(isRosterShiftType(b.type)) - Number(isRosterShiftType(a.type)) || a.id.localeCompare(b.id));
}

export function fitsCalendar(state: CalendarState) {
  // Leave room for salary, theme and the version in the state API's 900 KB limit.
  return state.shifts.length <= 5000 && new Blob([JSON.stringify(state)]).size <= 899_000;
}

// Evict only the oldest history when the cloud payload would otherwise overflow.
// Callers still check that the roster and newest step fit on their own.
export function fitHistory(state: CalendarState): CalendarState {
  let low = 0, high = Math.max(state.patternUndo?.earlier?.length ?? 0, state.patternRedo?.earlier?.length ?? 0);
  if (!high || fitsCalendar(state)) return state;
  function limit(stack: PatternHistory | undefined, count: number) {
    if (!stack?.earlier || stack.earlier.length <= count) return stack;
    const { earlier, ...latest } = stack;
    return count ? { ...latest, earlier: earlier.slice(0,count) } : latest;
  }
  const keep = (count: number) => ({
    shifts: state.shifts, patternUndo: limit(state.patternUndo,count), patternRedo: limit(state.patternRedo,count)
  });
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (fitsCalendar(keep(mid))) low = mid;
    else high = mid;
  }
  return keep(low);
}

function pushStep(stack: PatternHistory | undefined, step: PatternUndo): PatternHistory {
  if (!stack) return step;
  const { earlier = [], ...head } = stack;
  return { ...step, earlier: [head, ...earlier] };
}

export function recordPattern(current: CalendarState, change: ReturnType<typeof applyPattern>): CalendarState {
  if (!change.patternUndo.applied.length) return current;
  // Only a successful new pattern starts a new branch and clears Redo.
  return fitHistory({
    shifts: change.shifts,
    patternUndo: pushStep(current.patternUndo, change.patternUndo)
  });
}

export type Direction = "undo" | "redo";

export function planHistory(calendar: CalendarState, direction: Direction) {
  const undoing = direction === "undo";
  const stack = undoing ? calendar.patternUndo : calendar.patternRedo;
  if (!stack) return null;
  const plan = undoing ? planUndo(calendar.shifts, stack) : planRedo(calendar.shifts, stack);
  const [next, ...earlier] = stack.earlier ?? [];
  const rest = next && earlier.length ? { ...next, earlier } : next;
  const dates = new Set(plan.dates);
  let opposite = undoing ? calendar.patternRedo : calendar.patternUndo;
  // Skipped dates must never reappear through the opposite action.
  if (dates.size) opposite = pushStep(opposite, {
    mode: stack.mode,
    applied: stack.applied.filter(([date]) => dates.has(date)),
    previous: stack.previous.filter(s => dates.has(s.date))
  });
  const state = fitHistory({
    shifts: dates.size ? plan.shifts : calendar.shifts,
    patternUndo: undoing ? rest : opposite,
    patternRedo: undoing ? opposite : rest
  });
  return { ...plan, state, mode: stack.mode, remaining: stack.earlier?.length ?? 0 };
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

// A restart can replace a roster, but only if it is still exactly as Undo left it.
function sameShift(a: DutyShift, b: DutyShift) {
  return a.id === b.id && a.date === b.date && a.type === b.type && a.source === b.source &&
    a.cycleIndex === b.cycleIndex && a.startTime === b.startTime && a.endTime === b.endTime &&
    a.hours === b.hours && a.nightEligible === b.nightEligible && a.notes === b.notes;
}

function planRedo(current: DutyShift[], step: PatternUndo) {
  const byDate = groupByDate(current);
  const byId = new Map(current.map(s => [s.id, s]));
  const before = groupByDate(step.previous);
  const additions: DutyShift[] = [];
  for (const [date, id, phase] of step.applied) {
    const rows = byDate.get(date) ?? [];
    if (step.mode !== "paste" && rows.length) continue;
    const originals = before.get(date) ?? [];
    const roster = rows.filter(s => isRosterShiftType(s.type));
    if (originals.length !== roster.length ||
        !originals.every(s => roster.some(row => sameShift(row,s)))) continue;
    const collision = byId.get(id);
    if (collision && !roster.includes(collision)) continue;
    const type = typeof phase === "number" ? SHIFT_PATTERN_CYCLE[phase] : phase;
    additions.push({
      date, id, type, source:"pattern", cycleIndex: typeof phase === "number" ? phase : undefined,
      ...getRosterTimes(type), hours:0, nightEligible:type === "night", notes:""
    });
  }
  const { shifts, patternUndo } = applyPattern(current, additions, step.mode);
  const dates = patternUndo.applied.map(([date]) => date);
  return { shifts, dates, restored:patternUndo.previous.length, skipped:step.applied.length - dates.length };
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
