import { roll } from "./NumberTicker";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, LogOut, Menu, Moon,
  PanelLeft, Plus, Repeat2, Search, Sun, Wallet, X, Eye, EyeOff, ReceiptText
} from "lucide-react";
import {
  calculateOvertime, DEFAULT_PATTERN_START, formatHours,
  getShiftDefinition, getUpcomingShift, parseDateKey, SHIFT_TYPES,
  toDateKey, type DutyShift, type SalarySettings, type ShiftType
} from "../lib/duty";
import {
  dateLabel, groupByDate, monthLabel, moveDate, shiftTime, VIEWS, type CalendarView
} from "../lib/calendar";
import type { CloudUser } from "../lib/cloudStorage";
import type { Theme } from "../lib/dashboardState";
import { Brand, Dialog, MiniCalendar } from "./CalendarParts";
import { AdminPanel } from "./AdminPanel";
import { Month, Agenda, TimeGrid } from "./CalendarViews";
import { ShiftSky } from "./ShiftSky";
import { ShiftModal } from "./ShiftModal";
import { ShiftPatternModal } from "./ShiftPatternModal";
import { PatternHistoryDialog } from "./PatternHistoryDialog";
import { useDateCopy } from "./useDateCopy";
import { applyPattern, fitHistory, planPaste, recordPattern, sorted, type CalendarState } from "../lib/patternUndo";
import { PaySummary } from "./PaySummary";
import { SalaryHistory } from "./SalaryHistory";
import { ReceiptRain } from "./ReceiptRain";
import { Expenses, type ExpenseSelection } from "./Expenses";
import { useExpenses } from "../lib/useExpenses";
import type { Currency } from "../lib/expenses";

interface DutyDashboardProps {
  user: CloudUser;
  theme: Theme;
  onThemeChange: () => void;
  onLogout: () => void;
  calendar: CalendarState;
  saveError?: string;
  setCalendar: Dispatch<SetStateAction<CalendarState>>;
  salary: SalarySettings;
  setSalary: Dispatch<SetStateAction<SalarySettings>>;
}

type Overlay = { kind: "pattern" | "pay" | "menu" | "undo" | "redo" | "admin" }
  | { kind: "salary"; workMonth?: string }
  | { kind: "shift"; date: string; hour?: number; shift?: DutyShift };

const allTypes = SHIFT_TYPES.map(def => def.id);
const mobileQuery = "(max-width: 899px)";

