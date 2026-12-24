import { describe, expect, it } from "vitest";
import { dayBlocks, groupByDate, monthGrid, moveDate } from "./calendar";
import { generateShiftPattern, parseDateKey, toDateKey } from "./duty";

const d = parseDateKey;
describe("calendar layout", () => {
  it("shows five or six complete Monday-first weeks and clamps short months", () => {
    expect(monthGrid(d("2026-08-03"))).toHaveLength(42);
    expect(monthGrid(d("2026-12-03"))).toHaveLength(35);
    expect(toDateKey(moveDate(d("2026-01-31"), "Month", 1))).toBe("2026-02-28");
    expect(toDateKey(moveDate(d("2026-12-28"), "Week", 1))).toBe("2027-01-04");
  });
  it("splits night duty visually and puts overlapping shifts in separate lanes", () => {
    const night = generateShiftPattern("2026-08-02", "2026-08-10").at(-1)!;
    const schedule = groupByDate([night, {...night, id:"2", date:"2026-08-11", type:"ext", startTime:"07:00", endTime:"09:00"}]);
    expect(dayBlocks(d("2026-08-10"), schedule)[0]).toMatchObject({start:1380,end:1440,shift:night});
    expect(dayBlocks(d("2026-08-11"), schedule)).toMatchObject([
      {start:0,end:450,shift:night,lanes:2,lane:0}, {start:420,end:540,lanes:2,lane:1}
    ]);
  });
});
