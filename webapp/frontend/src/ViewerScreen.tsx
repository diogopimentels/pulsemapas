import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowLeft, ChevronsUpDown, LogOut, Moon, Search, Sun, X } from "lucide-react";
import {
  api,
  boardImageUrl,
  clearSession,
  type BoardDetail,
  type BoardListItem,
  type Label,
  type Montadora,
} from "@/api";
import { BoardCanvas, kindOf, type Toggles } from "@/BoardCanvas";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { ecumapLogoSrc } from "@/lib/brandLogo";
import { clearBmPortals, constructPage } from "@/lib/bmPortal";
import { cn } from "@/lib/utils";

const LAYER_OPTS = [
  ["jumpers", "Circuitos"],
  ["regions", "Componentes"],
  ["texts", "Legendas"],
  ["pads", "Pinos"],
  ["other", "Mais"],
] as const;

type Props = {
  maker: Montadora;
  initialBoardId: number;
  onBack: () => void;
  onLogout: () => void;
};

export function ViewerScreen({ maker, initialBoardId, onBack, onLogout }: Props) {
  const [items, setItems] = useState<BoardListItem[]>([]);
  const [q, setQ] = useState("");
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [selected, setSelected] = useState<Label | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [toggles, setToggles] = useState<Toggles>({
    jumpers: true,
    regions: true,
    texts: true,
    pads: true,
    other: true,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const leavingRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  // Quantidade por camada — chips sem conteúdo nem aparecem
  const layerCounts = useMemo(() => {
    const c: Record<keyof Toggles, number> = { jumpers: 0, regions: 0, texts: 0, pads: 0, other: 0 };
    for (const L of board?.labels ?? []) c[kindOf(L.type)]++;
    return c;
  }, [board]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const entered = sessionStorage.getItem("bm_enter_board") === "1";
    if (entered) sessionStorage.removeItem("bm_enter_board");

    const portal = document.querySelector(".bm-enter-portal") as HTMLElement | null;
    const stage = stageRef.current;

    gsap.set(root, { opacity: 1 });

    if (entered && portal && stage) {
      gsap.set(".bm-viewer__top, .bm-viewer__layers, .bm-viewer__foot, .bm-viewer__stage-inner", {
        opacity: 0,
      });

      const settle = () => {
        const dest = stage.getBoundingClientRect();
        gsap.set(portal, {
          left: dest.left,
          top: dest.top,
          width: Math.max(dest.width, 1),
          height: Math.max(dest.height, 1),
          borderRadius: 24,
        });
        gsap.to(portal, {
          opacity: 0,
          duration: 0.22,
          ease: "power2.out",
          onComplete: () => portal.remove(),
        });
        constructPage(".bm-viewer__top, .bm-viewer__layers, .bm-viewer__stage-inner, .bm-viewer__foot", {
          delay: 0.05,
        });
      };

      requestAnimationFrame(settle);
      return;
    }

    portal?.remove();
    constructPage(".bm-viewer__top, .bm-viewer__layers, .bm-viewer__stage, .bm-viewer__foot");
  }, []);

  useEffect(() => {
    setSelected(null);
    setQ("");
    setPickerOpen(false);
    void openBoard(initialBoardId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maker.slug, initialBoardId]);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .boards({ q: q || undefined, montadora: maker.slug, limit: 400 })
        .then((r) => setItems(r.items))
        .catch((e) => {
          if (String(e.message) === "UNAUTHORIZED") {
            clearSession();
            onLogout();
            return;
          }
          setError(String(e.message || e));
        });
    }, 160);
    return () => clearTimeout(t);
  }, [q, maker.slug, onLogout]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (pickerOpen) {
        e.preventDefault();
        setPickerOpen(false);
        return;
      }
      if (selected) {
        e.preventDefault();
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen, selected]);

  useEffect(() => {
    const el = inspectorRef.current;
    if (!el) return;
    if (selected) {
      gsap.fromTo(
        el,
        { x: 28, opacity: 0, filter: "blur(8px)" },
        { x: 0, opacity: 1, filter: "blur(0px)", duration: 0.4, ease: "power2.out", overwrite: true },
      );
    }
  }, [selected?.id]);

  async function openBoard(id: number) {
    setLoadingBoard(true);
    setSelected(null);
    const img = new Image();
    img.decoding = "async";
    img.src = boardImageUrl(id);
    try {
      const detail = await api.board(id);
      setBoard(detail);
      setPickerOpen(false);
    } catch (e) {
      if (String((e as Error).message) === "UNAUTHORIZED") {
        clearSession();
        onLogout();
        return;
      }
      setError(String((e as Error).message || e));
    } finally {
      setLoadingBoard(false);
    }
  }

  function back() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    clearBmPortals();
    gsap.to(".bm-viewer__top, .bm-viewer__layers, .bm-viewer__stage, .bm-viewer__foot, .bm-viewer__inspector, .bm-viewer__sheet", {
      opacity: 0,
      y: 10,
      filter: "blur(8px)",
      duration: 0.32,
      stagger: 0.03,
      ease: "power2.inOut",
      onComplete: onBack,
    });
  }

  const selectedTitle =
    selected?.title?.trim() ||
    selected?.text?.trim() ||
    selected?.description?.trim() ||
    selected?.net?.trim() ||
    null;

  return (
    <GarageShell rootRef={rootRef} className="bm-viewer">
      <div className="bm-viewer__layout">
        {/* Top bar — identity + actions */}
        <header className="bm-viewer__top">
          <div className="bm-viewer__top-left">
            <button type="button" className="bm-viewer__icon-btn" onClick={back} aria-label="Voltar às ECUs">
              <ArrowLeft />
            </button>

            <div className="bm-viewer__identity">
              {maker.logo ? (
                <img src={maker.logo} alt="" className="bm-viewer__maker-logo" />
              ) : (
                <span className="bm-viewer__maker-fallback">{maker.name.slice(0, 1)}</span>
              )}
              <div className="min-w-0">
                <p className="bm-viewer__eyebrow">{maker.name}</p>
                <h1 className="bm-viewer__title">{board?.solucion || "Abrindo mapa…"}</h1>
                {board?.sub_categoria && <p className="bm-viewer__sub">{board.sub_categoria}</p>}
              </div>
            </div>
          </div>

          <div className="bm-viewer__top-brand">
            <img
              src={ecumapLogoSrc(dark)}
              alt="ECUmap"
              draggable={false}
              className="bm-viewer__brand-logo"
            />
          </div>

          <div className="bm-viewer__actions">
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
              className="hidden text-[var(--bm-muted)] hover:bg-[var(--bm-hover)] hover:text-[var(--bm-text)] sm:inline-flex"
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

        {/* Camadas — só as que existem nesta placa */}
        <div className="bm-viewer__layers" role="toolbar" aria-label="Camadas do mapa">
          {LAYER_OPTS.filter(([key]) => layerCounts[key] > 0).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={cn("bm-viewer__chip", toggles[key] && "is-on")}
              onClick={() => setToggles((t) => ({ ...t, [key]: !t[key] }))}
            >
              {label}
              <span className="bm-viewer__chip-n">{layerCounts[key]}</span>
            </button>
          ))}
        </div>

        {/* Map stage */}
        <section ref={stageRef} className={cn("bm-viewer__stage", selected && "has-inspector")}>
          <div className="bm-viewer__stage-inner">
            {error && !board && (
              <div className="bm-viewer__error">{error}</div>
            )}
            {board ? (
              <BoardCanvas
                labels={board.labels}
                imageUrl={boardImageUrl(board.id)}
                toggles={toggles}
                selectedId={selected?.id ?? null}
                onSelect={(L) => setSelected(L)}
              />
            ) : (
              <div className="bm-viewer__empty">Carregando mapa…</div>
            )}
            {loadingBoard && <div className="bm-viewer__toast">Abrindo…</div>}
          </div>
        </section>

        {/* Inspector — right rail when a component is selected */}
        {selected && selectedTitle && (
          <aside ref={inspectorRef} className="bm-viewer__inspector">
            <div className="bm-viewer__inspector-head">
              <p className="bm-viewer__eyebrow">Componente</p>
              <button
                type="button"
                className="bm-viewer__icon-btn bm-viewer__icon-btn--sm"
                aria-label="Fechar"
                onClick={() => setSelected(null)}
              >
                <X />
              </button>
            </div>
            <h2 className="bm-viewer__inspector-title">{selectedTitle}</h2>
            {selected.description?.trim() && selected.description.trim() !== selectedTitle && (
              <p className="bm-viewer__inspector-body">{selected.description}</p>
            )}
            {selected.net_label && (
              <p className="bm-viewer__inspector-meta">Circuito · {selected.net_label}</p>
            )}
          </aside>
        )}

        {/* Footer — switch board */}
        <footer className="bm-viewer__foot">
          <button
            type="button"
            className="bm-viewer__switch"
            onClick={() => setPickerOpen(true)}
            aria-haspopup="dialog"
          >
            <span className="bm-viewer__switch-copy">
              <span className="bm-viewer__eyebrow">Trocar placa</span>
              <span className="bm-viewer__switch-name">
                {board?.solucion || "Selecionar ECU"}
                {items.length ? ` · ${items.length}` : ""}
              </span>
            </span>
            <ChevronsUpDown className="size-4 opacity-60" />
          </button>
        </footer>
      </div>

      {/* Board picker sheet */}
      {pickerOpen && (
        <div className="bm-viewer__sheet" role="dialog" aria-modal="true" aria-label="Escolher placa">
          <button
            type="button"
            className="bm-viewer__sheet-scrim"
            aria-label="Fechar"
            onClick={() => setPickerOpen(false)}
          />
          <div className="bm-viewer__sheet-panel">
            <div className="bm-viewer__sheet-head">
              <div>
                <p className="bm-viewer__eyebrow">Placas · {maker.name}</p>
                <h2 className="bm-viewer__sheet-title">Escolha a ECU</h2>
              </div>
              <button
                type="button"
                className="bm-viewer__icon-btn"
                aria-label="Fechar"
                onClick={() => setPickerOpen(false)}
              >
                <X />
              </button>
            </div>

            <div className="bm-viewer__sheet-search">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--bm-muted)] opacity-50" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar ECU, modelo, sistema…"
                autoComplete="off"
                autoFocus
                className="bm-input bm-input--ghost h-11 w-full rounded-full pl-10 pr-4 text-sm"
              />
            </div>

            <div className="bm-viewer__sheet-list">
              {items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => void openBoard(it.id)}
                  className={cn("bm-viewer__pick", board?.id === it.id && "is-active")}
                >
                  <span className="bm-viewer__pick-cat">{it.sub_categoria}</span>
                  <span className="bm-viewer__pick-name">{it.solucion}</span>
                  <span className="bm-viewer__pick-meta">{it.label_count} pts</span>
                </button>
              ))}
              {!items.length && (
                <p className="py-10 text-center text-sm text-[var(--bm-muted)]">Nenhuma placa encontrada</p>
              )}
            </div>
          </div>
        </div>
      )}
    </GarageShell>
  );
}
