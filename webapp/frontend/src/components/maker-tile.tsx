import type { Montadora } from "@/api";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function MakerTile({
  maker,
  onClick,
  compact = false,
}: {
  maker: Montadora;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex flex-col items-center gap-3 rounded-xl border bg-card p-4 text-center transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact && "flex-row items-center justify-between gap-3 p-3 text-left",
      )}
    >
      {!compact && (
        <div className="flex h-14 w-full items-center justify-center">
          {maker.logo ? (
            <img src={maker.logo} alt="" className="max-h-12 max-w-[5.5rem] object-contain" loading="lazy" />
          ) : (
            <span className="flex size-10 items-center justify-center rounded-lg border bg-muted text-sm font-semibold text-muted-foreground">
              {maker.name.slice(0, 1)}
            </span>
          )}
        </div>
      )}
      <div className={cn("w-full space-y-1", compact && "min-w-0 flex-1")}>
        <p className={cn("truncate text-sm font-medium", compact && "text-left")}>{maker.name}</p>
        {!compact && <p className="text-xs text-muted-foreground">{maker.count} mapas</p>}
      </div>
      {compact && <Badge variant="secondary">{maker.count}</Badge>}
    </button>
  );
}
