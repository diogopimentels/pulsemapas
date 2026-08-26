import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowLeft, LogOut, Moon, Search, Sun } from "lucide-react";
import { api, clearSession, type BoardListItem, type Montadora } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { clearBmPortals, constructPage } from "@/lib/bmPortal";

type Props = {
  maker: Montadora;
  username: string;
  onPick: (boardId: number) => void;
  onBack: () => void;
  onLogout: () => void;
};

export function BoardsScreen({ maker, username, onPick, onBack, onLogout }: Props) {
  const [items, setItems] = useState<BoardListItem[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const heroLogoRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const metaRef = useRef<HTMLParagraphElement>(null);
  const leavingRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const entered = sessionStorage.getItem("bm_enter_maker") === "1";
    if (entered) sessionStorage.removeItem("bm_enter_maker");

    const portal = document.querySelector(".bm-enter-portal") as HTMLElement | null;
    const hero = heroLogoRef.current;

    if (entered && portal && hero) {
      gsap.set(root, { opacity: 1 });
      gsap.set(hero, { opacity: 0 });
      gsap.set(".bm-boards__bar, .bm-boards__hero-copy, .bm-boards__search, .bm-boards__hint", {
        opacity: 0,
      });

      const settle = () => {
        const dest = hero.getBoundingClientRect();
        gsap.set(portal, {
          left: dest.left,
          top: dest.top,
          width: Math.max(dest.width, 1),
          height: Math.max(dest.height, 1),
        });
        gsap.set(hero, { opacity: 1 });
        gsap.to(portal, {
          opacity: 0,
          duration: 0.18,
          ease: "power2.out",
          onComplete: () => portal.remove(),
        });
        constructPage(".bm-boards__bar, .bm-boards__hero-copy, .bm-boards__search, .bm-boards__hint", {
          delay: 0.05,
        });
      };

      requestAnimationFrame(settle);
      return;
    }

    portal?.remove();
    gsap.set(root, { opacity: 1 });
    constructPage(".bm-boards__bar, .bm-boards__hero, .bm-boards__search, .bm-boards__hint");
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .boards({ q: q || undefined, montadora: maker.slug, limit: 400 })
        .then((r) => {
          setItems(r.items);
          setLoading(false);
        })
        .catch((e) => {
          if (String(e.message) === "UNAUTHORIZED") {
            clearSession();
            onLogout();
            return;
          }
          setError(String(e.message || e));
          setLoading(false);
        });
    }, 150);
    return () => clearTimeout(t);
  }, [q, maker.slug, onLogout]);

  useEffect(() => {
    const wrap = gridRef.current;
    if (!wrap) return;
    // Parent must stay visible — only animate cards
    gsap.set(wrap, { clearProps: "opacity,filter,transform" });
    const kids = wrap.children;
    if (!kids.length) return;
    gsap.fromTo(
      kids,
      { y: 22, opacity: 0, filter: "blur(8px)" },
      {
        y: 0,
        opacity: 1,
        filter: "blur(0px)",
        duration: 0.48,
        stagger: 0.028,
        ease: "power2.out",
        overwrite: true,
      },
    );
    if (metaRef.current) {
      gsap.fromTo(
        metaRef.current,
        { opacity: 0, y: 6, filter: "blur(4px)" },
        { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.35, ease: "power2.out", overwrite: true },
      );
    }
  }, [loading, items]);

  function pick(id: number, el?: HTMLElement | null) {
    if (leavingRef.current) return;
    leavingRef.current = true;
    sessionStorage.setItem("bm_enter_board", "1");

    const root = rootRef.current;
    const finish = () => onPick(id);

    const safety = window.setTimeout(() => {
      clearBmPortals();
      finish();
    }, 1200);

    if (!root || !el) {
      window.clearTimeout(safety);
      finish();
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) {
      window.clearTimeout(safety);
      finish();
      return;
    }

    clearBmPortals();

    const title = el.querySelector(".bm-ecu-slot__title")?.textContent?.trim() || "ECU";
    const cat = el.querySelector(".bm-ecu-slot__cat")?.textContent?.trim() || "";

    const portal = document.createElement("div");
    portal.className = "bm-enter-portal bm-enter-portal--board";
    const card = document.createElement("div");
    card.className = "bm-enter-portal__card";
    const eye = document.createElement("p");
    eye.className = "bm-enter-portal__eyebrow";
    eye.textContent = cat;
    const h = document.createElement("p");
    h.className = "bm-enter-portal__title";
    h.textContent = title;
    const cta = document.createElement("p");
    cta.className = "bm-enter-portal__cta";
    cta.textContent = "Abrindo mapa…";
    card.append(eye, h, cta);
    portal.appendChild(card);
    document.body.appendChild(portal);

    gsap.set(portal, {
      position: "fixed",
      left: rect.left,
      top: rect.top,
      width: Math.max(rect.width, 1),
      height: Math.max(rect.height, 1),
      zIndex: 9999,
      margin: 0,
      padding: 0,
      overflow: "hidden",
      borderRadius: 18,
      pointerEvents: "none",
    });

    const pad = window.matchMedia("(min-width: 768px)").matches ? 24 : 14;
    const destTop = 118;
    const destBottom = 88;
    const destLeft = pad;
    const destWidth = window.innerWidth - pad * 2;
    const destHeight = window.innerHeight - destTop - destBottom;

    const others = Array.from(root.querySelectorAll<HTMLElement>(".bm-ecu-slot")).filter((n) => n !== el);
    const chrome = root.querySelectorAll(
      "header, .bm-boards__hero, .bm-boards__search, .bm-boards__hint",
    );

    gsap
      .timeline({
        onComplete: () => {
          window.clearTimeout(safety);
          finish();
        },
      })
      .to(chrome, { opacity: 0, y: -8, filter: "blur(6px)", duration: 0.28, ease: "power2.out" }, 0)
      .to(
        others,
        { opacity: 0, y: 12, filter: "blur(8px)", duration: 0.28, stagger: 0.01, ease: "power2.in" },
        0,
      )
      .to(el, { opacity: 0, duration: 0.12 }, 0)
      .to(
        portal,
        {
          left: destLeft,
          top: destTop,
          width: destWidth,
          height: Math.max(destHeight, 120),
          borderRadius: 22,
          duration: 0.72,
          ease: "power3.inOut",
        },
        0.05,
      )
      .to(
        portal.querySelector(".bm-enter-portal__card"),
        { opacity: 0.35, scale: 0.98, duration: 0.35, ease: "power2.inOut" },
        0.35,
      );
  }

  function back() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    clearBmPortals();
    const root = rootRef.current;
    if (!root) {
      onBack();
      return;
    }
    gsap.to(
      root.querySelectorAll(
        ".bm-boards__bar, .bm-boards__hero, .bm-boards__search, .bm-boards__grid-wrap, .bm-boards__hint",
      ),
      {
        opacity: 0,
        y: 10,
        filter: "blur(8px)",
        duration: 0.35,
        stagger: 0.03,
        ease: "power2.inOut",
        onComplete: onBack,
      },
    );
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || leavingRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const countLabel = loading
    ? "Carregando…"
    : items.length
      ? `${String(items.length).padStart(2, "0")} ECU${items.length === 1 ? "" : "s"}`
      : "Nenhuma ECU";

  return (
    <GarageShell rootRef={rootRef} className="bm-boards bm-boards--bay">
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 py-3 sm:px-7">
        <button type="button" className="bm-boards__back" aria-label="Voltar às montadoras" onClick={back}>
          <ArrowLeft />
          <span className="hidden sm:inline">Canais</span>
        </button>

        <div className="bm-boards__bar flex items-center gap-1">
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
        <div className="bm-boards__hero px-5 pt-2 sm:px-8 sm:pt-3">
          <div className="bm-boards__hero-frame">
            {maker.logo ? (
              <img
                ref={(el) => {
                  heroLogoRef.current = el;
                }}
                src={maker.logo}
                alt=""
                className="bm-boards__hero-logo"
              />
            ) : (
              <span
                ref={(el) => {
                  heroLogoRef.current = el;
                }}
                className="bm-boards__hero-logo bm-boards__hero-logo--fallback"
              >
                {maker.name.slice(0, 1)}
              </span>
            )}

            <div className="bm-boards__hero-copy">
              <p className="bm-boards__eyebrow">Trilho de ECUs</p>
              <h1 ref={titleRef} className="bm-boards__title">
                {maker.name}
              </h1>
              <p ref={metaRef} className="bm-boards__meta">
                {countLabel}
                {q.trim() ? " · filtro ativo" : ""}
              </p>
            </div>
          </div>
        </div>

        <div className="bm-boards__search mx-auto mt-5 w-full max-w-xl px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--bm-muted)] opacity-50" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrar ECU, modelo, sistema…"
              autoComplete="off"
              className="bm-input bm-input--ghost h-10 w-full rounded-full pl-10 pr-4 text-sm"
            />
          </div>
        </div>

        {error && (
          <div className="mx-auto mt-4 max-w-md rounded-lg border border-red-200/80 bg-red-50/90 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bm-boards__grid-wrap min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-5 sm:px-7">
          <div ref={gridRef} className="bm-boards__rail mx-auto w-full max-w-4xl">
            {loading &&
              Array.from({ length: 8 }).map((_, i) => <div key={i} className="bm-ecu-skel h-[5.5rem]" />)}
            {!loading &&
              items.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={(e) => pick(it.id, e.currentTarget)}
                  className="bm-ecu-slot group text-left"
                >
                  <span className="bm-ecu-slot__idx">{String(i + 1).padStart(2, "0")}</span>
                  <div className="bm-ecu-slot__body">
                    <div className="bm-ecu-slot__top">
                      <p className="bm-ecu-slot__cat">{it.sub_categoria || it.categoria || "ECU"}</p>
                      <span className="bm-ecu-slot__pts">{it.label_count}</span>
                    </div>
                    <p className="bm-ecu-slot__title">{it.solucion}</p>
                    <p className="bm-ecu-slot__meta">
                      {it.label_count} pt{it.label_count === 1 ? "" : "s"}
                      {it.estado ? ` · ${it.estado}` : ""}
                    </p>
                  </div>
                  <span className="bm-ecu-slot__cta">Abrir</span>
                </button>
              ))}
          </div>

          {!loading && !items.length && (
            <p className="mt-12 text-center text-sm text-[var(--bm-muted)]">Nenhuma ECU no trilho</p>
          )}
        </div>

        <div className="bm-boards__hint relative z-20 px-5 pb-6 pt-1 text-center sm:pb-8">
          <p className="text-[11px] text-[var(--bm-muted)]">Toque na ECU · Esc volta ao canal</p>
        </div>
      </main>
    </GarageShell>
  );
}
