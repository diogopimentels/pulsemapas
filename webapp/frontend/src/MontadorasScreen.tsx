import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowLeft, ArrowRight, LogOut, Moon, Search, Sun } from "lucide-react";
import { api, clearSession, type Montadora } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBrandPager, wrapIndex } from "@/hooks/useBrandPager";
import { useBmTheme } from "@/hooks/useBmTheme";
import { ecumapLogoSrc } from "@/lib/brandLogo";
import { clearBmPortals, constructPage } from "@/lib/bmPortal";

type Props = {
  username: string;
  onPick: (m: Montadora) => void;
  onBack: () => void;
  onLogout: () => void;
};

function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function MontadorasScreen({ username, onPick, onBack, onLogout }: Props) {
  const [montadoras, setMontadoras] = useState<Montadora[]>([]);
  const [centrais, setCentrais] = useState<Montadora[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const { dark, toggle } = useBmTheme();

  const rootRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const metaRef = useRef<HTMLParagraphElement>(null);
  const leavingRef = useRef(false);
  const lastJumpRef = useRef(-1);
  const frontSlideRef = useRef<HTMLButtonElement | null>(null);
  const lastDirRef = useRef<1 | -1>(1);
  const lastStepAtRef = useRef(0);
  const snappyStepRef = useRef(false);
  const fromLoginRef = useRef(false);
  const constructedRef = useRef(false);

  useLayoutEffect(() => {
    const fromLogin = sessionStorage.getItem("bm_enter_login") === "1";
    if (fromLogin) sessionStorage.removeItem("bm_enter_login");

    const root = rootRef.current;
    const logo = logoRef.current;
    const portal = document.querySelector(".bm-enter-portal") as HTMLElement | null;
    // Portal handoff only counts when the portal actually survived the trip —
    // otherwise the construct path must re-reveal the logo itself
    fromLoginRef.current = fromLogin && !!portal && !!logo;
    if (!root) return;

    gsap.set(root, { opacity: 1 });

    if (fromLogin && portal && logo) {
      gsap.set(logo, { opacity: 0 });
      gsap.set(
        "header, .bm-select__label, .bm-select__search, .bm-slider, .bm-select__info, .bm-select__hint",
        { opacity: 0 },
      );

      const settle = () => {
        const dest = logo.getBoundingClientRect();
        gsap.set(portal, {
          left: dest.left,
          top: dest.top,
          width: dest.width,
          height: dest.height,
        });
        gsap.set(logo, { opacity: 1 });
        gsap.to(portal, {
          opacity: 0,
          duration: 0.18,
          ease: "power2.out",
          onComplete: () => portal.remove(),
        });
      };
      requestAnimationFrame(settle);
      return;
    }

    portal?.remove();
    // Hide everything before first paint — construct runs when data lands,
    // so nothing flashes visible during the fetch window
    gsap.set(
      "header, .bm-brand-logo, .bm-select__label, .bm-select__search, .bm-slider, .bm-select__info, .bm-select__hint",
      { opacity: 0 },
    );
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .montadoras()
      .then((r) => {
        setMontadoras(r.montadoras);
        setCentrais(r.centrais);
      })
      .catch((e) => {
        if (String(e.message) === "UNAUTHORIZED") {
          clearSession();
          onLogout();
          return;
        }
        setError(String(e.message || e));
      })
      .finally(() => setLoading(false));
  }, [onLogout]);

  const makers = useMemo(() => {
    const brands = montadoras.slice().sort((a, b) => a.name.localeCompare(b.name, "pt"));
    const extras = centrais.slice().sort((a, b) => a.name.localeCompare(b.name, "pt"));
    return [...brands, ...extras];
  }, [montadoras, centrais]);

  const { index, viewportRef, step, jumpTo, consumeSuppressClick } = useBrandPager({
    count: makers.length,
    enabled: !loading && makers.length > 0,
    onChange: (_i, dir) => {
      lastDirRef.current = dir;
      const now = performance.now();
      const dt = now - lastStepAtRef.current;
      lastStepAtRef.current = now;
      const snappy = dt < 120;
      snappyStepRef.current = snappy;
      const duration = snappy ? 0.22 : 0.5;
      const ease = snappy ? "power3.out" : "power2.inOut";
      if (titleRef.current) {
        gsap.fromTo(
          titleRef.current,
          {
            x: dir * (snappy ? 36 : 48),
            opacity: 0,
            filter: snappy ? "blur(14px)" : "blur(8px)",
          },
          {
            x: 0,
            opacity: 1,
            filter: "blur(0px)",
            duration,
            ease,
            overwrite: true,
          },
        );
      }
      if (metaRef.current) {
        gsap.fromTo(
          metaRef.current,
          {
            x: dir * (snappy ? 22 : 28),
            opacity: 0,
            filter: snappy ? "blur(10px)" : "blur(5px)",
          },
          {
            x: 0,
            opacity: 1,
            filter: "blur(0px)",
            duration: duration * 0.92,
            ease,
            overwrite: true,
            delay: snappy ? 0 : 0.04,
          },
        );
      }
    },
  });

  const visible = useMemo(() => {
    if (!makers.length) return [] as { m: Montadora; slot: "left" | "center" | "right" }[];
    return [
      { m: makers[wrapIndex(index - 1, makers.length)]!, slot: "left" as const },
      { m: makers[index]!, slot: "center" as const },
      { m: makers[wrapIndex(index + 1, makers.length)]!, slot: "right" as const },
    ];
  }, [makers, index]);

  // Animate logo media only — slide buttons keep CSS centering transforms
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || loading) return;
    const media = vp.querySelectorAll<HTMLElement>(".bm-slider__slide img, .bm-slider__slide .bm-slider__initial");
    if (!media.length) return;
    const snappy = snappyStepRef.current;
    const dir = lastDirRef.current;
    const duration = snappy ? 0.22 : 0.52;
    gsap.fromTo(
      media,
      {
        x: dir * (snappy ? 52 : 72),
        opacity: 0.15,
        scale: snappy ? 0.94 : 0.88,
        filter: snappy ? "blur(16px)" : "blur(10px)",
      },
      {
        x: 0,
        opacity: 1,
        scale: 1,
        filter: "blur(0px)",
        duration,
        ease: snappy ? "power3.out" : "power2.inOut",
        overwrite: true,
        onComplete: () => {
          gsap.set(media, { clearProps: "transform,opacity,filter" });
        },
      },
    );
  }, [index, loading, viewportRef]);

  const matchIndex = useMemo(() => {
    const q = norm(query);
    if (!q || !makers.length) return -1;
    const starts = makers.findIndex((m) => norm(m.name).startsWith(q));
    if (starts >= 0) return starts;
    return makers.findIndex((m) => norm(m.name).includes(q));
  }, [query, makers]);

  useEffect(() => {
    if (matchIndex < 0 || matchIndex === lastJumpRef.current) return;
    lastJumpRef.current = matchIndex;
    jumpTo(matchIndex);
  }, [matchIndex, jumpTo]);

  useEffect(() => {
    if (loading || !rootRef.current || constructedRef.current) return;
    constructedRef.current = true;
    const delay = fromLoginRef.current ? 0.08 : 0;
    gsap.set(rootRef.current, { opacity: 1 });
    const targets = fromLoginRef.current
      ? "header, .bm-select__label, .bm-select__search, .bm-slider, .bm-select__info, .bm-select__hint"
      : "header, .bm-brand-logo, .bm-select__label, .bm-select__search, .bm-slider, .bm-select__info, .bm-select__hint";
    constructPage(targets, { delay });
  }, [loading]);

  const pick = useCallback(
    (m: Montadora) => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      sessionStorage.setItem("bm_enter_maker", "1");

      const root = rootRef.current;
      const source =
        (frontSlideRef.current?.querySelector("img, .bm-slider__initial") as HTMLElement | null) ||
        null;

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        onPick(m);
      };

      const safety = window.setTimeout(() => {
        clearBmPortals();
        finish();
      }, 1100);

      if (!root || !source) {
        window.clearTimeout(safety);
        finish();
        return;
      }

      const rect = source.getBoundingClientRect();
      // zero-size rect → skip portal, just open
      if (rect.width < 4 || rect.height < 4) {
        window.clearTimeout(safety);
        finish();
        return;
      }

      clearBmPortals();

      const portal = document.createElement("div");
      portal.className = "bm-enter-portal";
      if (m.logo) {
        const img = document.createElement("img");
        img.src = m.logo;
        img.alt = "";
        img.draggable = false;
        portal.appendChild(img);
      } else {
        const fallback = document.createElement("div");
        fallback.className = "bm-enter-portal__fallback";
        fallback.textContent = m.name.slice(0, 1);
        portal.appendChild(fallback);
      }
      document.body.appendChild(portal);

      gsap.set(portal, {
        position: "fixed",
        left: rect.left,
        top: rect.top,
        width: Math.max(rect.width, 1),
        height: Math.max(rect.height, 1),
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        margin: 0,
        padding: 0,
      });
      gsap.set(portal.firstElementChild, {
        width: "100%",
        height: "100%",
        objectFit: "contain",
      });

      const destH = window.matchMedia("(min-width: 640px)").matches ? 56 : 48;
      const aspect = rect.width / Math.max(rect.height, 1);
      const destW = Math.max(destH * aspect, destH * 0.6);
      const destTop = 88;
      const destLeft = (window.innerWidth - destW) / 2;

      const chrome = root.querySelectorAll(
        "header, .bm-brand-logo, .bm-select__label, .bm-select__search, .bm-slider__nav, .bm-select__info, .bm-select__hint, .bm-slider__slide.is-side",
      );

      gsap
        .timeline({
          onComplete: () => {
            window.clearTimeout(safety);
            finish();
          },
        })
        .to(chrome, { opacity: 0, duration: 0.25, ease: "power2.out" }, 0)
        .to(frontSlideRef.current, { opacity: 0, duration: 0.12 }, 0)
        .to(
          portal,
          {
            left: destLeft,
            top: destTop,
            width: destW,
            height: destH,
            duration: 0.7,
            ease: "power3.inOut",
          },
          0,
        );
        // Keep shell painted until Boards mounts — hiding it flashed light body
    },
    [onPick],
  );

  useEffect(() => {
    const onEnter = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || leavingRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT") {
        if (matchIndex >= 0 && makers[matchIndex]) {
          e.preventDefault();
          pick(makers[matchIndex]);
        }
        return;
      }
      const m = makers[index];
      if (m) pick(m);
    };
    window.addEventListener("keydown", onEnter);
    return () => window.removeEventListener("keydown", onEnter);
  }, [index, makers, matchIndex, pick]);

  const backToHub = useCallback(() => {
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
        "header, .bm-brand-logo, .bm-select__label, .bm-select__search, .bm-slider, .bm-select__info, .bm-select__hint",
      ),
      {
        opacity: 0,
        y: 10,
        filter: "blur(8px)",
        duration: 0.32,
        stagger: 0.02,
        ease: "power2.inOut",
        onComplete: onBack,
      },
    );
  }, [onBack]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || leavingRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      backToHub();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [backToHub]);

  const current = makers[index];
  const indexLabel = makers.length
    ? `${String(index + 1).padStart(2, "0")} / ${String(makers.length).padStart(2, "0")}`
    : "—";

  return (
    <GarageShell rootRef={rootRef} className="bm-select bm-select--cinema">
      <header className="relative z-20 flex items-center justify-between gap-1 px-5 py-4 sm:px-8">
        <button type="button" className="bm-boards__back" aria-label="Voltar ao hub" onClick={backToHub}>
          <ArrowLeft />
          <span className="hidden sm:inline">Hub</span>
        </button>
        <div className="flex items-center gap-1">
        <span className="mr-1 hidden text-[11px] tracking-[0.14em] text-[var(--bm-muted)] sm:inline">{username}</span>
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
        {error && (
          <div className="mx-auto mb-2 max-w-md rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-center px-5 pt-1 sm:pt-2">
          <img
            ref={logoRef}
            src={ecumapLogoSrc(dark)}
            alt="ECUmap"
            draggable={false}
            className="bm-brand-logo h-10 w-auto object-contain sm:h-12"
          />
        </div>

        <div className="bm-select__label px-5 pt-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.36em] text-[var(--bm-muted)]">
            Escolha sua montadora
          </p>
        </div>

        <div className="bm-select__search mx-auto mt-3 w-full max-w-sm px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--bm-muted)] opacity-50" />
            <input
              value={query}
              onChange={(e) => {
                lastJumpRef.current = -1;
                setQuery(e.target.value);
              }}
              placeholder="Buscar montadora…"
              autoComplete="off"
              className="bm-input bm-input--ghost h-10 w-full rounded-full pl-10 pr-4 text-sm"
            />
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col justify-center">
          {current?.logo && (
            <div className="bm-select__watermark" aria-hidden>
              <img src={current.logo} alt="" />
            </div>
          )}

          <div className="bm-slider bm-slider--triple relative z-10">
            <button
              type="button"
              className="bm-slider__nav bm-slider__nav--prev"
              aria-label="Anterior"
              onClick={() => step(-1)}
              disabled={loading || !makers.length}
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              className="bm-slider__nav bm-slider__nav--next"
              aria-label="Próxima"
              onClick={() => step(1)}
              disabled={loading || !makers.length}
            >
              <ArrowRight />
            </button>

            <div ref={viewportRef} className="bm-slider__viewport">
              {loading && (
                <div className="bm-slider__loading">
                  <div className="bm-slider__skeleton" />
                </div>
              )}
              {!loading &&
                visible.map(({ m, slot }) => (
                  <button
                    key={slot}
                    ref={slot === "center" ? frontSlideRef : undefined}
                    type="button"
                    aria-label={slot === "center" ? `Abrir mapas de ${m.name}` : `Ir para ${m.name}`}
                    className={`bm-slider__slide ${slot === "center" ? "is-front" : "is-side"}`}
                    onClick={() => {
                      if (consumeSuppressClick()) return;
                      if (slot === "center") pick(m);
                      else if (slot === "left") step(-1);
                      else step(1);
                    }}
                  >
                    {m.logo ? (
                      <img
                        src={m.logo}
                        alt=""
                        draggable={false}
                        decoding="async"
                        fetchPriority={slot === "center" ? "high" : "low"}
                      />
                    ) : (
                      <span className="bm-slider__initial">{m.name.slice(0, 1)}</span>
                    )}
                  </button>
                ))}
            </div>
          </div>

          <div className="bm-select__info relative z-10 px-5 pt-2 text-center">
            <h1
              ref={titleRef}
              className="text-4xl font-semibold tracking-tight text-[var(--bm-text)] sm:text-6xl"
            >
              {current?.name || (loading ? "…" : "—")}
            </h1>
            <p ref={metaRef} className="mt-3 text-sm text-[var(--bm-muted)] sm:text-base">
              {current
                ? `${current.count} mapa${current.count === 1 ? "" : "s"} · catálogo completo`
                : "Carregando catálogo"}
            </p>
            {current && (
              <button type="button" className="bm-select__cta" onClick={() => pick(current)}>
                Abrir mapas
                <ArrowRight className="size-4" />
              </button>
            )}
            <p className="mt-4 text-[11px] tracking-[0.22em] text-[var(--bm-muted)]">{indexLabel}</p>
          </div>
        </div>

        <div className="bm-select__hint relative z-20 px-5 pb-8 pt-2 text-center">
          <p className="text-[11px] tracking-wide text-[var(--bm-muted)]">← → · arraste · Enter</p>
        </div>
      </main>
    </GarageShell>
  );
}
