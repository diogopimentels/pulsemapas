import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowLeft, ArrowRight, LogOut, Moon, Search, Sun } from "lucide-react";
import { api, clearSession, ecuImageUrl, type EcuBrand, type EcuManualListItem } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { constructPage, dissolveChrome } from "@/lib/bmPortal";

type Props = {
  username: string;
  onBack: () => void;
  onLogout: () => void;
  onOpenManual: (manualId: string, title: string) => void;
};

export function EcuWorldScreen({ username, onBack, onLogout, onOpenManual }: Props) {
  const [brands, setBrands] = useState<EcuBrand[]>([]);
  const [marca, setMarca] = useState<EcuBrand | null>(null);
  const [items, setItems] = useState<EcuManualListItem[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  useLayoutEffect(() => {
    if (!rootRef.current) return;
    gsap.set(rootRef.current, { opacity: 1 });
    constructPage(".bm-ecuworld__top, .bm-ecuworld__hero, .bm-ecuworld__search, .bm-ecuworld__grid, .bm-ecuworld__hint");
  }, [marca]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    if (!marca) {
      api
        .ecuBrands()
        .then((r) => setBrands(r.items))
        .catch((e) => setError(String(e.message || e)))
        .finally(() => setLoading(false));
      return;
    }
    api
      .ecuManuals({ marca: marca.name, q: q.trim() || undefined })
      .then((r) => setItems(r.items))
      .catch((e) => setError(String(e.message || e)))
      .finally(() => setLoading(false));
  }, [marca, q]);

  function leave(then: () => void) {
    if (leavingRef.current) return;
    leavingRef.current = true;
    gsap
      .timeline({ onComplete: then })
      .add(dissolveChrome(".bm-ecuworld__top, .bm-ecuworld__hero, .bm-ecuworld__search, .bm-ecuworld__grid, .bm-ecuworld__hint"));
  }

  function back() {
    if (marca) {
      setMarca(null);
      setQ("");
      setItems([]);
      return;
    }
    leave(onBack);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <GarageShell rootRef={rootRef} className="bm-ecuworld">
      <header className="bm-ecuworld__top relative z-20 flex items-center justify-between gap-2 px-4 py-3 sm:px-7">
        <button type="button" className="bm-boards__back" onClick={back}>
          <ArrowLeft />
          <span className="hidden sm:inline">{marca ? "Montadoras" : "Ferramentas"}</span>
        </button>
        <div className="flex items-center gap-1">
          <span className="mr-1 hidden text-[11px] tracking-wide text-[var(--bm-muted)] sm:inline">{username}</span>
          <Button
            variant="ghost"
            size="icon"
            className="text-[var(--bm-muted)] hover:bg-[var(--bm-hover)] hover:text-[var(--bm-text)]"
            aria-label={dark ? "Modo claro" : "Modo escuro"}
            onClick={toggle}
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-[var(--bm-muted)] hover:bg-[var(--bm-hover)] hover:text-[var(--bm-text)]"
            onClick={() => {
              clearSession();
              onLogout();
            }}
          >
            <LogOut className="size-3.5" />
            Sair
          </Button>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col">
        <div className="bm-ecuworld__hero flex flex-col items-center gap-2 px-5 pt-1 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.36em] text-[var(--bm-muted)]">
            ECU World
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-[var(--bm-text)] sm:text-5xl">
            {marca ? marca.name : "Reparos"}
          </h1>
          <p className="text-sm text-[var(--bm-muted)]">
            {marca
              ? loading
                ? "Carregando…"
                : `${items.length} manual${items.length === 1 ? "" : "is"}`
              : loading
                ? "Carregando…"
                : `${brands.length} montadoras`}
          </p>
        </div>

        {marca ? (
          <div className="bm-ecuworld__search mx-auto mt-4 w-full max-w-md px-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--bm-muted)] opacity-50" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar ECU, modelo, sistema…"
                autoComplete="off"
                className="bm-input bm-input--ghost h-9 w-full rounded-full pl-9 pr-3 text-sm"
              />
            </div>
          </div>
        ) : (
          <div className="bm-ecuworld__search mx-auto mt-4 w-full max-w-md px-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--bm-muted)] opacity-50" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filtrar montadora…"
                autoComplete="off"
                className="bm-input bm-input--ghost h-9 w-full rounded-full pl-9 pr-3 text-sm"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mx-auto mt-4 max-w-md rounded-lg border border-red-200/80 bg-red-50/90 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bm-ecuworld__grid min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-5 sm:px-7">
          {!marca ? (
            <div className="mx-auto grid w-full max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {loading && Array.from({ length: 12 }).map((_, i) => <div key={i} className="bm-ecu-skel h-28" />)}
              {!loading &&
                brands
                  .filter((b) => !q.trim() || b.name.toLowerCase().includes(q.trim().toLowerCase()))
                  .map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      className="bm-ecu-brand"
                      onClick={() => {
                        setQ("");
                        setMarca(b);
                      }}
                    >
                      {b.logo ? (
                        <img src={ecuImageUrl(b.logo)} alt="" className="bm-ecu-brand__logo" />
                      ) : (
                        <span className="bm-ecu-brand__fallback">{b.name.slice(0, 1)}</span>
                      )}
                      <span className="bm-ecu-brand__name">{b.name}</span>
                      <span className="bm-ecu-brand__n">{b.count}</span>
                    </button>
                  ))}
            </div>
          ) : (
            <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {loading && Array.from({ length: 9 }).map((_, i) => <div key={i} className="bm-ecu-skel h-[6.25rem]" />)}
              {!loading &&
                items.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className="bm-ecu-slot group text-left"
                    onClick={() => onOpenManual(it.manual_id, it.title)}
                  >
                    <div className="bm-ecu-slot__top">
                      <p className="bm-ecu-slot__cat">{it.tipo || "Manual"}</p>
                      <span className="bm-ecu-slot__pts">{it.vehicles}</span>
                    </div>
                    <p className="bm-ecu-slot__title">{it.title}</p>
                    <p className="bm-ecu-slot__meta">
                      {it.models.slice(0, 2).join(" · ") || it.subtitle}
                    </p>
                    <span className="bm-ecu-slot__cta">
                      Abrir manual
                      <ArrowRight className="size-3.5" />
                    </span>
                  </button>
                ))}
            </div>
          )}
          {!loading && marca && !items.length && (
            <p className="mt-12 text-center text-sm text-[var(--bm-muted)]">Nenhum manual encontrado</p>
          )}
        </div>

        <div className="bm-ecuworld__hint relative z-20 px-5 pb-6 pt-1 text-center sm:pb-8">
          <p className="text-[11px] text-[var(--bm-muted)]">
            {marca ? "Toque no manual para abrir · Esc volta" : "Toque na montadora · Esc volta ao hub"}
          </p>
        </div>
      </main>
    </GarageShell>
  );
}
