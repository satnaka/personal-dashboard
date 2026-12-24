import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { monthLabel } from "../lib/calendar";
import {
  calculateOvertime, formatHours, formatMoney, HOURS_PER_MONTH, NIGHT_DIFFERENTIAL_RATE,
  type DutyShift, type SalarySettings
} from "../lib/duty";
import { Dialog } from "./CalendarParts";
import { afterTransfers, money } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";

interface Props {
  book: ExpenseBook;
  selected: Date;
  salary: SalarySettings;
  shifts: DutyShift[];
  setSalary: (value: SalarySettings) => void;
  onClose: () => void;
}

export function PaySummary({ selected, salary, shifts, setSalary, onClose, book }: Props) {
  const [total, setTotal] = useState(String(salary.totalSalary));
  const [basic, setBasic] = useState(String(salary.basicSalary));
  const draft = { ...salary, totalSalary: Number(total), basicSalary: Number(basic) };
  const pay = calculateOvertime(shifts, draft, selected);
  const net = afterTransfers(pay.totalPayable, book.sar);

  return (
    <Dialog title="Pay summary" panel onClose={onClose}>
      <form className="pay" onSubmit={e => { e.preventDefault(); setSalary(draft); onClose(); }}>
        <div className="pay-total">
          <span>{monthLabel(selected)} · Pay after transfers</span>
          <strong>{book.ready ? money(net) : "—"}</strong>
          {book.ready ? <small>Estimated pay less transfers and fees</small>
            : <small>{book.error || "Loading transfers…"}</small>}
          <dl>
            <div><dt>Estimated pay <small>Salary + OT + night differential</small></dt>
              <dd>{money(Math.round(pay.totalPayable * 100))}</dd></div>
            {book.ready && <>
              <div><dt>Transfers sent</dt><dd>− {money(book.sar.sent)}</dd></div>
              <div><dt>Transfer fees</dt><dd>− {money(book.sar.fees)}</dd></div>
              <div><dt>SAR expenses</dt><dd>− {money(book.sar.spent)}</dd></div>
              <div><dt>Left after expenses</dt><dd>{money(net - book.sar.spent)}</dd></div>
            </>}
          </dl>
        </div>
        <div className="form-grid">
          <label className="form-field">Total salary (SAR)
            <input type="number" min="0" step="0.01" value={total} required onChange={e => setTotal(e.target.value)} />
          </label>
          <label className="form-field">Basic salary (SAR)
            <input type="number" min="0" step="0.01" value={basic} required onChange={e => setBasic(e.target.value)} />
          </label>
        </div>
        <dl>
          <div><dt>Extension</dt><dd>{formatHours(pay.extHours)}h</dd></div>
          <div><dt>Rest day overtime</dt><dd>{formatHours(pay.rdotHours)}h</dd></div>
          <div><dt>OT hourly rate</dt><dd>{formatMoney(pay.overtimeRate)}</dd></div>
          <div><dt>Overtime amount</dt><dd>{formatMoney(pay.overtimeAmount)}</dd></div>
          <div><dt>Night differential <small>{pay.nightCount} × SAR {NIGHT_DIFFERENTIAL_RATE}</small></dt>
            <dd>{formatMoney(pay.nightDifferential)}</dd></div>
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
