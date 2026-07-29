import type { DutyShift, SalarySettings } from "./duty";
import { DEFAULT_SALARY_SETTINGS } from "./duty";

const SHIFT_STORAGE_KEY = "shiftbook.duty-shifts.v1";
const SALARY_STORAGE_KEY = "shiftbook.salary-settings.v1";

export function loadDutyShifts(): DutyShift[] {
  try {
    const stored = localStorage.getItem(SHIFT_STORAGE_KEY);
    if (!stored) {
      return [];
    }

    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistDutyShifts(shifts: DutyShift[]) {
  localStorage.setItem(SHIFT_STORAGE_KEY, JSON.stringify(shifts));
}

export function loadSalarySettings(): SalarySettings {
  try {
    const stored = localStorage.getItem(SALARY_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_SALARY_SETTINGS;
    }

    const parsed = JSON.parse(stored) as Partial<SalarySettings>;
    const totalSalary = Number(parsed.totalSalary);
    const basicSalary = Number(parsed.basicSalary);
    return {
      totalSalary:
        Number.isFinite(totalSalary) && totalSalary >= 0
          ? totalSalary
          : DEFAULT_SALARY_SETTINGS.totalSalary,
      basicSalary:
        Number.isFinite(basicSalary) && basicSalary >= 0
          ? basicSalary
          : DEFAULT_SALARY_SETTINGS.basicSalary,
      currency: "SAR"
    };
  } catch {
    return DEFAULT_SALARY_SETTINGS;
  }
}

export function persistSalarySettings(settings: SalarySettings) {
  localStorage.setItem(SALARY_STORAGE_KEY, JSON.stringify(settings));
}
