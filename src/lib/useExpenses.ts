import { useCallback, useEffect, useMemo, useState } from "react";
import { calendarTotals, statements, type Change, type Ledger, type LedgerEntry, type SalaryPayment, type OpeningBalance } from "./expenses";

async function request<T>(username: string, month: string, change?: Change): Promise<T> {
  const res = await fetch("/api/expenses?month=" + month, {
    method: change ? "POST" : "GET",
    credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Dashboard-User": username },
    body: change && JSON.stringify(change)
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Expenses unavailable. Please retry.");
  return result;
}

export function useExpenses(username: string, month: string, today: string) {
  const [ledger, setLedger] = useState<(Ledger & { key: string }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const key = username + ":" + month;
  const reload = useCallback(() => setRefresh(count => count + 1), []);
  const data = ledger?.key === key ? ledger : null;

  useEffect(() => {
    let active = true;
    setError("");
    setLedger(null);
    request<Ledger>(username, month).then(book => {
      if (active) setLedger({ ...book, key });
    }).catch(err => {
      if (active) setError(err.message || "Could not load expenses.");
    });
    return () => { active = false; };
  }, [key, username, month, refresh]);

  async function commit(change: Change) {
    if (!data || busy) throw new Error("Please wait for expenses to load.");
    setBusy(true);
    setError("");
    try {
      const result = await request<{entry?: LedgerEntry}>(username, month, change);
      setLedger(current => {
        if (!current || current.key !== key) return current;
        if (change.action === "visibility") return { ...current, visible: change.visible };
        const id = change.action === "save" ? change.entry.id : change.id;
        const saved = result.entry;
        if (id.includes(":")) {
          const funds = (current.funds ?? []).filter(entry => entry.id !== id);
          if (saved?.kind === "salary" || saved?.kind === "opening") funds.unshift(saved);
          return { ...current, funds };
        }
        const entries = current.entries.filter(entry => entry.id !== id);
        if (saved?.kind === "expense" || saved?.kind === "transfer") {
          const index = current.entries.findIndex(entry => entry.id === id);
          entries.splice(Math.max(0, index), 0, saved);
        }
        return { ...current, entries };
      });
    } finally {
      setBusy(false);
    }
  }

  function toggle() {
    if (!data) return;
    commit({ action: "visibility", visible: !data.visible })
      .catch(err => setError(err.message || "Could not update calendar."));
  }

  const accounts = useMemo(() => statements(data ?? { entries: [], visible: true }, month, today), [data, month, today]);
  const payments = (data?.funds ?? []).filter((e): e is SalaryPayment => e.kind === "salary")
    .sort((a,b) => b.date.localeCompare(a.date));
  const openings = (data?.funds ?? []).filter((e): e is OpeningBalance => e.kind === "opening");
  const days = useMemo(() => calendarTotals(data?.visible ? data.entries : [], month), [data, month]);
  return { accounts, days, sar: accounts[0], payments, openings, today, month, ready: !!data, visible: !!data?.visible, error, busy, toggle, reload, commit };
}

export type ExpenseBook = ReturnType<typeof useExpenses>;
