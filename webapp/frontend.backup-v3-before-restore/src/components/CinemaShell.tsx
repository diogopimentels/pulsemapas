import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
};

/**
 * Persistent cinematic atmosphere — never remounts between screens,
 * so the world feels continuous (Netflix-style immersion).
 */
export function CinemaShell({ children }: Props) {
  return (
    <div className="bm-cinema">
      <div className="bm-cinema__photo" aria-hidden />
      <div className="bm-cinema__grid" aria-hidden />
      <div className="bm-cinema__signal" aria-hidden />
      <div className="bm-cinema__sweep" aria-hidden />
      <div className="bm-cinema__grain" aria-hidden />
      <div className="bm-cinema__wash" aria-hidden />
      <div className="bm-cinema__vignette" aria-hidden />
      <div className="bm-cinema__stage">{children}</div>
    </div>
  );
}
