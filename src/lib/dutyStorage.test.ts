import { beforeEach, describe, expect, it } from "vitest";
import type { DutyShift } from "./duty";
import { loadDutyShifts } from "./dutyStorage";

const SHIFT_STORAGE_KEY = "shiftbook.duty-shifts.v1";
const PATTERN_SEED_KEY = "shiftbook.pattern-seed.v1";

function shift(overrides: Partial<DutyShift>): DutyShift {
  return {
    id: crypto.randomUUID(),
    date: "2026-08-02",
    type: "early",
    startTime: "06:00",
    endTime: "14:00",
    hours: 0,
    nightEligible: false,
    notes: "",
    ...overrides
  };
}

describe("stored pattern time migration", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(PATTERN_SEED_KEY, "aug-dec-2026");
  });

  it("updates untouched pattern shifts without changing manual or overtime entries", () => {
    localStorage.setItem(
      SHIFT_STORAGE_KEY,
      JSON.stringify([
        shift({ id: "pattern-e", source: "pattern" }),
        shift({
          id: "pattern-l",
          date: "2026-08-18",
          type: "late",
          startTime: "14:00",
          endTime: "22:00",
          source: "pattern"
        }),
        shift({
          id: "pattern-n",
          date: "2026-08-10",
          type: "night",
          startTime: "22:00",
          endTime: "06:00",
          nightEligible: true,
          source: "pattern"
        }),
        shift({ id: "manual-e", date: "2026-09-01" }),
        shift({
          id: "ext",
          date: "2026-09-02",
          type: "ext",
          startTime: "17:00",
          endTime: "19:00",
          hours: 2
        })
      ])
    );

    const migrated = loadDutyShifts();

    expect(migrated.find(({ id }) => id === "pattern-e")).toMatchObject({
      startTime: "07:00",
      endTime: "15:30"
    });
    expect(migrated.find(({ id }) => id === "pattern-l")).toMatchObject({
      startTime: "15:00",
      endTime: "23:30"
    });
    expect(migrated.find(({ id }) => id === "pattern-n")).toMatchObject({
      startTime: "23:00",
      endTime: "07:30"
    });
    expect(migrated.find(({ id }) => id === "manual-e")).toMatchObject({
      startTime: "06:00",
      endTime: "14:00"
    });
    expect(migrated.find(({ id }) => id === "ext")).toMatchObject({
      startTime: "17:00",
      endTime: "19:00",
      hours: 2
    });
  });
});
