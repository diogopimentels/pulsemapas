import type { BmTheme } from "@/hooks/useBmTheme";

/** Light theme → lightmode.png · dark theme → darkmode.png */
export function brandLogoSrc(theme: BmTheme | { dark?: boolean } | boolean = "light") {
  if (typeof theme === "boolean") return theme ? "/darkmode.png" : "/lightmode.png";
  if (typeof theme === "string") return theme === "dark" ? "/darkmode.png" : "/lightmode.png";
  return theme.dark ? "/darkmode.png" : "/lightmode.png";
}

/** Logo da ferramenta ECUmap: light → ecumap.png · dark → ecumap2.png */
export function ecumapLogoSrc(dark: boolean) {
  return dark ? "/ecumap2.png" : "/ecumap.png";
}
