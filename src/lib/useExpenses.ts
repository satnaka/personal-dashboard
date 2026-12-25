import { useCallback, useEffect, useMemo, useState } from "react";
import type { DutyShift, SalarySettings } from "./duty";
import { automaticPay, pendingMonths } from "./payroll";
import { CURRENCIES, calendarTotals, statements, type Account, type Adjustment, type Change, type Trade, type Ledger, type LedgerEntry, type SalaryPayment, type OpeningBalance } from "./expenses";

async function request<T>(username: string, month: string, change: Change | {action:"sync-payroll";offset:number}): Promise<T> {
  const res = await fetch("/api/expenses?month=" + month, {
    method: "POST",
    credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Dashboard-User": username },
    body: JSON.stringify(change)
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Expenses unavailable. Please retry.");
  return result;
}

export function useExpenses(username: string, month: string, today: string, shifts:DutyShift[], salary:SalarySettings) {
  const [ledger, setLedger] = useState<(Ledger & { key: string }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [receipt, setReceipt] = useState<LedgerEntry | null>(null);
  useEffect(() => {
    if (!receipt) return;
    const timer = window.setTimeout(() => setReceipt(null), 2900);
    return () => window.clearTimeout(timer);
  }, [receipt]);
  const [refresh, setRefresh] = useState(0);
  const key = username + ":" + month;
  const reload = useCallback(() => setRefresh(count => count + 1), []);
  const data = ledger?.key === key ? ledger : null;

  useEffect(() => {
    let active = true;
    setError("");
    setLedger(null);
    request<Ledger>(username, month, {action:"sync-payroll",offset:new Date().getTimezoneOffset()}).then(book => {
      if (active) setLedger({ ...book, key });
    }).catch(err => {
      if (active) setError(err.message || "Could not load expenses.");
    });
    return () => { active = false; };
  }, [key, username, month, refresh, today]);

  async function commit(change: Change, afterSave?: () => Promise<void>) {
    if (!data || busy) throw new Error("Please wait for expenses to load.");
    setBusy(true);
    setError("");
    try {
      const result = await request<{entry?: LedgerEntry; adjustment?: Adjustment}>(username, month, change);
      // Finish the confirmation inside the native modal before showing the receipt behind it.
      if (afterSave) await afterSave();
      if (result.adjustment) setReceipt(result.adjustment);
      if (change.action === "save" && change.entry.revision === 0 && result.entry &&
          "date" in result.entry) setReceipt(result.entry);
      setLedger(current => {
        if (!current || current.key !== key) return current;
        if (change.action === "visibility") return { ...current, visible: change.visible };
        const id = change.action === "save" ? change.entry.id : change.id;
        const saved = result.entry;
        if (saved?.kind === "investment-settings") return { ...current, settings: saved };
        if (saved?.kind === "currency-settings") return { ...current, view:saved };
        const ids = current.order ?? current.entries.map(e => e.id);
        if (saved?.kind === "carry") {
          const carry = [saved,...(current.carry ?? []).filter(rule=>rule.id!==id)];
          const extra = result.adjustment;
          return extra ? {...current,carry,funds:[extra,...(current.funds ?? [])],order:[extra.id,...ids]}
            : {...current,carry};
        }
        const order = !saved ? ids.filter(key => key !== id) : ids.includes(id) ? ids : [id,...ids];
        if (id.includes(":")) {
          const funds = (current.funds ?? []).filter(entry => entry.id !== id);
          const skipped = (current.skipped ?? []).filter(entry => entry.id !== id);
          if (saved?.kind === "salary-skip") skipped.push(saved);
          if (saved?.kind === "salary" || saved?.kind === "opening" || saved?.kind === "adjustment") funds.unshift(saved);
          return { ...current, funds, skipped, order };
        }
        const entries = current.entries.filter(entry => entry.id !== id);
        if (saved?.kind === "expense" || saved?.kind === "sale" || saved?.kind === "transfer" || saved?.kind === "credit") {
          const index = current.entries.findIndex(entry => entry.id === id);
          entries.splice(Math.max(0, index), 0, saved);
        }
        return { ...current, entries, order };
      });
    } finally {
      setBusy(false);
    }
  }

  function saveOpening(account: Account, opening: number | "previous" | "off", adjustment?: Adjustment) {
    const {currency,rule} = account;
    return commit({action:"save", entry:{
      kind:"carry", id:"carry:"+currency+":"+month, month, currency, revision:rule?.revision ?? 0,
      includePrevious:opening === "previous", manualOpening:typeof opening === "number" ? opening : undefined
    }, adjustment});
  }

  function toggle() {
    if (!data) return;
    commit({ action: "visibility", visible: !data.visible })
      .catch(err => setError(err.message || "Could not update calendar."));
  }

  // Only future paydays are provisional. Posted salaries are immutable snapshots
  // until manually edited; the statement cutoff excludes scheduled cash.
  const ledgerWithPay = useMemo(() => {
    if (!data?.payrollStart) return data;
    const current = today.slice(0,7);
    const first = current < data.payrollStart ? data.payrollStart : current;
    const taken = new Set([...(data.funds ?? []),...(data.skipped ?? [])].map(e=>e.id));
    const months = pendingMonths(first,(month>current?month:current)+"-31",taken);
    const future = automaticPay(months,shifts,salary).filter(p=>p.date>today);
    return {...data,funds:[...(data.funds ?? []),...future]};
  },[data,month,today,shifts,salary]);
  const accounts = useMemo(() => statements(ledgerWithPay ?? { entries: [], visible: true }, month, today), [ledgerWithPay, month, today]);
  const payments = (ledgerWithPay?.funds ?? []).filter((e): e is SalaryPayment => e.kind === "salary")
    .sort((a,b) => b.date.localeCompare(a.date));
  function removePayment(payment:SalaryPayment) {
    const {id,revision,date} = payment;
    return data?.payrollStart && date.slice(0,7)>=data.payrollStart
      ? commit({action:"save",entry:{id,revision,kind:"salary-skip"}})
      : commit({action:"remove",id,revision});
  }
  const openings = (data?.funds ?? []).filter((e): e is OpeningBalance => e.kind === "opening");
  const currencies = data?.view?.currencies ?? [...CURRENCIES];
  const includeInvestments = !!data?.investmentsEnabled && data.view?.includeInvestments === true;
  function saveView(visible:typeof currencies, include = includeInvestments) {
    return commit({action:"save",entry:{kind:"currency-settings",id:"view:currencies",
      revision:data?.view?.revision ?? 0,currencies:visible, ...(data?.investmentsEnabled && {includeInvestments:include})}});
  }
  function toggleInvestments() {
    saveView(currencies, !includeInvestments)
      .catch(err => setError(err.message || "Could not update account view."));
  }
  const days = useMemo(() => calendarTotals(data?.visible ?
    data.entries.filter(e => !data.view || data.view.currencies.includes(e.currency)) : [], month), [data, month]);
  const investments = useMemo(() => (data?.entries ?? []).filter((e): e is Trade => e.kind === "sale" || e.kind === "expense" && !!e.investment)
    .sort((a,b) => b.date.localeCompare(a.date)), [data]);
  return { accounts, days, sar: accounts[0], payments, openings, today, month, ready: !!data, visible: !!data?.visible,
    removePayment, saveOpening, skipped:data?.skipped, payrollStart:data?.payrollStart,
    error, busy, toggle, reload, commit, investments, settings:data?.settings, investmentsEnabled:data?.investmentsEnabled === true,
    currencies, view:data?.view, saveView, includeInvestments, toggleInvestments, hidden, setHidden, receipt };
}

export type ExpenseBook = ReturnType<typeof useExpenses>;
