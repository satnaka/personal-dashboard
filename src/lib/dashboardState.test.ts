import { describe, expect, it } from "vitest";
import { createDefaultDashboardState, normalizeDashboardState } from "./dashboardState";

describe("cloud dashboard state", () => {
  it("creates the requested roster with current duty times", () => {
    const state = createDefaultDashboardState("dark");

    expect(state.shifts.find(({ date }) => date === "2026-08-02")).toMatchObject({
      type: "early",
      startTime: "07:00",
      endTime: "15:30"
    });
    expect(state.shifts.find(({ date }) => date === "2026-08-10")).toMatchObject({
      type: "night",
      startTime: "23:00",
      endTime: "07:30"
    });
    expect(state.shifts.find(({ date }) => date === "2026-08-18")).toMatchObject({
      type: "late",
      startTime: "15:00",
      endTime: "23:30"
    });
  });

  it("normalizes imported pattern shifts while preserving manual entries", () => {
    const state = normalizeDashboardState(
      {
        version: 1,
        theme: "light",
        salary: { totalSalary: 12000, basicSalary: 8000 },
        shifts: [
          {
            id: "pattern",
            date: "2026-08-02",
            type: "early",
            startTime: "06:00",
            endTime: "14:00",
            hours: 0,
            nightEligible: false,
            notes: "",
            source: "pattern"
          },
          {
            id: "manual",
            date: "2026-08-03",
            type: "early",
            startTime: "08:00",
            endTime: "16:00",
            hours: 0,
            nightEligible: false,
            notes: ""
          }
        ]
      },
      "dark"
    );

    expect(state?.shifts.find(({ id }) => id === "pattern")).toMatchObject({
      startTime: "07:00",
      endTime: "15:30"
    });
    expect(state?.shifts.find(({ id }) => id === "manual")).toMatchObject({
      startTime: "08:00",
      endTime: "16:00"
    });
  });

  it("accepts leave entries and strips pay-affecting fields", () => {
    const state = normalizeDashboardState(
      {
        version: 1,
        theme: "light",
        salary: { totalSalary: 12000, basicSalary: 8000 },
        shifts: [
          {
            id: "leave",
            date: "2026-08-12",
            type: "toil",
            startTime: "23:00",
            endTime: "07:30",
            hours: 8,
            nightEligible: true,
            notes: "Time owed"
          }
        ]
      },
      "dark"
    );

    expect(state?.shifts[0]).toMatchObject({
      type: "toil",
      startTime: "00:00",
      endTime: "00:00",
      hours: 0,
      nightEligible: false
    });
  });
});
