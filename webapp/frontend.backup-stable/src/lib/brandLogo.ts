import type { BmTheme } from "@/hooks/useBmTheme";

/** Brand mark asset — light uses the alternate mark. */
export function brandLogoSrc(theme: BmTheme | { dark?: boolean } | boolean = "light") {
  if (typeof theme === "boolean") return theme ? "/brasilmapas.png" : "/brasilmapas2.png";
  if (typeof theme === "string") return theme === "dark" ? "/brasilmapas.png" : "/brasilmapas2.png";
  return theme.dark ? "/brasilmapas.png" : "/brasilmapas2.png";
}
