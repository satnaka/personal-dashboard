import { roll } from "./NumberTicker";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { monthLabel } from "../lib/calendar";
import {
  calculateOvertime, formatHours, formatMoney, hasSalary, HOURS_PER_MONTH, NIGHT_DIFFERENTIAL_RATE,
  type DutyShift, type SalarySettings
} from "../lib/duty";
import { Dialog } from "./CalendarParts";
import { periodName } from "./SalaryHistory";
import { OpeningBalanceRow } from "./OpeningBalanceRow";
import { offsetMonth, money } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";

interface Props {
  book: ExpenseBook;
  onSalary: () => void;
  selected: Date;
  salary: SalarySettings;
  shifts: DutyShift[];
  setSalary: (value: SalarySettings) => void;
  onClose: () => void;
}

export function PaySummary({ selected, salary, shifts, setSalary, onClose, book, onSalary }: Props) {
  const [total, setTotal] = useState(hasSalary(salary) ? String(salary.totalSalary) : "");
  const [basic, setBasic] = useState(hasSalary(salary) ? String(salary.basicSalary) : "");
  const draft = { ...salary, totalSalary: Number(total), basicSalary: Number(basic) };
  const canEstimate = total !== "" && basic !== "" && hasSalary(draft);
  const pay = calculateOvertime(shifts, draft, selected);
  const workMonth = offsetMonth(book.month, -1);
  const payment = book.payments.find(p => p.workMonth === workMonth);
  const future = book.month > book.today.slice(0,7);
  const sar = book.sar;

  return (
    <Dialog title="Pay summary" panel onClose={onClose}>
      <form className="pay" onSubmit={e => { e.preventDefault(); setSalary(draft); onClose(); }}>
        <div className="pay-total">
          <span>{monthLabel(selected)} · {future && "Projected "}{roll("SAR")} balance</span>
          <strong>{book.ready ? roll(money(sar.balance)) : "—"}</strong>
          {book.ready ? <>
            <dl>
              <OpeningBalanceRow book={book} account={sar} summary/>
              {sar.adjustment !== 0 && <div><dt>Balance adjustments</dt><dd>{roll(money(sar.adjustment))}</dd></div>}
              <div><dt>{periodName(workMonth)} pay<small>{payment ?
                (payment.automatic ? "Auto · " : "") + (payment.date > book.today ? "Scheduled " : "Received ") + payment.date :
                book.skipped?.some(s=>s.id==="salary:"+workMonth) ? "Skipped" : "Not recorded"}</small></dt>
                <dd>{roll(money(sar.paid))}</dd></div>
              {sar.moneyIn > 0 && <div><dt>Other money in</dt><dd>+ {roll(money(sar.moneyIn))}</dd></div>}
              {sar.saleIncome > 0 && <div><dt>Spot sales</dt><dd>+ {roll(money(sar.saleIncome))}</dd></div>}
              <div><dt>Transfers &amp; fees</dt><dd>− {roll(money(sar.sent + sar.fees))}</dd></div>
              <div><dt>{roll("SAR")} expenses</dt><dd>− {roll(money(sar.spent - sar.invested))}</dd></div>
              {sar.invested > 0 && <div><dt>Investments</dt><dd>− {roll(money(sar.invested))}</dd></div>}
            </dl>
            <button type="button" className="secondary-button salary-link" onClick={() => onSalary()}>Salary history</button>
          </> : <small>{book.error || "Loading balances…"}</small>}
        </div>
        <div className="pay-total estimate">
          <span>Work month · {monthLabel(selected)}</span>
          <strong>{canEstimate ? roll(money(Math.round(pay.totalPayable * 100))) : "—"}</strong>
          <small>{canEstimate
            ? <>Estimate for {periodName(offsetMonth(book.month, 1))}. Salary posts on the 25th unless changed in Salary history.</>
            : "Enter your total and basic salary to see your estimated pay."}</small>
        </div>
        <div className="form-grid">
          <label className="form-field"><span>Total salary ({roll("SAR")})</span>
            <input type="number" min="0" step="0.01" value={total} required onChange={e => setTotal(e.target.value)} />
          </label>
          <label className="form-field"><span>Basic salary ({roll("SAR")})</span>
            <input type="number" min="0" step="0.01" value={basic} required onChange={e => setBasic(e.target.value)} />
          </label>
        </div>
        <dl>
          <div><dt>Extension</dt><dd>{roll(formatHours(pay.extHours))}h</dd></div>
          <div><dt>Rest day overtime</dt><dd>{roll(formatHours(pay.rdotHours))}h</dd></div>
          <div><dt>OT hourly rate</dt><dd>{roll(formatMoney(pay.overtimeRate))}</dd></div>
          <div><dt>Overtime amount</dt><dd>{roll(formatMoney(pay.overtimeAmount))}</dd></div>
          <div><dt>Night differential <small>{roll(pay.nightCount)} × {roll("SAR")} {roll(NIGHT_DIFFERENTIAL_RATE)}</small></dt>
            <dd>{roll(formatMoney(pay.nightDifferential))}</dd></div>
        </dl>
        <details>
          <summary>How is overtime calculated?</summary>
          <p>Hourly rate = total ÷ {HOURS_PER_MONTH} + (basic ÷ {HOURS_PER_MONTH} × 0.5).</p>
          <a href="https://github.com/satnaka/overtime-calc" target="_blank" rel="noreferrer">
            Calculation reference <ExternalLink size={13} />
          </a>
        </details>
        <button className="primary-button">Save salary</button>
      </form>
    </Dialog>
  );
}
