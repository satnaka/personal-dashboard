import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { addDays, dateLabel } from "../lib/calendar";
import { copyDates, pasteDates, type DateCopy } from "../lib/copyDates";
import { parseDateKey, toDateKey, type DutyShift } from "../lib/duty";
import { applyPattern, fitsCalendar } from "../lib/patternUndo";

export function rangeLabel(first: string, last: string) {
  const label = (key: string, year = true) => dateLabel(parseDateKey(key),
    { month:"short", day:"numeric", year: year ? "numeric" : undefined });
  return first === last ? label(first) : label(first, first.slice(0,4) !== last.slice(0,4)) + " – " + label(last);
}

type Pick = { step: "start" } | { step: "end"; first: string }
  | { step: "paste"; copy: DateCopy; starts: string[]; undone: string[]; next: string };

export function useDateCopy(shifts: DutyShift[], apply: (result: ReturnType<typeof applyPattern>, message: string) => void) {
  const [pick, setPick] = useState<Pick | null>(null);
  const [hover, setHover] = useState("");
  const [touchTarget, setTouchTarget] = useState("");
  const [error, setError] = useState("");
  const drag = useRef("");
  const skipClick = useRef(false);
  const touch = useRef(false);

  function clearPreview() {
    setHover("");
    setTouchTarget("");
    setError("");
  }

  function cancel() {
    drag.current = "";
    clearPreview();
    setPick(null);
  }

  useEffect(() => {
    function release() { drag.current = ""; }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) cancel();
    }
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      window.removeEventListener("keydown", escape);
    };
  }, []);

  function copy(first: string, last: string) {
    const range = copyDates(shifts, first, last);
    clearPreview();
    if (!range?.slots.some(Boolean)) {
      setError(range ? "No E, N, L or OFF in this selection. Select another range." : "Select a shorter range.");
      setPick({step:"start"});
      return;
    }
    setPick({ step:"paste", copy:range, starts:[], undone:[], next:"" });
  }

  function select(date: string, previewOnly = false) {
    clearPreview();
    if (pick?.step === "start") setPick({ step:"end", first:date });
    if (pick?.step === "end") copy(pick.first, date);
    if (pick?.step !== "paste") return;
    const { entries, kept, end } = pasteDates(shifts, pick.copy, date);
    if (!entries.length) return setError("No empty matching dates. Choose another start date.");
    if (previewOnly) return setTouchTarget(date);
    const result = applyPattern(shifts, entries, "copy");
    if (!fitsCalendar(result)) return setError("Not enough calendar space. Copy a shorter range.");
    // Advance by the complete span, even if the first or last slot was skipped.
    const next = toDateKey(addDays(parseDateKey(end), 1));
    setPick({ ...pick, starts:[...pick.starts,date], undone:[], next:next.length === 10 ? next : "" });
    apply(result, entries.length + " pasted · " + rangeLabel(date,end) + (kept ? " · " + kept + " kept" : ""));
  }

  function afterHistory(undo: boolean, changed: boolean) {
    clearPreview();
    if (pick?.step !== "paste") return;
    const starts = [...pick.starts], undone = [...pick.undone];
    const date = (undo ? starts : undone).pop();
    if (!date) return;
    if (changed) (undo ? undone : starts).push(date);
    const next = undo || !changed ? date : toDateKey(addDays(parseDateKey(date), pick.copy.slots.length));
    setPick({ ...pick, starts, undone, next:next.length === 10 ? next : "" });
  }

  const pasting = pick?.step === "paste";
  const next = pasting ? pick.next : "";
  const target = touchTarget || hover;
  const preview = pasting && target ? pasteDates(shifts, pick.copy, target) : null;
  const source = pick?.step === "end" ? [pick.first, hover || pick.first].sort()
    : pick?.step === "paste" ? [pick.copy.start,pick.copy.end] : null;
  const targets = new Map(preview?.entries.map(s => [s.date, s.type]));
  const prompt = pasting
    ? preview ? (preview.entries.length ? "Paste " + preview.entries.length : "No empty dates") +
        " · " + rangeLabel(target, preview.end) + (preview.kept ? " · " + preview.kept + " kept" : "")
      : pick.copy.slots.length + (pick.copy.slots.length === 1 ? " day" : " days") + " copied · Select where to paste"
    : pick?.step === "end" ? rangeLabel(source![0],source![1]) + " · Select end date"
    : "Drag across dates or select the first day";

  function cell(date: string, selection = source) {
    return {
      "data-date": date,
      "data-selected": selection && date >= selection[0] && date <= selection[1] ? "" : undefined,
      "data-destination": targets.has(date) ? "" : undefined,
      "data-next": date === next ? "" : undefined,
      onFocus(event: React.FocusEvent) {
        if (pasting && event.target.matches(":focus-visible") && !touch.current) setHover(date);
      },
      onPointerDown(event: PointerEvent) {
        skipClick.current = false;
        touch.current = event.pointerType === "touch";
        if (event.button !== 0 || touch.current || pasting) return;
        drag.current = date;
      },
      // A month change or a closing dialog can fire pointerenter under a
      // stationary cursor. Only show a new paste preview on actual movement.
      onPointerMove(event: PointerEvent) {
        if (!pasting || event.pointerType === "touch" || hover === date) return;
        setTouchTarget("");
        setError("");
        setHover(date);
      },
      onPointerEnter(event: PointerEvent) {
        if (event.pointerType === "touch" || pasting) return;
        if (drag.current && drag.current !== date) {
          setError("");
          setPick({step:"end",first:drag.current});
        }
        if (drag.current || pick) setHover(date);
      },
      onPointerUp() {
        if (drag.current && drag.current !== date) {
          skipClick.current = true;
          copy(drag.current,date);
        }
        drag.current = "";
      },
      onClickCapture(event: MouseEvent) {
        if (skipClick.current && event.detail) {
          skipClick.current = false;
        } else if (pick) select(date, touch.current && event.detail !== 0);
        else return;
        event.stopPropagation();
        event.preventDefault();
      }
    };
  }

  return {
    active: !!pick, dragging: !!drag.current, pasting, cell, prompt: error || prompt, cancel,
    next, afterHistory, clearPreview, targets, copyRange:copy,
    confirm: touchTarget && preview?.entries.length ? () => select(touchTarget) : undefined,
    showResult: pasting && !error && !preview && !!next,
    start() { cancel(); setPick({step:"start"}); },
    leave() { setHover(""); }
  };
}
