import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowLeft, LogOut, Moon, Sun } from "lucide-react";
import { api, clearSession, ecuImageUrl, type EcuBoard, type EcuManual, type EcuTag } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { constructPage, dissolveChrome } from "@/lib/bmPortal";

type Props = {
  manualId: string;
  username: string;
  onBack: () => void;
  onLogout: () => void;
};

export function EcuManualScreen({ manualId, username, onBack, onLogout }: Props) {
  const [manual, setManual] = useState<EcuManual | null>(null);
  const [board, setBoard] = useState<EcuBoard | null>(null);
  const [selected, setSelected] = useState<EcuTag | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  useLayoutEffect(() => {
    if (!rootRef.current) return;
    gsap.set(rootRef.current, { opacity: 1 });
    constructPage(".bm-ecuview__top, .bm-ecuview__hero, .bm-ecuview__stage, .bm-ecuview__side");
  }, [manualId]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .ecuManual(manualId)
      .then((r) => {
        setManual(r);
        setBoard(r.boards[0] ?? null);
        setSelected(null);
      })
      .catch((e) => setError(String(e.message || e)))
      .finally(() => setLoading(false));
  }, [manualId]);

  function back() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    gsap
      .timeline({ onComplete: onBack })
      .add(dissolveChrome(".bm-ecuview__top, .bm-ecuview__hero, .bm-ecuview__stage, .bm-ecuview__side"));
  }

  const tags = board?.tags ?? [];
  const vehicles = useMemo(() => (manual?.items ?? []).slice(0, 12), [manual]);

  return (
    <GarageShell rootRef={rootRef} className="bm-ecuview">
      <header className="bm-ecuview__top relative z-20 flex items-center justify-between gap-2 px-4 py-3 sm:px-7">
        <button type="button" className="bm-boards__back" onClick={back}>
          <ArrowLeft />
          <span className="hidden sm:inline">Manuais</span>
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

      <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-5 sm:px-7">
        <div className="bm-ecuview__hero mb-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.36em] text-[var(--bm-muted)]">
            {manual?.tipo || "Manual"}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--bm-text)] sm:text-4xl">
            {manual?.title || (loading ? "Carregando…" : "Manual")}
          </h1>
          {manual?.subtitle ? (
            <p className="mt-1 text-sm text-[var(--bm-muted)]">{manual.subtitle}</p>
          ) : null}
        </div>

        {error && (
          <div className="mx-auto mb-4 max-w-md rounded-lg border border-red-200/80 bg-red-50/90 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="bm-ecuview__stage flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--bm-line)] bg-[color-mix(in_srgb,var(--bm-bg)_72%,transparent)]">
            {manual && manual.boards.length > 1 && (
              <div className="flex flex-wrap gap-1 border-b border-[var(--bm-line)] p-2">
                {manual.boards.map((b) => (
                  <button
                    key={b.img}
                    type="button"
                    className={`rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide ${
                      board?.img === b.img
                        ? "bg-[var(--bm-text)] text-[var(--bm-bg)]"
                        : "text-[var(--bm-muted)] hover:bg-[var(--bm-hover)]"
                    }`}
                    onClick={() => {
                      setBoard(b);
                      setSelected(null);
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto p-3">
              {board?.image_url ? (
                <EcuOverlay
                  board={board}
                  selected={selected}
                  onSelect={setSelected}
                />
              ) : (
                <p className="p-8 text-center text-sm text-[var(--bm-muted)]">
                  {loading ? "Carregando mapa…" : "Imagem indisponível"}
                </p>
              )}
            </div>
          </section>

          <aside className="bm-ecuview__side min-h-0 overflow-y-auto rounded-2xl border border-[var(--bm-line)] bg-[color-mix(in_srgb,var(--bm-bg)_72%,transparent)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--bm-muted)]">
              {selected ? "Ponto selecionado" : "Aplicação"}
            </p>
            {selected ? (
              <p className="mt-3 text-sm leading-6 text-[var(--bm-text)]">{selected.label}</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-[var(--bm-muted)]">
                {vehicles.map((v, i) => (
                  <li key={`${v.modelo}-${i}`}>
                    <span className="text-[var(--bm-text)]">{v.modelo}</span>
                    {v.ano_texto ? ` · ${v.ano_texto}` : ""}
                  </li>
                ))}
                {!vehicles.length && <li>Sem veículos cadastrados</li>}
              </ul>
            )}
            {tags.length ? (
              <p className="mt-4 text-[11px] text-[var(--bm-muted)]">
                {tags.length} ponto{tags.length === 1 ? "" : "s"} no mapa — toque para ler
              </p>
            ) : null}
          </aside>
        </div>
      </main>
    </GarageShell>
  );
}

function EcuOverlay({
  board,
  selected,
  onSelect,
}: {
  board: EcuBoard;
  selected: EcuTag | null;
  onSelect: (tag: EcuTag | null) => void;
}) {
  const w = board.ref_w || 1;
  const h = board.ref_h || 1;
  return (
    <div className="bm-ecu-overlay relative mx-auto w-full max-w-full">
      <img
        src={ecuImageUrl(board.image_url)}
        alt={board.label}
        className="block h-auto w-full rounded-xl"
      />
      {board.tags.map((tag, i) => {
        const box = tag.box;
        if (!box) return null;
        const active = selected?.id === tag.id && tag.id != null;
        return (
          <button
            key={tag.id ?? i}
            type="button"
            className={`bm-ecu-hotspot ${active ? "is-on" : ""}`}
            style={{
              top: `${(box.top / h) * 100}%`,
              left: `${(box.left / w) * 100}%`,
              width: `${(box.width / w) * 100}%`,
              height: `${(box.height / h) * 100}%`,
            }}
            title={tag.label}
            onClick={() => onSelect(active ? null : tag)}
          />
        );
      })}
    </div>
  );
}
