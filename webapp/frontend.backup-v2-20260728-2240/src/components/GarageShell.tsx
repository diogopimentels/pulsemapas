import type { ReactNode, RefObject } from "react";

type Props = {
  children: ReactNode;
  className?: string;
  rootRef?: RefObject<HTMLDivElement | null>;
};

/** Scene layer inside CinemaShell (no ambient — that lives on CinemaShell). */
export function GarageShell({ children, className = "", rootRef }: Props) {
  return (
    <div ref={rootRef} className={`bm-scene relative flex h-dvh flex-col overflow-hidden ${className}`}>
      {children}
    </div>
  );
}