export function DutyDashboard({
  user, theme, onThemeChange, onLogout, calendar, setCalendar, salary, setSalary, saveError
}: DutyDashboardProps) {
  const { shifts, patternUndo, patternRedo } = calendar;
  const [notice, setNotice] = useState("");
  const copy = useDateCopy(shifts, apply);
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState(() =>
    shifts.length && toDateKey(now) < DEFAULT_PATTERN_START ? parseDateKey(DEFAULT_PATTERN_START) : now
  );
  const [view, setView] = useState<CalendarView>("Month");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(allTypes);
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const today = toDateKey(now);
  const [expenses, setExpenses] = useState<ExpenseSelection | null>(null);
  const book = useExpenses(user.username, toDateKey(selected).slice(0, 7), today, shifts, salary);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    const media = window.matchMedia(mobileQuery);
    function resize() {
      setOverlay(current => current?.kind === "menu" ? null : current);
    }
    media.addEventListener("change", resize);
    return () => {
      window.clearInterval(timer);
      media.removeEventListener("change", resize);
    };
  }, []);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (overlay || expenses || e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      if (window.matchMedia(mobileQuery).matches) setOverlay({ kind: "menu" });
      else setCollapsed(false);
      requestAnimationFrame(() => search.current?.focus());
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [overlay, expenses]);

  const summary = useMemo(() => calculateOvertime(shifts, salary, selected), [shifts, salary, selected]);
  const upcoming = useMemo(() => getUpcomingShift(shifts, now), [shifts, now]);
  const term = query.trim().toLowerCase();
  const schedule = useMemo(() => {
    const code = SHIFT_TYPES.find(def => def.shortLabel.toLowerCase() === term);
    return groupByDate(shifts.filter(entry => {
      if (!visible.includes(entry.type)) return false;
      if (code) return entry.type === code.id;
      if (!term) return true;
      const def = getShiftDefinition(entry.type);
      return [def.label, def.description, entry.date, entry.startTime, entry.endTime, entry.notes]
        .join(" ").toLowerCase().includes(term);
    }));
  }, [shifts, term, visible]);

  function reset() {
    setVisible(allTypes);
    setQuery("");
  }
  function close() {
    setOverlay(null);
  }
  function onDay(day: Date) {
    setSelected(day);
    setView("Day");
    close();
  }
  function onNew(day: Date, hour?: number) {
    setOverlay({ kind: "shift", date: toDateKey(day), hour });
  }
  function onEdit(shift: DutyShift) {
    setOverlay({ kind: "shift", date: shift.date, shift });
  }
  function onSave(shift: DutyShift) {
    setCalendar(current => fitHistory({ ...current, shifts: sorted([...current.shifts.filter(item => item.id !== shift.id), shift]) }));
    if (!visible.includes(shift.type)) setVisible([...visible, shift.type]);
    setQuery("");
    setSelected(parseDateKey(shift.date));
    close();
  }
  function apply(next: ReturnType<typeof applyPattern>, message?: string) {
    const { applied, mode } = next.patternUndo;
    if (!applied.length) return;
    setCalendar(recordPattern(calendar, next));
    if (mode !== "copy") copy.cancel();
    setNotice(message || (mode === "paste" ? "Pattern pasted" : "Pattern continued") +
      " · " + applied.length + (applied.length === 1 ? " day" : " days"));
    showPattern(applied[0][0]);
  }
  function showPattern(start?: string) {
    if (start) setSelected(parseDateKey(start));
    setView("Month");
    reset();
    close();
  }
  function navigate(day: Date) {
    copy.clearPreview();
    setSelected(day);
  }
  function goToNext() {
    navigate(parseDateKey(copy.next));
    requestAnimationFrame(() => document.querySelector(".day-cell[data-next]")?.scrollIntoView?.({ block:"nearest" }));
  }

  const sidebar = (
    <div className="sidebar-content">
      <div className="sidebar-scroll">
        <label className="search">
          <Search size={16} />
          <input ref={search} type="search" placeholder="Search duties" aria-label="Search duties"
            value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") close(); }} />
        </label>
        <MiniCalendar selected={selected} schedule={schedule} today={today}
          onSelect={navigate} week={view === "Week"} />
        {upcoming && (
          <button className="up-next" onClick={() => { reset(); onDay(upcoming.start); }}>
            <ShiftSky type={upcoming.shift.type} />
            <small>Up next · {upcoming.shift.date === today ? "Today" :
              dateLabel(upcoming.start, { weekday: "short", day: "numeric", month: "short" })}</small>
            <strong>{getShiftDefinition(upcoming.shift.type).label}</strong>
            <span>{shiftTime(upcoming.shift)}</span>
          </button>
        )}
        <section className="filters" aria-label="Duty types">
          <header>
            <strong>Duty types</strong>
            <button onClick={() => setVisible(visible.length === allTypes.length ? [] : allTypes)}>
              {visible.length === allTypes.length ? "Hide all" : "Show all"}
            </button>
          </header>
          {SHIFT_TYPES.map(({id, label, shortLabel}) => (
            <label key={id} className="filter" data-type={id}>
              <input type="checkbox" checked={visible.includes(id)}
                onChange={e => setVisible(e.target.checked ? [...visible, id] : visible.filter(t => t !== id))} />
              <span className="tick"><Check size={12} strokeWidth={3} /></span>
              {label}<i title={shortLabel} />
              <span className="count">{roll(summary.monthlyShifts.filter(s => s.type === id).length)}</span>
            </label>
          ))}
        </section>
      </div>
      {user.canManageUsers && <button className="admin-link" aria-haspopup="dialog"
        onClick={() => setOverlay({kind: "admin"})}>
        Admin panel <ChevronRight size={16} aria-hidden="true" />
      </button>}
      <footer className="account">
        <span className="initials">{user.displayName.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join("")}</span>
        <div><strong>{user.displayName}</strong><small>@{user.username}</small></div>
        <button className="icon" aria-label={theme === "light" ? "Dark mode" : "Light mode"} onClick={onThemeChange}>
          {theme === "light" ? <Moon /> : <Sun />}
        </button>
        <button className="icon" aria-label="Sign out" title="Sign out" onClick={onLogout}><LogOut /></button>
      </footer>
    </div>
  );

  const spending = {
    days: book.days,
    open(day: string, currency: Currency) {
      setSelected(parseDateKey(day));
      setExpenses({ currency, day });
    }
  };
  const onSalary = (workMonth?: string) => setOverlay({kind:"salary", workMonth});
  const payDialog = overlay?.kind === "salary" ?
    <SalaryHistory initial={overlay.workMonth} salary={salary} shifts={shifts} onClose={close} book={book}
      onSaved={date => {
        setSelected(parseDateKey(date));
        if (expenses) setExpenses({ currency: "SAR" });
        close();
      }} /> :
    overlay?.kind === "pay" && <PaySummary selected={selected} salary={salary} onSalary={onSalary}
      shifts={shifts} setSalary={setSalary} onClose={close} book={book} />;
  const receipt = book.receipt && <ReceiptRain key={book.receipt.id} entry={book.receipt}
    hidden={book.hidden} today={book.today} />;
  if (expenses) return <>
    <Expenses selection={expenses} select={setExpenses} selected={selected} setSelected={setSelected} book={book}
      onSalary={onSalary} onPay={() => setOverlay({kind:"pay"})} onBack={() => setExpenses(null)} />
    {payDialog}
    {receipt}
  </>;
  const viewProps = { selected, now, schedule, onDay, onNew, onEdit, spending };
  const visibilityLabel = (book.visible ? "Hide" : "Show") + " expenses on calendar";
  const filtering = !!term || visible.length < allTypes.length;
  const historyButtons = <>
    {patternUndo && <button onClick={() => setOverlay({kind:"undo"})}>Undo</button>}
    {patternRedo && <button onClick={() => setOverlay({kind:"redo"})}>Redo</button>}
  </>;
  return (
    <div className={collapsed ? "workspace collapsed" : "workspace"}>
      {overlay?.kind === "menu" ? (
        <Dialog title="PERSONAL DASHBOARD" panel onClose={close}>{sidebar}</Dialog>
      ) : !collapsed && (
        <aside className="sidebar">
          <Brand />
          {sidebar}
        </aside>
      )}
      <main className="calendar" aria-label="Duty calendar">
        <header className="toolbar">
          <button aria-label="Open menu" className="icon mobile-menu"
            onClick={() => setOverlay({ kind: "menu" })}><Menu /></button>
          <button aria-label="Toggle sidebar" aria-expanded={!collapsed} className="icon desktop-menu"
            onClick={() => setCollapsed(!collapsed)}><PanelLeft /></button>
          <button className="secondary-button today" onClick={() => navigate(new Date())}>Today</button>
          {[-1, 1].map(step => (
            <button key={step} className="icon" aria-label={(step === -1 ? "Previous " : "Next ") +
              (view === "Agenda" ? "month" : view.toLowerCase())}
              onClick={() => navigate(moveDate(selected, view, step))}>
              {step === -1 ? <ChevronLeft /> : <ChevronRight />}
            </button>
          ))}
          <h1 aria-live="polite">
            <span>{monthLabel(selected)}</span>
            <span>{dateLabel(selected, { month: "short", year: "numeric" })}</span>
          </h1>
          <nav className="switcher" aria-label="Calendar view">
            {VIEWS.map(mode => (
            <button key={mode} aria-pressed={view === mode} onClick={() => { copy.clearPreview(); setView(mode); }}>{mode}</button>
            ))}
          </nav>
          <button className="primary-button add-duty" aria-label="Add duty" onClick={() => onNew(selected)}>
            <Plus size={18} /><span>Add duty</span>
          </button>
        </header>
        {saveError && <div className="active-filter save-error" role="alert">
          <span>Not saved. {saveError}</span>
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>}
        {view === "Month" && copy.active && !copy.dragging && <div className="active-filter pattern-notice copy-bar">
          <span role="status" aria-live="polite">
            {copy.pasting && <strong>Multi-paste</strong>}
            {copy.showResult && notice ? notice : copy.prompt}
          </span>
          {copy.next && <button className="copy-next" onClick={goToNext}
            title="Show the next start date without pasting">
            Next: {dateLabel(parseDateKey(copy.next), { month:"short", day:"numeric", year:"numeric" })}
          </button>}
          {copy.confirm && <button className="copy-confirm" onClick={copy.confirm}>Paste</button>}
          {copy.pasting && historyButtons}
          <button onClick={copy.cancel}>{copy.pasting ? "Done" : "Cancel"}</button>
        </div>}
        {(!copy.active || copy.dragging) && !saveError && notice && <div className="active-filter pattern-notice" role="status">
          <span>{notice}</span>
          {historyButtons}
          <button aria-label="Dismiss pattern notice" onClick={() => setNotice("")}><X size={15} /></button>
        </div>}
        {filtering && (
          <div className="active-filter">
            <span>{term ? "Search: " + query + " · " : ""}{roll(visible.length)} of {roll(allTypes.length)} duty types</span>
            <button onClick={reset}>Clear filters <X size={14} /></button>
          </div>
        )}
        {book.error && <div className="active-filter" role="alert">
          <span>Expenses: {book.error}</span><button onClick={book.reload}>Retry</button>
        </div>}
        <section className="view" aria-label={view + " view"} key={view}>
          {view === "Month" ? <Month {...viewProps} copy={copy} /> : view === "Agenda" ?
            <Agenda {...viewProps} /> : <TimeGrid {...viewProps} week={view === "Week"} />}
        </section>
        <footer className="calendar-footer">
          <div className="stats" aria-label={"Monthly totals for " + monthLabel(selected)}>
            <span><CalendarDays />{roll(summary.dutyCount)} <span>duties</span></span>
            <span><Moon />{roll(summary.nightCount)} <span>nights</span></span>
            <span><Clock3 />{roll(formatHours(summary.overtimeHours))}h OT</span>
          </div>
          <div className="expenses-shortcut">
            <button className="secondary-button" aria-label="Expenses" onClick={() => setExpenses({currency:"SAR"})}>
              <ReceiptText size={16} /><span>Expenses</span>
            </button>
            <button className="icon" title={visibilityLabel} aria-label={visibilityLabel}
              disabled={!book.ready || book.busy} onClick={book.toggle}>
              {book.visible ? <Eye /> : <EyeOff />}
            </button>
          </div>
          <button className="secondary-button" onClick={() => { copy.clearPreview(); setOverlay({kind: "pattern"}); }}
            aria-label="Shift pattern"><Repeat2 size={16} /><span>Shift pattern</span></button>
          <button className="secondary-button" onClick={() => setOverlay({kind: "pay"})}
            aria-label="Pay summary"><Wallet size={16} /><span>Pay summary</span></button>
        </footer>
      </main>
      {user.canManageUsers && overlay?.kind === "admin" && <AdminPanel onClose={close} />}
      {payDialog}
      {receipt}
      {overlay?.kind === "pattern" && <ShiftPatternModal shifts={shifts} selected={selected}
        onCopyDates={() => { close(); reset(); setView("Month"); copy.start(); }}
        onUndo={patternUndo ? () => setOverlay({kind:"undo"}) : undefined}
        onRedo={patternRedo ? () => setOverlay({kind:"redo"}) : undefined}
        onClose={close} onPaste={(start,end) => apply(planPaste(shifts,start,end))}
        onContinue={entries => apply(applyPattern(shifts,entries,"continue"))} />}
      {(overlay?.kind === "undo" || overlay?.kind === "redo") &&
        <PatternHistoryDialog calendar={calendar} direction={overlay.kind}
        onClose={close} onConfirm={(next, date) => {
          setCalendar(next);
          const undo = overlay.kind === "undo";
          copy.afterHistory(undo, !!date);
          setNotice(!date ? "Step skipped" : undo ? "Pattern undone" : "Pattern redone");
          showPattern(date);
        }} />}
      {overlay?.kind === "shift" && <ShiftModal date={overlay.date} hour={overlay.hour}
        shift={overlay.shift} onClose={close} onSave={onSave}
        onDelete={id => {
          setCalendar(current => ({...current, shifts: current.shifts.filter(s => s.id !== id)}));
          close();
        }} />}
    </div>
  );
}
