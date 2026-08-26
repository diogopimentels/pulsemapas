import { useCallback, useEffect, useRef } from "react";
import gsap from "gsap";

type Options = {
  enabled: boolean;
  itemCount: number;
  onActiveChange: (index: number) => void;
  autoplayMs?: number;
  idleBeforeAutoplayMs?: number;
};

const EASE = "expo.out";

/**
 * Infinite coverflow slider driven by a GSAP offset tween.
 * Slides are absolute; transforms are written imperatively for 60fps.
 */
export function useInfiniteSlider({
  enabled,
  itemCount,
  onActiveChange,
  autoplayMs = 5600,
  idleBeforeAutoplayMs = 5500,
}: Options) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const offsetRef = useRef(0);
  const slideWRef = useRef(1);
  const activeRef = useRef(-1);
  const frontRef = useRef(-1);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const lastInteractRef = useRef(Date.now());
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;

  const markInteract = useCallback(() => {
    lastInteractRef.current = Date.now();
  }, []);

  const render = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const slides = slideRefs.current;
    const slideW = slideWRef.current;
    const n = slides.length;
    if (!n || !slideW) return;

    const totalW = n * slideW;
    const cx = viewport.clientWidth / 2;
    const wrap = gsap.utils.wrap(-slideW * 1.4, totalW - slideW * 1.4);
    const offset = offsetRef.current;

    let best = 0;
    let bestD = Infinity;

    for (let j = 0; j < n; j++) {
      const el = slides[j];
      if (!el) continue;
      const x = wrap(j * slideW - offset);
      const d = x + slideW / 2 - cx;
      const ad = Math.abs(d);
      const t = Math.max(0, 1 - ad / (slideW * 1.25));
      const scale = 0.7 + 0.3 * t;
      const opacity = 0.32 + 0.68 * t;
      const y = (1 - t) * 10;
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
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
    (target: number, duration = 1.05) => {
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
    (j: number, duration = 1.05) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const slideW = slideWRef.current;
      const n = slideRefs.current.length;
      const totalW = n * slideW;
      if (!totalW) return;
      const raw = j * slideW + slideW / 2 - viewport.clientWidth / 2;
      const diff = gsap.utils.wrap(-totalW / 2, totalW / 2, raw - offsetRef.current);
      markInteract();
      tweenTo(offsetRef.current + diff, duration);
    },
    [tweenTo, markInteract],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      markInteract();
      tweenTo(snapOffset(offsetRef.current) + dir * slideWRef.current, 1.05);
    },
    [tweenTo, snapOffset, markInteract],
  );

  const getFrontIndex = useCallback(() => frontRef.current, []);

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

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let wheelTimer = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      markInteract();
      tweenRef.current?.kill();
      offsetRef.current += (e.deltaY + e.deltaX) * 0.95;
      render();
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => tweenTo(snapOffset(offsetRef.current), 0.95), 120);
    };

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastT = 0;
    let vel = 0;
    let suppressClick = false;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastT = performance.now();
      vel = 0;
      markInteract();
      tweenRef.current?.kill();
      viewport.setPointerCapture(e.pointerId);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX;
      if (Math.abs(dx) > 4) moved = true;
      const dt = Math.max(1, now - lastT);
      vel = 0.78 * vel + 0.22 * (dx / dt);
      lastX = e.clientX;
      lastT = now;
      offsetRef.current -= dx;
      render();
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      markInteract();
      try {
        viewport.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      const throwDist = Math.max(-slideWRef.current * 2.2, Math.min(slideWRef.current * 2.2, -vel * 240));
      tweenTo(snapOffset(offsetRef.current + throwDist), 1.15);
      if (moved) {
        suppressClick = true;
        window.setTimeout(() => {
          suppressClick = false;
        }, 50);
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressClick) {
        e.stopPropagation();
        e.preventDefault();
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
    };

    const autoplay = reduceMotion
      ? 0
      : window.setInterval(() => {
          if (dragging) return;
          if (Date.now() - lastInteractRef.current < idleBeforeAutoplayMs) return;
          tweenTo(snapOffset(offsetRef.current) + slideWRef.current, 1.35);
        }, autoplayMs);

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
    viewport.addEventListener("click", onClickCapture, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);

    return () => {
      if (autoplay) window.clearInterval(autoplay);
      window.clearTimeout(wheelTimer);
      tweenRef.current?.kill();
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", onUp);
      viewport.removeEventListener("pointercancel", onUp);
      viewport.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [
    enabled,
    itemCount,
    render,
    tweenTo,
    snapOffset,
    step,
    markInteract,
    autoplayMs,
    idleBeforeAutoplayMs,
  ]);

  return {
    viewportRef,
    slideRefs,
    goToIndex,
    step,
    getFrontIndex,
    markInteract,
  };
}
