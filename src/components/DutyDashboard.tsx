import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction
} from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ExternalLink,
  Moon,
  Plus,
  Repeat2,
  Search,
  ShieldCheck,
  X
} from "lucide-react";
import {
  calculateOvertime,
  DEFAULT_PATTERN_START,
  formatHours,
  formatMoney,
  generateShiftPattern,
  getCalendarDays,
  getShiftDefinition,
  isLeaveShiftType,
  isRosterShiftType,
  parseDateKey,
  SHIFT_TYPES,
  toDateKey,
  type DutyShift,
  type SalarySettings,
  type ShiftType
} from "../lib/duty";
import { ShiftModal } from "./ShiftModal";
import { ShiftPatternModal } from "./ShiftPatternModal";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface DutyDashboardProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  payPanelRequest: number;
  shifts: DutyShift[];
  setShifts: Dispatch<SetStateAction<DutyShift[]>>;
  salary: SalarySettings;
  setSalary: Dispatch<SetStateAction<SalarySettings>>;
}

function monthLabel(month: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric"
  }).format(month);
}

function friendlyDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}

function changeMonth(month: Date, amount: number) {
  return new Date(month.getFullYear(), month.getMonth() + amount, 1);
}

function sortShifts(shifts: DutyShift[]) {
  return [...shifts].sort((a, b) =>
    `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)
  );
}

export function DutyDashboard({
  searchQuery,
  onSearchChange,
  payPanelRequest,
  shifts,
  setShifts,
  salary,
  setSalary
}: DutyDashboardProps) {
  const now = useMemo(() => new Date(), []);
  const [currentMonth, setCurrentMonth] = useState(
    () => {
      const patternStart = parseDateKey(DEFAULT_PATTERN_START);
      const visibleDate = now.getTime() < patternStart.getTime() ? patternStart : now;
      return new Date(visibleDate.getFullYear(), visibleDate.getMonth(), 1);
    }
  );
  const [visibleTypes, setVisibleTypes] = useState<Set<ShiftType>>(
    () => new Set(SHIFT_TYPES.map((type) => type.id))
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState(toDateKey(now));
  const [editingShift, setEditingShift] = useState<DutyShift | undefined>();
  const [payPanelOpen, setPayPanelOpen] = useState(false);
  const [patternModalOpen, setPatternModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const lastPayPanelRequest = useRef(0);

  useEffect(() => {
    if (payPanelRequest > lastPayPanelRequest.current) {
      setPayPanelOpen(true);
      lastPayPanelRequest.current = payPanelRequest;
    }
  }, [payPanelRequest]);

  useEffect(() => {
    if (!payPanelOpen) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPayPanelOpen(false);
      }
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [payPanelOpen]);

  const calendarDays = useMemo(() => getCalendarDays(currentMonth), [currentMonth]);
  const summary = useMemo(
    () => calculateOvertime(shifts, salary, currentMonth),
    [currentMonth, salary, shifts]
  );
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredShifts = useMemo(
    () =>
      shifts.filter((shift) => {
        if (!visibleTypes.has(shift.type)) {
          return false;
        }

        if (!normalizedQuery) {
          return true;
        }

        const definition = getShiftDefinition(shift.type);
        return [
          definition.label,
          definition.shortLabel,
          definition.description,
          shift.date,
          shift.startTime,
          shift.endTime,
          shift.notes
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      }),
    [normalizedQuery, shifts, visibleTypes]
  );
  const shiftsByDate = useMemo(() => {
    const grouped = new Map<string, DutyShift[]>();
    filteredShifts.forEach((shift) => {
      const entries = grouped.get(shift.date) ?? [];
      entries.push(shift);
      grouped.set(shift.date, entries);
    });

    grouped.forEach((entries) => entries.sort((a, b) => a.startTime.localeCompare(b.startTime)));
    return grouped;
  }, [filteredShifts]);

  function openNewShift(date = toDateKey(now)) {
    setModalDate(date);
    setEditingShift(undefined);
    setModalOpen(true);
  }

  function openExistingShift(shift: DutyShift) {
    setModalDate(shift.date);
    setEditingShift(shift);
    setModalOpen(true);
  }

  function saveShift(shift: DutyShift) {
    setShifts((current) => {
      const exists = current.some((entry) => entry.id === shift.id);
      return sortShifts(
        exists
          ? current.map((entry) => (entry.id === shift.id ? shift : entry))
          : [...current, shift]
      );
    });
    const [year, month] = shift.date.split("-").map(Number);
    setCurrentMonth(new Date(year, month - 1, 1));
    setModalOpen(false);
    setEditingShift(undefined);
  }

  function deleteShift(shiftId: string) {
    setShifts((current) => current.filter((shift) => shift.id !== shiftId));
    setModalOpen(false);
    setEditingShift(undefined);
  }

  function toggleType(type: ShiftType) {
    setVisibleTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }

  function updateSalary(field: "totalSalary" | "basicSalary", value: string) {
    const parsed = Number.parseFloat(value);
    setSalary((current) => ({
      ...current,
      [field]: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
    }));
  }

  function pasteShiftPattern(startDate: string, endDate: string) {
    const patternShifts = generateShiftPattern(startDate, endDate);
    setShifts((current) =>
      sortShifts([
        ...current.filter(
          (shift) =>
            shift.date < startDate ||
            shift.date > endDate ||
            !isRosterShiftType(shift.type)
        ),
        ...patternShifts
      ])
    );
    setVisibleTypes((current) => {
      const next = new Set(current);
      next.add("early");
      next.add("night");
      next.add("late");
      next.add("off");
      return next;
    });
    onSearchChange("");
    const pastedStart = parseDateKey(startDate);
    setCurrentMonth(new Date(pastedStart.getFullYear(), pastedStart.getMonth(), 1));
    setPatternModalOpen(false);
  }

  function focusCalendarSearch() {
    const target = window.matchMedia("(max-width: 760px)").matches
      ? mobileSearchInputRef.current
      : searchInputRef.current;
    target?.focus();
  }

  const currentMonthKey = `${currentMonth.getFullYear()}-${String(
    currentMonth.getMonth() + 1
  ).padStart(2, "0")}`;
  const visibleMonthEntries = filteredShifts.filter((shift) =>
    shift.date.startsWith(currentMonthKey)
  ).length;

  return (
    <section className="calendar-app">
      <aside className="calendar-rail">
        <header className="calendar-rail-header">
          <CalendarDays size={18} />
          <h1>Calendar</h1>
        </header>

        <section className="mini-calendar" aria-label="Mini calendar">
          <header>
            <strong>{monthLabel(currentMonth)}</strong>
            <span>
              <button
                type="button"
                onClick={() => setCurrentMonth((month) => changeMonth(month, -1))}
                aria-label="Previous month"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth((month) => changeMonth(month, 1))}
                aria-label="Next month"
              >
                <ChevronRight size={14} />
              </button>
            </span>
          </header>
          <div className="mini-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day.slice(0, 1)}</span>
            ))}
          </div>
          <div className="mini-days">
            {calendarDays.map((date) => {
              const key = toDateKey(date);
              const isToday = key === toDateKey(now);
              const isOutside = date.getMonth() !== currentMonth.getMonth();
              const hasShift = shifts.some((shift) => shift.date === key);
              return (
                <button
                  key={key}
                  className={`${isToday ? "is-today " : ""}${
                    isOutside ? "is-outside " : ""
                  }${hasShift ? "has-shift" : ""}`}
                  type="button"
                  onClick={() => {
                    setCurrentMonth(new Date(date.getFullYear(), date.getMonth(), 1));
                    openNewShift(key);
                  }}
                  aria-label={`Add duty on ${friendlyDate(date)}`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
        </section>

        <label className="calendar-search">
          <Search size={14} />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search"
            aria-label="Search calendar"
          />
          {searchQuery && (
            <button type="button" onClick={() => onSearchChange("")} aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </label>

        <section className="calendar-filters">
          <header>
            <span>My calendar</span>
            <small>{visibleMonthEntries}</small>
          </header>
          <div>
            {SHIFT_TYPES.map((definition) => (
              <label
                key={definition.id}
                className={`calendar-filter filter-${definition.id}`}
              >
                <input
                  type="checkbox"
                  checked={visibleTypes.has(definition.id)}
                  onChange={() => toggleType(definition.id)}
                />
                <span className="filter-check" />
                <span>
                  <strong>{definition.label}</strong>
                  <small>{definition.shortLabel}</small>
                </span>
              </label>
            ))}
          </div>
        </section>

        <div className="rail-pay-card">
          <span>Estimated payable</span>
          <strong>{formatMoney(summary.totalPayable)}</strong>
          <small>
            {formatHours(summary.overtimeHours)} OT hours · {summary.nightCount}{" "}
            {summary.nightCount === 1 ? "night" : "nights"}
          </small>
          <button type="button" onClick={() => setPayPanelOpen(true)}>
            View pay summary
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>

      <div className="calendar-main">
        <header className="calendar-toolbar">
          <h2>{monthLabel(currentMonth)}</h2>
          <div className="calendar-toolbar-actions">
            <button
              className="toolbar-text-button"
              type="button"
              onClick={() => setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1))}
            >
              Today
            </button>
            <span className="toolbar-group">
              <button
                type="button"
                onClick={() => setCurrentMonth((month) => changeMonth(month, -1))}
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth((month) => changeMonth(month, 1))}
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </span>
            <button
              className="toolbar-icon-button"
              type="button"
              onClick={focusCalendarSearch}
              aria-label="Search calendar"
            >
              <Search size={16} />
            </button>
            <button
              className="toolbar-pay-button"
              type="button"
              onClick={() => setPayPanelOpen(true)}
            >
              <CircleDollarSign size={16} />
              Pay summary
            </button>
            <button
              className="toolbar-pattern-button"
              type="button"
              onClick={() => setPatternModalOpen(true)}
            >
              <Repeat2 size={16} />
              Shift pattern
            </button>
            <button className="toolbar-add-button" type="button" onClick={() => openNewShift()}>
              <Plus size={16} />
              Add duty
            </button>
          </div>
        </header>

        <label className="calendar-mobile-search">
          <Search size={15} />
          <input
            ref={mobileSearchInputRef}
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search this calendar"
            aria-label="Search this calendar"
          />
          {searchQuery && (
            <button type="button" onClick={() => onSearchChange("")} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </label>

        <div className="calendar-scroll">
          <div className="month-grid" role="grid" aria-label={monthLabel(currentMonth)}>
            {WEEKDAYS.map((day) => (
              <div className="month-weekday" role="columnheader" key={day}>
                {day}
              </div>
            ))}
            {calendarDays.map((date) => {
              const key = toDateKey(date);
              const dayShifts = shiftsByDate.get(key) ?? [];
              const isOutside = date.getMonth() !== currentMonth.getMonth();
              const isToday = key === toDateKey(now);
              return (
                <div
                  className={`month-day${isOutside ? " is-outside" : ""}${
                    isToday ? " is-today" : ""
                  }`}
                  key={key}
                  role="gridcell"
                  onClick={() => openNewShift(key)}
                >
                  <button
                    className="day-number"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      openNewShift(key);
                    }}
                    aria-label={`Add duty on ${friendlyDate(date)}`}
                  >
                    {date.getDate()}
                  </button>
                  <div className="day-events">
                    {dayShifts.slice(0, 3).map((shift) => {
                      const definition = getShiftDefinition(shift.type);
                      return (
                        <button
                          key={shift.id}
                          className={`duty-event event-${shift.type}`}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openExistingShift(shift);
                          }}
                          title={`${definition.label}${shift.notes ? ` — ${shift.notes}` : ""}`}
                        >
                          <b>{definition.shortLabel}</b>
                          <span>
                            {shift.type === "ext" || shift.type === "rdot"
                              ? `${formatHours(shift.hours)}h`
                              : shift.type === "off"
                                ? "Rest"
                                : isLeaveShiftType(shift.type)
                                  ? "Leave"
                                  : shift.startTime}
                          </span>
                          {shift.nightEligible &&
                            shift.type !== "night" &&
                            !isLeaveShiftType(shift.type) && (
                            <Moon size={10} aria-label="Night differential" />
                          )}
                        </button>
                      );
                    })}
                    {dayShifts.length > 3 && (
                      <button
                        className="more-events"
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openExistingShift(dayShifts[3]);
                        }}
                      >
                        +{dayShifts.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {payPanelOpen && (
        <div
          className="pay-sheet-backdrop"
          role="presentation"
          onMouseDown={() => setPayPanelOpen(false)}
        >
          <aside
            className="pay-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pay-sheet-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="pay-sheet-header">
              <div>
                <span className="section-kicker">Payroll estimate</span>
                <h2 id="pay-sheet-title">{monthLabel(currentMonth)}</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setPayPanelOpen(false)}
                aria-label="Close pay summary"
              >
                <X size={18} />
              </button>
            </header>

            <section className="pay-total-card">
              <span>Estimated total payable</span>
              <strong>{formatMoney(summary.totalPayable)}</strong>
              <small>Salary + overtime + night differential</small>
            </section>

            <section className="salary-settings">
              <header>
                <div>
                  <span className="section-kicker">Salary settings</span>
                  <strong>Monthly salary</strong>
                </div>
                <ShieldCheck size={16} aria-label="Stored locally" />
              </header>
              <label>
                <span>Total salary</span>
                <span className="money-input">
                  <b>SAR</b>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={salary.totalSalary}
                    onChange={(event) => updateSalary("totalSalary", event.target.value)}
                  />
                </span>
              </label>
              <label>
                <span>Basic salary</span>
                <span className="money-input">
                  <b>SAR</b>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={salary.basicSalary}
                    onChange={(event) => updateSalary("basicSalary", event.target.value)}
                  />
                </span>
              </label>
            </section>

            <section className="pay-breakdown">
              <header>
                <span className="section-kicker">Breakdown</span>
                <strong>Overtime calculation</strong>
              </header>
              <dl>
                <div>
                  <dt>Extension hours</dt>
                  <dd>{formatHours(summary.extHours)}h</dd>
                </div>
                <div>
                  <dt>Rest day overtime</dt>
                  <dd>{formatHours(summary.rdotHours)}h</dd>
                </div>
                <div>
                  <dt>OT hourly rate</dt>
                  <dd>{formatMoney(summary.overtimeRate)}</dd>
                </div>
                <div>
                  <dt>Overtime amount</dt>
                  <dd>{formatMoney(summary.overtimeAmount)}</dd>
                </div>
                <div>
                  <dt>Night differential</dt>
                  <dd>
                    {formatMoney(summary.nightDifferential)}
                    <small>{summary.nightCount} × SAR 45</small>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="formula-card">
              <span className="section-kicker">Formula</span>
              <code>
                OT rate = total ÷ 192 + (basic ÷ 192 × 0.5)
              </code>
              <a
                href="https://github.com/satnaka/overtime-calc"
                target="_blank"
                rel="noreferrer"
              >
                View calculation reference
                <ExternalLink size={13} />
              </a>
            </section>

            <p className="pay-disclaimer">
              This is a personal estimate. Confirm final values with payroll.
            </p>
          </aside>
        </div>
      )}

      <ShiftPatternModal
        open={patternModalOpen}
        onClose={() => setPatternModalOpen(false)}
        onPaste={pasteShiftPattern}
      />

      <ShiftModal
        open={modalOpen}
        date={modalDate}
        shift={editingShift}
        onClose={() => {
          setModalOpen(false);
          setEditingShift(undefined);
        }}
        onSave={saveShift}
        onDelete={deleteShift}
      />
    </section>
  );
}
