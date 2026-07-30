import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  hashSessionToken,
  isDashboardPayload,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  verifyPassword
} from "./_shared";

describe("cloud account security", () => {
  it("derives password hashes with a salt and verifies the original password", async () => {
    const credentials = await hashPassword("a-long-test-password");

    await expect(
      verifyPassword("a-long-test-password", credentials.salt, credentials.hash)
    ).resolves.toBe(true);
    await expect(
      verifyPassword("wrong-password", credentials.salt, credentials.hash)
    ).resolves.toBe(false);
  });

  it("normalizes account names and validates account inputs", () => {
    expect(normalizeUsername("  Wan.Mohd ")).toBe("wan.mohd");
    expect(isValidUsername("wan.mohd")).toBe(true);
    expect(isValidUsername("no spaces")).toBe(false);
    expect(isValidPassword("ten-chars!")).toBe(true);
    expect(isValidPassword("too-short")).toBe(false);
  });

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
