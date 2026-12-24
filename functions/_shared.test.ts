import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashSessionToken,
  isDashboardPayload
} from "./_shared";

describe("cloud account security", () => {
  it("creates opaque sessions and hashes them before storage", async () => {
    const first = createSessionToken();
    const second = createSessionToken();

    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThan(40);
    await expect(hashSessionToken(first)).resolves.not.toBe(first);
  });
});

describe("dashboard payload validation", () => {
  it("accepts the dashboard state shape and rejects malformed data", () => {
    expect(
      isDashboardPayload({
        version: 1,
        theme: "dark",
        salary: { totalSalary: 12000, basicSalary: 8000, currency: "SAR" },
        shifts: [
          {
            id: "shift-1",
            date: "2026-08-02",
            type: "early",
            startTime: "07:00",
            endTime: "15:30",
            notes: ""
          }
        ]
      })
    ).toBe(true);
    expect(isDashboardPayload({ version: 1, theme: "dark", salary: {}, shifts: [] })).toBe(
      false
    );
  });
});
