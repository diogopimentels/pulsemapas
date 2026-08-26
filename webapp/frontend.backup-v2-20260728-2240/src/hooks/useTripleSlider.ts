import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";

type Options = {
  enabled: boolean;
  itemCount: number;
  onActiveChange: (index: number) => void;
};

const EASE = "power2.out";
const STEP_MS = 0.32;

/**
 * Fast 3-visible coverflow: center + left/right neighbors.
 */
export function useTripleSlider({ enabled, itemCount, onActiveChange }: Options) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const offsetRef = useRef(0);
  const slideWRef = useRef(1);
  const activeRef = useRef(-1);
  const frontRef = useRef(-1);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;
  const dragMovedRef = useRef(false);
  const [ready, setReady] = useState(false);

  const markInteract = useCallback(() => {}, []);

  const render = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const slides = slideRefs.current;
    const slideW = slideWRef.current;
    const n = slides.length;
    if (!n || !slideW) return;

    const totalW = n * slideW;
    const cx = viewport.clientWidth / 2;
    const wrap = gsap.utils.wrap(-slideW * 1.2, totalW - slideW * 1.2);
    const offset = offsetRef.current;

    let best = 0;
    let bestD = Infinity;

    for (let j = 0; j < n; j++) {
      const el = slides[j];
      if (!el) continue;
      const x = wrap(j * slideW - offset);
      const d = x + slideW / 2 - cx;
      const ad = Math.abs(d);
      // keep ~3 logos readable; kill far ones
      const t = Math.max(0, 1 - ad / (slideW * 1.35));
      const scale = 0.62 + 0.38 * t;
      const opacity = ad > slideW * 1.55 ? 0 : 0.35 + 0.65 * t;
      el.style.transform = `translate3d(${x.toFixed(1)}px,0,0) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
      el.style.pointerEvents = ad < slideW * 0.55 ? "auto" : "none";
      el.style.zIndex = String(1000 - Math.round(ad));
      if (ad < bestD) {
        bestD = ad;
        best = j;
      }
    }

    if (best !== frontRef.current) {
      if (frontRef.current >= 0) slides[frontRef.current]?.classList.remove("is-front");
      slides[best]?.classList.add("is-front");
      frontRef.current = best;
    }

    const real = itemCount > 0 ? best % itemCount : 0;
    if (real !== activeRef.current) {
      activeRef.current = real;
      onActiveChangeRef.current(real);
    }
  }, [itemCount]);

  const snapOffset = useCallback((t: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return t;
    const slideW = slideWRef.current;
    const base = slideW / 2 - viewport.clientWidth / 2;
    return Math.round((t - base) / slideW) * slideW + base;
  }, []);

  const tweenTo = useCallback(
    (target: number, duration = STEP_MS) => {
      tweenRef.current?.kill();
      const state = { v: offsetRef.current };
      tweenRef.current = gsap.to(state, {
        v: target,
        duration,
        ease: EASE,
        onUpdate: () => {
          offsetRef.current = state.v;
          render();
        },
      });
    },
    [render],
  );

  const goToIndex = useCallback(
    (j: number, duration = STEP_MS) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const slideW = slideWRef.current;
      const n = slideRefs.current.length;
      const totalW = n * slideW;
      if (!totalW) return;
      const raw = j * slideW + slideW / 2 - viewport.clientWidth / 2;
      const diff = gsap.utils.wrap(-totalW / 2, totalW / 2, raw - offsetRef.current);
      tweenTo(offsetRef.current + diff, duration);
    },
    [tweenTo],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      tweenTo(snapOffset(offsetRef.current) + dir * slideWRef.current, STEP_MS);
    },
    [tweenTo, snapOffset],
  );

  const jumpToReal = useCallback(
    (realIndex: number) => {
      if (itemCount < 1) return;
      const front = frontRef.current;
      const base = front >= 0 ? front - (front % itemCount) : 0;
      goToIndex(base + realIndex, 0.38);
    },
    [goToIndex, itemCount],
  );

  const getFrontIndex = useCallback(() => frontRef.current, []);
  const wasDrag = useCallback(() => dragMovedRef.current, []);

  useEffect(() => {
    if (!enabled || itemCount < 1) return;
    const viewport = viewportRef.current;
    const first = slideRefs.current[0];
    if (!viewport || !first) return;

    slideWRef.current = first.offsetWidth;
    offsetRef.current = slideWRef.current / 2 - viewport.clientWidth / 2;
    activeRef.current = -1;
    frontRef.current = -1;
    render();
    setReady(true);

    let wheelLock = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) + Math.abs(e.deltaX) < 6) return;
      const now = Date.now();
      if (now - wheelLock < 280) return;
      wheelLock = now;
      step(e.deltaY + e.deltaX > 0 ? 1 : -1);
    };

    let dragging = false;
    let startX = 0;
    let lastX = 0;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      dragMovedRef.current = false;
      startX = e.clientX;
      lastX = e.clientX;
      tweenRef.current?.kill();
      viewport.setPointerCapture(e.pointerId);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      if (Math.abs(e.clientX - startX) > 8) dragMovedRef.current = true;
      lastX = e.clientX;
      offsetRef.current -= dx;
      render();
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        viewport.releasePointerCapture(e.pointerId);
      } catch {
        /* ok */
      }
      const dx = lastX - startX;
      if (Math.abs(dx) > 40) {
        step(dx < 0 ? 1 : -1);
      } else {
        tweenTo(snapOffset(offsetRef.current), 0.28);
      }
      window.setTimeout(() => {
        dragMovedRef.current = false;
      }, 60);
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

    const onResize = () => {
      if (!slideRefs.current[0]) return;
      slideWRef.current = slideRefs.current[0]!.offsetWidth;
      offsetRef.current = snapOffset(offsetRef.current);
      render();
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("pointerdown", onDown);
    viewport.addEventListener("pointermove", onMove);
    viewport.addEventListener("pointerup", onUp);
    viewport.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);

    return () => {
      tweenRef.current?.kill();
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", onUp);
      viewport.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [enabled, itemCount, render, tweenTo, snapOffset, step]);

  return {
    viewportRef,
    trackRef,
    slideRefs,
    step,
    goToIndex,
    jumpToReal,
    getFrontIndex,
    wasDrag,
    ready,
    markInteract,
  };
}
