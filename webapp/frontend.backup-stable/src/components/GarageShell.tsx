import type { ReactNode, RefObject } from "react";

type Props = {
  children: ReactNode;
  className?: string;
  rootRef?: RefObject<HTMLDivElement | null>;
};

/** Shared light shell for maker / boards screens. */
export function GarageShell({ children, className = "", rootRef }: Props) {
  return (
    <div ref={rootRef} className={`bm-shell relative flex h-dvh flex-col overflow-hidden ${className}`}>
      <div className="bm-shell__photo" aria-hidden />
      <div className="bm-shell__wash" aria-hidden />
      {children}
    </div>
  );
}
