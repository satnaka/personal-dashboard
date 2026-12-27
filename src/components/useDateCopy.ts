import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { dateLabel } from "../lib/calendar";
import { copyDates, pasteDates, type DateCopy } from "../lib/copyDates";
import { parseDateKey, type DutyShift } from "../lib/duty";
import { applyPattern, fitsCalendar } from "../lib/patternUndo";

export function rangeLabel(first: string, last: string) {
  const label = (key: string, year = true) => dateLabel(parseDateKey(key),
    { month:"short", day:"numeric", year: year ? "numeric" : undefined });
  return first === last ? label(first) : label(first, first.slice(0,4) !== last.slice(0,4)) + " – " + label(last);
}

type Pick = { step: "start" } | { step: "end"; first: string } | { step: "paste"; copy: DateCopy };

export function useDateCopy(shifts: DutyShift[], apply: (result: ReturnType<typeof applyPattern>, message: string) => void) {
  const [pick, setPick] = useState<Pick | null>(null);
  const [hover, setHover] = useState("");
  const [error, setError] = useState("");
  const drag = useRef("");
  const skipClick = useRef(false);

  function cancel() {
    drag.current = "";
    setHover("");
    setError("");
    setPick(null);
  }

  useEffect(() => {
    function release() { drag.current = ""; }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") cancel(); }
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
    setHover("");
    if (!range?.slots.some(Boolean)) {
      setError(range ? "No E, N, L or OFF in this selection. Select another range." : "Select a shorter range.");
      setPick({step:"start"});
      return;
    }
    setError("");
    setPick({ step:"paste", copy:range });
  }

  function select(date: string) {
    setError("");
    if (pick?.step === "start") setPick({ step:"end", first:date });
    if (pick?.step === "end") copy(pick.first, date);
    if (pick?.step !== "paste") return;
    const { entries, kept, end } = pasteDates(shifts, pick.copy, date);
    if (!entries.length) return setError("No empty matching dates. Choose another start date.");
    const result = applyPattern(shifts, entries, "copy");
    if (!fitsCalendar(result)) return setError("Not enough calendar space. Copy a shorter range.");
    cancel();
    apply(result, entries.length + " pasted · " + rangeLabel(date,end) + (kept ? " · " + kept + " kept" : ""));
  }

  const preview = pick?.step === "paste" && hover ? pasteDates(shifts, pick.copy, hover) : null;
  const source = pick?.step === "end" ? [pick.first, hover || pick.first].sort()
    : pick?.step === "paste" ? [pick.copy.start,pick.copy.end] : null;
  const targets = new Set(preview?.entries.map(s => s.date));
  const prompt = pick?.step === "paste"
    ? preview ? "Paste " + preview.entries.length + " · " + rangeLabel(hover, preview.end)
      : pick.copy.slots.length + (pick.copy.slots.length === 1 ? " day" : " days") + " copied · Select where to paste"
    : pick?.step === "end" ? rangeLabel(source![0],source![1]) + " · Select end date"
    : "Drag across dates or select the first day";

  function cell(date: string) {
    return {
      "data-selected": source && date >= source[0] && date <= source[1] ? "" : undefined,
      "data-destination": targets.has(date) ? "" : undefined,
      onPointerDown(event: PointerEvent) {
        skipClick.current = false;
        if (event.button !== 0 || event.pointerType === "touch" || pick?.step === "paste") return;
        drag.current = date;
      },
      onPointerEnter(event: PointerEvent) {
        if (event.pointerType === "touch") return;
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
        } else if (pick) select(date);
        else return;
        event.stopPropagation();
        event.preventDefault();
      }
    };
  }

  return {
    active: !!pick, dragging: !!drag.current, cell, prompt: error || prompt, cancel,
    start() { cancel(); setPick({step:"start"}); },
    leave() { setHover(""); }
  };
}
