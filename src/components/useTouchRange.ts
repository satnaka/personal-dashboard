import { useEffect, useRef, useState } from "react";

const HOLD_MS = 350;

// Mobile browsers keep sending touches to the first element, even when a finger
// crosses another date. Hit-test the current finger position instead.
export function useTouchRange(pasting: boolean, selecting: boolean, copy: (from: string, to: string) => void) {
  const grid = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<string[] | null>(null);
  const finish = useRef(copy);
  finish.current = copy;

  useEffect(() => {
    const el = grid.current;
    const view = el?.closest<HTMLElement>(".view");
    if (!el || !view || pasting) return;
    let first = "", last = "", active = false, x = 0, y = 0;
    let timer = 0, frame = 0;

    function reset() {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      if (active) setRange(null);
      active = false;
      first = last = "";
    }

    function activate() {
      active = true;
      setRange([first,first]);
    }

    function start(event: TouchEvent) {
      reset();
      if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
      const date = event.target.closest<HTMLElement>("[data-date]")?.dataset.date;
      if (!date) return;
      first = last = date;
      x = event.touches[0].clientX;
      y = event.touches[0].clientY;
      timer = window.setTimeout(activate, HOLD_MS);
    }

    function track() {
      const bounds = view!.getBoundingClientRect();
      const top = el!.previousElementSibling!.getBoundingClientRect().bottom;
      const hit = document.elementFromPoint(x, Math.max(top + 1, Math.min(y, bounds.bottom - 1)));
      const cell = hit?.closest<HTMLElement>("[data-date]");
      if (cell?.dataset.date && el!.contains(cell) && last !== cell.dataset.date) {
        last = cell.dataset.date;
        setRange([first,last].sort());
      }
      const step = y < top + 24 ? -5 : y > bounds.bottom - 24 ? 5 : 0;
      if (step) {
        const before = view!.scrollTop;
        view!.scrollTop += step;
        if (view!.scrollTop !== before) frame = window.requestAnimationFrame(track);
      }
    }

    function move(event: TouchEvent) {
      if (!first) return;
      if (event.touches.length !== 1 || !event.cancelable) return reset();
      const finger = event.touches[0];
      if (!active) {
        if (Math.hypot(finger.clientX - x, finger.clientY - y) < 9) return;
        if (!selecting) return reset(); // A normal swipe scrolls the calendar.
        window.clearTimeout(timer);
        activate();
      }
      event.preventDefault();
      x = finger.clientX;
      y = finger.clientY;
      window.cancelAnimationFrame(frame);
      track();
    }

    function end(event: TouchEvent) {
      if (active) {
        // Do not let a synthetic click paste the selection at the finger's origin.
        event.preventDefault();
        finish.current(first,last);
      }
      reset();
    }

    el.addEventListener("touchstart",start,{ passive:true });
    el.addEventListener("touchmove",move,{ passive:false });
    el.addEventListener("touchend",end,{ passive:false });
    el.addEventListener("touchcancel",reset);
    window.addEventListener("blur",reset);
    return () => {
      reset();
      el.removeEventListener("touchstart",start);
      el.removeEventListener("touchmove",move);
      el.removeEventListener("touchend",end);
      el.removeEventListener("touchcancel",reset);
      window.removeEventListener("blur",reset);
    };
  }, [pasting, selecting]);

  return { grid, range };
}
