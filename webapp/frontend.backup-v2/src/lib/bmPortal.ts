import gsap from "gsap";

/** Remove any leftover handoff portals. */
export function clearBmPortals() {
  document.querySelectorAll(".bm-enter-portal").forEach((n) => n.remove());
}

type FlyOpts = {
  portal: HTMLElement;
  left: number;
  top: number;
  width: number;
  height: number;
  duration?: number;
  borderRadius?: number;
  ease?: string;
};

/** Animate a fixed portal into a destination rect. */
export function flyPortal({
  portal,
  left,
  top,
  width,
  height,
  duration = 0.85,
  borderRadius,
  ease = "power3.inOut",
}: FlyOpts): Promise<void> {
  return new Promise((resolve) => {
    const vars: gsap.TweenVars = {
      left,
      top,
      width: Math.max(width, 1),
      height: Math.max(height, 1),
      duration,
      ease,
      onComplete: () => resolve(),
    };
    if (borderRadius != null) vars.borderRadius = borderRadius;
    gsap.to(portal, vars);
  });
}

/** Place portal over a source element (fixed). */
export function pinPortal(portal: HTMLElement, rect: DOMRect, extras?: gsap.TweenVars) {
  gsap.set(portal, {
    position: "fixed",
    left: rect.left,
    top: rect.top,
    width: Math.max(rect.width, 1),
    height: Math.max(rect.height, 1),
    zIndex: 9999,
    margin: 0,
    padding: 0,
    pointerEvents: "none",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    ...extras,
  });
}

/** Soft page construction stagger used on enter. */
export function constructPage(targets: string | Element | Element[], opts?: { delay?: number }) {
  return gsap.fromTo(
    targets,
    { opacity: 0, y: 22, filter: "blur(12px)" },
    {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      duration: 0.62,
      stagger: 0.07,
      ease: "power3.out",
      delay: opts?.delay ?? 0,
      overwrite: true,
    },
  );
}

/** Netflix-like curtain: fade chrome out while a hero element holds focus. */
export function dissolveChrome(targets: string | Element | Element[], opts?: { duration?: number }) {
  return gsap.to(targets, {
    opacity: 0,
    y: -10,
    filter: "blur(10px)",
    duration: opts?.duration ?? 0.38,
    stagger: 0.025,
    ease: "power2.inOut",
    overwrite: true,
  });
}
