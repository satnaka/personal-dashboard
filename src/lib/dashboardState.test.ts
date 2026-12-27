import { describe, expect, it } from "vitest";
import { createDefaultDashboardState, normalizeDashboardState } from "./dashboardState";
import { generateShiftPattern } from "./duty";
import { automaticPay, payEstimate } from "./payroll";

describe("cloud dashboard state", () => {
  it("starts a new account empty and keeps it empty on reload", () => {
    const state = createDefaultDashboardState("dark");
    expect(state).toEqual({
      version:1, theme:"dark", shifts:[], salary:{totalSalary:0,basicSalary:0,currency:"SAR"}
    });
    expect(normalizeDashboardState(JSON.parse(JSON.stringify(state)), "light")).toEqual(state);
    expect(normalizeDashboardState({ shifts: [] }, "dark")?.salary).toEqual(state.salary);
    expect(automaticPay(["2026-11","2026-12"],state.shifts,state.salary)).toEqual([]);
  });

  it("does not project salary for nights until the user sets their pay", () => {
    const {salary} = createDefaultDashboardState("light");
    const nights = generateShiftPattern("2026-11-01", "2026-11-03", 8);
    expect(payEstimate("2026-11", nights, salary)).toEqual({base:0,night:0,overtime:0});
    expect(automaticPay(["2026-11"], nights, salary)).toEqual([]);
    expect(automaticPay(["2026-11"], nights, {...salary,totalSalary:5000,basicSalary:3000})[0])
      .toMatchObject({date:"2026-12-25",base:500000,night:13500,amount:513500});
  });

  it("preserves an existing roster and its salary, even when they match the old defaults", () => {
    const salary = { totalSalary:12000, basicSalary:8000, currency:"SAR" };
    const shifts = generateShiftPattern("2026-08-02", "2026-12-31");
    const state = normalizeDashboardState({version:1, theme:"dark", salary, shifts}, "light")!;
    expect(state.salary).toEqual(salary);
    expect(state.shifts).toHaveLength(shifts.length);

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
