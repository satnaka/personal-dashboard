import { describe, expect, it } from "vitest";
import { createDefaultDashboardState, normalizeDashboardState } from "./dashboardState";
import {
  calculateOvertime, DEFAULT_SALARY_SETTINGS, generateShiftPattern,
  type DutyShift, type ShiftType
} from "./duty";
import { addToEmptyDates, continuationStart, detectRotation, planContinuation, rangeError } from "./shiftPattern";

const entry = (date: string, type: ShiftType): DutyShift => ({
  id: date + "-" + type, date, type, startTime:"00:00", endTime:"00:00",
  hours: 0, nightEligible: false, notes: "unchanged", source: "manual"
});

describe("Continue Pattern", () => {
  it("reads the end of the seeded calendar across New Year, without restarting on Early", () => {
    const shifts = generateShiftPattern("2026-08-02", "2026-12-31");
    for (const shift of shifts) delete shift.cycleIndex; // Existing accounts predate saved phases.
    const start = continuationStart(shifts, new Date(2026, 11, 3));
    expect(start).toBe("2027-01-01");
    const phase = detectRotation(shifts, start)!;
    expect(phase).toMatchObject({last:"2026-12-31", type:"off", offset:8, estimated:false});
    const next = planContinuation(shifts, start, "2027-01-14", phase.offset);
    expect(next.map(s => s.type)).toEqual([
      ...Array(6).fill("night"), "off", "off", ...Array(6).fill("late")
    ]);
    expect(next[0]).toMatchObject({date:start, startTime:"23:00", endTime:"07:30", nightEligible:true});
    expect(next[8]).toMatchObject({startTime:"15:00", endTime:"23:30", nightEligible:false});
    expect(calculateOvertime(next, DEFAULT_SALARY_SETTINGS, new Date(2027,0,1)).nightCount).toBe(6);
  });

  it("finds every point of an independently dated cycle, including all six OFF positions", () => {
    const history = generateShiftPattern("2028-02-14", "2028-04-15").map(s => entry(s.date, s.type));
    for (let i = 24; i < 48; i++) {
      const recent = history.slice(0, i).reverse();
      const date = history[i].date;
      expect(detectRotation(recent, date)).toMatchObject({offset:i % 24, estimated:false});
    }
  });

  it("counts four nights from a recent manual restart, not older early shifts or future dates", () => {
    const shifts = ["04","02","01","03"].map(d => entry("2027-05-"+d, "night"));
    shifts.push(entry("2027-04-30","early"), entry("2027-05-20","late"));
    const start = "2027-05-05";
    const phase = detectRotation(shifts, start)!;
    expect(phase.estimated).toBe(true);
    expect(planContinuation(shifts, start, "2027-05-09", phase.offset).map(s => s.type))
      .toEqual(["night","night","off","off","late"]);
  });

  it("keeps the phase across leave, overtime, empty days and the leap day", () => {
    const days = generateShiftPattern("2028-02-15","2028-02-26");
    days[9] = entry("2028-02-24", "toil");
    days.push(entry("2028-02-26","ext"),entry("2028-02-27","al"),entry("2028-02-28","sl"));
    expect(continuationStart(days, new Date())).toBe("2028-02-29");
    expect(detectRotation(days, "2028-02-29")).toMatchObject({last:"2028-02-26",offset:14});
    expect(detectRotation(days, "2028-03-02")?.offset).toBe(16);
  });

  it("skips every occupied date without shifting the subsequent pattern", () => {
    const types: ShiftType[] = ["al","sl","toil","ext","rdot","late","off"];
    const kept = types.map((t,i) => entry("2027-01-0"+(i+1),t));
    const extra = entry("2027-01-05","ext");
    extra.id = "shift-pattern-2027-01-08";
    kept.push(extra);
    const before = JSON.stringify(kept);
    const plan = planContinuation(kept, "2027-01-01", "2027-01-09", 8);
    expect(plan.map(s => [s.date,s.type])).toEqual([["2027-01-08","off"],["2027-01-09","late"]]);
    const once = addToEmptyDates(kept, plan);
    expect(JSON.stringify(kept)).toBe(before);
    expect(once.slice(0, kept.length)).toEqual(kept);
    expect(new Set(once.map(s=>s.id)).size).toBe(once.length);
    expect(addToEmptyDates(once, plan)).toEqual(once);
    expect(planContinuation(once, "2027-01-01", "2027-01-09", 8)).toEqual([]);
    const afterChange = addToEmptyDates([...kept,entry("2027-01-08","al")],plan);
    expect(afterChange.filter(s => s.date==="2027-01-08").map(s => s.type)).toEqual(["al"]);
  });

  it("does not guess an unknown phase or allow invalid ranges", () => {
    const off = entry("2027-01-01","off");
    const end = "2027-01-02";
    for (const shifts of [[],[off],[entry(off.date,"sl")],[off,entry(off.date,"night")]]) {
      expect(detectRotation(shifts, end)).toBeNull();
    }
    for (const invalid of ["", "2027-02-29", "2026-12-31", "9999-01-01"]) {
      expect(rangeError(off.date,invalid)).not.toBe("");
      expect(planContinuation([],off.date,invalid,0)).toEqual([]);
    }
  });

  it("remembers a single manually chosen sixth night and both OFF positions after a reload", () => {
    for (const offset of [13, 14, 15]) {
      const state = createDefaultDashboardState("dark");
      state.shifts = planContinuation([], "2027-01-01", "2027-01-01", offset);
      const saved = normalizeDashboardState(JSON.parse(JSON.stringify(state)), "light")!;
      expect(detectRotation(saved.shifts, "2027-01-02")).toMatchObject({ offset: offset + 1, estimated: false });
    }
  });

  it("resumes again after a short extension and a cloud round trip", () => {
    const state = createDefaultDashboardState("dark");
    state.shifts = addToEmptyDates(state.shifts, planContinuation(state.shifts, "2027-01-01", "2027-01-04", 8));
    const saved = normalizeDashboardState(JSON.parse(JSON.stringify(state)), "light")!;
    expect(detectRotation(saved.shifts, "2027-01-05")).toMatchObject({offset:12, estimated:false});
  });
});
