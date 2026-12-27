import { describe, expect, it } from "vitest";
import { copyDates, pasteDates } from "./copyDates";
import { createDefaultDashboardState, normalizeDashboardState } from "./dashboardState";
import { generateShiftPattern, isLeaveShiftType, type DutyShift } from "./duty";
import { applyPattern, planPaste, planUndo, sorted } from "./patternUndo";

const night = generateShiftPattern("2027-01-01","2027-01-06",8);
const duty = (date: string, type: DutyShift["type"]): DutyShift => ({
  ...night[0], date, id: date + type, type, source:"manual", cycleIndex:undefined,
  notes:"personal", hours:type === "ext" || type === "rdot" ? 2 : 0, nightEligible:false,
  ...(isLeaveShiftType(type) && {startTime:"00:00",endTime:"00:00"})
});

describe("copy dates and undo", () => {
  it("copies in chronological order, preserving holes and skipping occupied dates without sliding", () => {
    const source = [duty("2028-02-26","early"), duty("2028-02-26","rdot"), duty("2028-02-27","sl"),
      duty("2028-02-28","night"),duty("2028-02-29","ext"),duty("2028-03-02","off"),
      duty("2028-03-03","late"),duty("2028-03-04","toil"),duty("2028-03-05","al")];
    const copy = copyDates(source, "2028-03-05", "2028-02-26")!;
    expect(copy.slots.map(s=>s?.type ?? "-")).toEqual(["early","-","night","-","-","off","late","-","-"]);
    const occupied = [duty("2028-12-31","ext"),duty("2029-01-03","al")];
    const {entries, end, kept} = pasteDates(occupied,copy,"2028-12-29");
    expect(end).toBe("2029-01-06");
    expect(kept).toBe(2);
    expect(entries.map(s=>[s.date,s.type,s.hours,s.notes])).toEqual([
      ["2028-12-29","early",0,""],["2029-01-04","late",0,""]
    ]);
    expect(pasteDates(source,copy,copy.start).entries).toEqual([]);
    const state = applyPattern(occupied,entries,"copy");
    const saved = normalizeDashboardState(JSON.parse(JSON.stringify({...createDefaultDashboardState("light"),...state})),"light")!;
    expect(planUndo(saved.shifts,saved.patternUndo!).shifts).toEqual(occupied);
  });

  it("undoes only untouched generated nights after edits, a deletion and a move", () => {
    const { shifts, patternUndo } = applyPattern([],night,"continue");
    const ot = duty("2027-01-02","rdot");
    const updated = {...shifts[0],source:"manual" as const,notes:"edited"};
    const moved = {...shifts[2],date:"2027-02-03"};
    const next = planUndo([updated,ot,shifts[1],moved,...shifts.slice(4)],patternUndo);
    expect(next.skipped).toBe(3);
    expect(next.dates).toEqual(["2027-01-02","2027-01-05","2027-01-06"]);
    expect(next.shifts).toEqual([updated,ot,moved]);
  });

  it("restores replaced shifts, notes and IDs while preserving leave and later overtime", () => {
    const before = [duty("2027-01-02","late"),duty("2027-01-03","sl"),night[3]];
    const {shifts,patternUndo} = planPaste(before,"2027-01-01","2027-01-05");
    const extra = {...duty("2027-01-04","ext"),startTime:"15:30",endTime:"17:30"};
    const next = planUndo([...shifts,extra],patternUndo);
    expect(next.shifts).toEqual(sorted([...before,extra]));
    expect(next.restored).toBe(2);
    expect(next.skipped).toBe(0);
  });
});
