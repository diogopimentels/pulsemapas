import { useCallback, useEffect, useRef, useState } from "react";

type Options = {
  count: number;
  enabled: boolean;
  onChange?: (index: number, dir: 1 | -1) => void;
};

/**
 * 3-slot pager: advances instantly, animates with interruptible GSAP (no lock).
 */
export function useBrandPager({ count, enabled, onChange }: Options) {
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const dirRef = useRef<1 | -1>(1);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const suppressClickRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const emit = useCallback((i: number, dir: 1 | -1) => {
    indexRef.current = i;
    dirRef.current = dir;
    setIndex(i);
    onChangeRef.current?.(i, dir);
  }, []);

  useEffect(() => {
    if (count < 1) return;
    if (indexRef.current >= count) emit(count - 1, 1);
  }, [count, emit]);

  const goTo = useCallback(
    (next: number, dir: 1 | -1 = 1) => {
      if (!enabled || count < 1) return;
      const wrapped = ((next % count) + count) % count;
      if (wrapped === indexRef.current) return;
      emit(wrapped, dir);
    },
    [count, enabled, emit],
  );

  const step = useCallback((dir: 1 | -1) => goTo(indexRef.current + dir, dir), [goTo]);

  const jumpTo = useCallback(
    (target: number) => {
      if (count < 1) return;
      const wrapped = ((target % count) + count) % count;
      if (wrapped === indexRef.current) return;
      const forward = (wrapped - indexRef.current + count) % count;
      const dir: 1 | -1 = forward <= count / 2 ? 1 : -1;
      goTo(wrapped, dir);
    },
    [count, goTo],
  );

  const consumeSuppressClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  useEffect(() => {
    if (!enabled || count < 1) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    let wheelAcc = 0;
    let wheelTimer = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelAcc += e.deltaY + e.deltaX;
      window.clearTimeout(wheelTimer);
      if (Math.abs(wheelAcc) >= 20) {
        const dir: 1 | -1 = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0;
        step(dir);
      } else {
        wheelTimer = window.setTimeout(() => {
          if (Math.abs(wheelAcc) >= 8) step(wheelAcc > 0 ? 1 : -1);
          wheelAcc = 0;
        }, 40);
      }
    };

    let dragging = false;
    let startX = 0;
    let lastX = 0;
    let moved = false;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      // No setPointerCapture — that was killing button clicks
      dragging = true;
      moved = false;
      startX = e.clientX;
      lastX = e.clientX;
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      lastX = e.clientX;
      const dx = lastX - startX;
      if (Math.abs(dx) > 12) moved = true;
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      const dx = lastX - startX;
      if (Math.abs(dx) > 40) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
        const steps = Math.min(5, Math.max(1, Math.floor(Math.abs(dx) / 56)));
        const dir: 1 | -1 = dx < 0 ? 1 : -1;
        for (let i = 0; i < steps; i++) step(dir);
      }
    };

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);

    return () => {
      window.clearTimeout(wheelTimer);
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled, count, step]);

  return { index, dirRef, viewportRef, step, goTo, jumpTo, consumeSuppressClick };
}

export function wrapIndex(i: number, count: number) {
  if (count < 1) return 0;
  return ((i % count) + count) % count;
}
