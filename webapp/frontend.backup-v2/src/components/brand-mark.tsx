import { cn } from "@/lib/utils";
import { brandLogoSrc } from "@/lib/brandLogo";
import { useBmTheme } from "@/hooks/useBmTheme";

export function BrandMark({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const { dark } = useBmTheme();
  const img = size === "lg" ? "h-16 w-auto" : size === "sm" ? "h-8 w-auto" : "h-11 w-auto";
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <img src={brandLogoSrc(dark)} alt="" className={cn(img, "object-contain")} />
      <div className="min-w-0">
        <p className="truncate text-base font-semibold tracking-tight sm:text-lg">Brasil Mapas</p>
        <p className="truncate text-xs text-muted-foreground">Pinouts e mapas de ECU</p>
      </div>
    </div>
  );
}
