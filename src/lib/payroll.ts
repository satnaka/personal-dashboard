import { calculateOvertime, hasSalary, parseDateKey, type DutyShift, type SalarySettings } from "./duty";
import { offsetMonth, validFunding, validMonth, type SalaryPayment } from "./expenses";

// This is the first *payment* month of the rollout, not the work month.
// Never add prior payroll to existing opening balances or pre-account months.
export const firstPayroll = "2026-12";
export function payrollStart(created:string) {
  const month = created.slice(0,7);
  return validMonth(month) && month > firstPayroll ? month : firstPayroll;
}

export function payEstimate(workMonth:string, shifts:DutyShift[], salary:SalarySettings) {
  if (!hasSalary(salary)) return {base:0, night:0, overtime:0};
  const pay = calculateOvertime(shifts,salary,parseDateKey(workMonth+"-01"));
  const base = Math.round(salary.totalSalary * 100);
  const night = Math.round(pay.nightDifferential * 100);
  return {base, night, overtime:Math.round(pay.totalPayable * 100) - base - night};
}

// A manual payment, an already posted snapshot and an explicit skip all occupy
// the same work-month key. Projections use revision zero until actually stored.
export function pendingMonths(first:string, through:string, taken:Set<string>) {
  const months:string[] = [];
  if (!validMonth(first) || first < firstPayroll || through < first+"-25") return months;
  const last = through.slice(0,7);
  if (!validMonth(last)) return months;
  for (let month=first; month+"-25"<=through; month=offsetMonth(month,1)) {
    const workMonth = offsetMonth(month,-1);
    if (!taken.has("salary:"+workMonth)) months.push(workMonth);
    if (month===last) break;
  }
  return months;
}

export function automaticPay(months:string[], shifts:DutyShift[], salary:SalarySettings) {
  // A night shift alone must not post a partial paycheck before salary setup.
  if (!hasSalary(salary)) return [];
  return months.map((workMonth):SalaryPayment=>{
    const parts = payEstimate(workMonth,shifts,salary);
    return {
      kind:"salary", currency:"SAR", workMonth, id:"salary:"+workMonth, revision:0, automatic:true,
      date:offsetMonth(workMonth,1)+"-25", amount:parts.base+parts.night+parts.overtime, ...parts
    };
  }).filter(validFunding);
}
