import { useCallback, useEffect, useState } from "react";

const KEY = "bm_theme";

export type BmTheme = "light" | "dark";

function readTheme(): BmTheme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Apply theme before paint — avoids light↔dark flash on remount/navigation. */
export function applyBmTheme(theme: BmTheme) {
  document.documentElement.dataset.bmTheme = theme;
  document.documentElement.style.colorScheme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* ignore */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#0c0d0f" : "#f3f4f6");
}

// Sync as soon as this module loads (before React paint of garage screens)
if (typeof document !== "undefined") {
  applyBmTheme(readTheme());
}

export function useBmTheme() {
  const [theme, setTheme] = useState<BmTheme>(() => readTheme());

  useEffect(() => {
    applyBmTheme(theme);
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next: BmTheme = t === "dark" ? "light" : "dark";
      applyBmTheme(next); // immediate — don't wait for useEffect
      return next;
    });
  }, []);

  return { theme, dark: theme === "dark", toggle, setTheme };
}
