import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, LogOut, Moon, Sun, Users } from "lucide-react";
import { api, clearSession, getProfile, setProfile, type HubTool, type Profile } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { brandLogoSrc, ecumapLogoSrc } from "@/lib/brandLogo";
import { clearBmPortals, dissolveChrome } from "@/lib/bmPortal";

type Props = {
  username: string;
  onOpenBrasilMapas: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
};

const TESTER_WA = "573206838915";
const TESTER_WA_DISPLAY = "+57 320 683 8915";
const TESTER_WA_HREF = `https://wa.me/${TESTER_WA}?text=${encodeURIComponent(
  "Olá! Testei o Pulse Mapas e quero adquirir o acesso com a promoção.",
)}`;

export function HubScreen({ username, onOpenBrasilMapas, onOpenAdmin, onLogout }: Props) {
  const [tools, setTools] = useState<HubTool[]>([]);
  const [profile, setLocalProfile] = useState<Profile | null>(() => getProfile());
  const [error, setError] = useState<string | null>(null);
  const [thanksOpen, setThanksOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const bmLogoRef = useRef<HTMLElement | null>(null);
  const leavingRef = useRef(false);
  const constructedRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  // Hide chrome before first paint — posters animate in once tools arrive
  useLayoutEffect(() => {
    clearBmPortals();
    sessionStorage.removeItem("bm_enter_login");
    if (sessionStorage.getItem("bm_thanks_tester") === "1") {
      sessionStorage.removeItem("bm_thanks_tester");
      setThanksOpen(true);
    }
    if (rootRef.current) gsap.set(rootRef.current, { opacity: 1 });
    gsap.set(".bm-hub__bar, .bm-hub__brand, .bm-hub__eyebrow, .bm-hub__title, .bm-hub__line, .bm-hub__hint", {
      opacity: 0,
    });
  }, []);

  useEffect(() => {
    api
      .hub()
      .then((r) => {
        setTools(r.tools);
        const p: Profile = {
          username: r.username,
          display_name: r.display_name,
          role: r.role,
          team: r.team,
        };
        setProfile(p);
        setLocalProfile(p);
        api.track("hub_view");
      })
      .catch((e) => {
        if (String(e.message) === "UNAUTHORIZED") {
          clearSession();
          onLogout();
          return;
        }
        setError(String(e.message || e));
      });
  }, [onLogout]);

  // Cinematic entrance — mirrors the login choreography.
  // Layout effect so the posters never paint before their hidden state.
  useLayoutEffect(() => {
    if (!tools.length || constructedRef.current || !rootRef.current) return;
    constructedRef.current = true;

    gsap.set(".bm-hub__bar, .bm-hub__brand, .bm-hub__eyebrow, .bm-hub__title, .bm-hub__line, .bm-hub__poster, .bm-hub__hint", {
      opacity: 0,
    });
    gsap.set(".bm-hub__brand", { y: 14, scale: 0.92, filter: "blur(10px)" });
    gsap.set(".bm-hub__line", { scaleX: 0 });
    gsap.set(".bm-hub__title", { y: 18, filter: "blur(12px)" });
    gsap.set(".bm-hub__poster", { y: 34, scale: 0.96, filter: "blur(14px)" });
    gsap.set(".bm-hub__poster-logo img", { scale: 0.85, filter: "blur(10px)" });

    const tl = gsap.timeline();
    tl.to(".bm-hub__brand", {
      opacity: 1,
      y: 0,
      scale: 1,
      filter: "blur(0px)",
      duration: 0.65,
      ease: "power3.out",
    })
      .to(".bm-hub__eyebrow", { opacity: 1, duration: 0.45, ease: "power2.out" }, "-=0.35")
      .to(
        ".bm-hub__title",
        { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.7, ease: "power3.out" },
        "-=0.25",
      )
      .to(".bm-hub__line", { scaleX: 1, opacity: 1, duration: 0.5, ease: "power2.out" }, "-=0.4")
      .to(
        ".bm-hub__poster",
        {
          opacity: 1,
          y: 0,
          scale: 1,
          filter: "blur(0px)",
          duration: 0.75,
          stagger: 0.12,
          ease: "power3.out",
        },
        "-=0.25",
      )
      .to(
        ".bm-hub__poster-logo img",
        { scale: 1, filter: "blur(0px)", duration: 0.7, stagger: 0.12, ease: "power3.out" },
        "<+0.08",
      )
      .to(
        ".bm-hub__bar, .bm-hub__hint",
        { opacity: 1, duration: 0.5, stagger: 0.06, ease: "power2.out" },
        "-=0.45",
      );
  }, [tools]);

  function dissolveAll(then: () => void) {
    if (leavingRef.current) return;
    leavingRef.current = true;
    gsap
      .timeline({ onComplete: then })
      .add(
        dissolveChrome(
          ".bm-hub__bar, .bm-hub__brand, .bm-hub__eyebrow, .bm-hub__title, .bm-hub__line, .bm-hub__poster, .bm-hub__hint",
        ),
      );
  }

  function openBrasilMapas() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    sessionStorage.setItem("bm_enter_login", "1");

    const source = bmLogoRef.current;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onOpenBrasilMapas();
    };
    const safety = window.setTimeout(() => {
      clearBmPortals();
      finish();
    }, 1400);

    const rect = source?.getBoundingClientRect();
    if (!source || !rect || rect.width < 4) {
      window.clearTimeout(safety);
      finish();
      return;
    }

    // A logo da ferramenta vira a estrela: voa até o hero das montadoras.
    clearBmPortals();
    const portal = document.createElement("div");
    portal.className = "bm-enter-portal";
    const img = document.createElement("img");
    img.src = ecumapLogoSrc(dark);
    img.alt = "";
    img.draggable = false;
    portal.appendChild(img);
    document.body.appendChild(portal);

    gsap.set(portal, {
      position: "fixed",
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      zIndex: 9999,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      margin: 0,
      padding: 0,
      pointerEvents: "none",
    });
    gsap.set(img, { width: "100%", height: "100%", objectFit: "contain" });

    const destH = window.matchMedia("(min-width: 640px)").matches ? 48 : 40;
    const destW = destH * (rect.width / Math.max(rect.height, 1));
    const destTop = 60;
    const destLeft = (window.innerWidth - destW) / 2;

    gsap
      .timeline({
        onComplete: () => {
          window.clearTimeout(safety);
          finish();
        },
      })
      .add(
        dissolveChrome(
          ".bm-hub__bar, .bm-hub__brand, .bm-hub__eyebrow, .bm-hub__title, .bm-hub__line, .bm-hub__poster, .bm-hub__hint",
        ),
        0,
      )
      .to(source, { opacity: 0, duration: 0.12 }, 0)
      .to(
        portal,
        {
          left: destLeft,
          top: destTop,
          width: destW,
          height: destH,
          duration: 0.85,
          ease: "power3.inOut",
        },
        0.05,
      );
  }

  function openEcuWorld(tool: HubTool) {
    if (!tool.url || leavingRef.current) return;
    leavingRef.current = true;

    // SSO ticket + dissolve in parallel; navigate when both are done
    const anim = new Promise<void>((resolve) => {
      gsap
        .timeline({ onComplete: resolve })
        .add(
          dissolveChrome(
            ".bm-hub__bar, .bm-hub__brand, .bm-hub__eyebrow, .bm-hub__title, .bm-hub__line, .bm-hub__poster, .bm-hub__hint",
          ),
        );
    });

    Promise.all([api.ecurepairSso().catch(() => null), anim]).then(([sso]) => {
      window.location.assign(sso?.url || tool.url!);
    });
  }

  function openTool(tool: HubTool) {
    if (tool.locked || tool.status === "locked") return;
    if (tool.id === "brasil-mapas") {
      api.track("tool_open", { tool: "ecumap" });
      openBrasilMapas();
      return;
    }
    if (tool.kind === "external" && tool.url) {
      api.track("tool_open", { tool: "ecu-world" });
      openEcuWorld(tool);
    }
  }

  const isAdmin = profile?.role === "admin" || profile?.role === "master";
  const firstName = (profile?.display_name || username).split(" ")[0];

  return (
    <GarageShell rootRef={rootRef} className="bm-hub">
      <header className="bm-hub__bar relative z-20 flex items-center justify-end gap-2 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-1">
          <span className="mr-1 hidden text-[11px] tracking-[0.14em] text-[var(--bm-muted)] sm:inline">
            {firstName}
          </span>
          {isAdmin && (
            <Button
              variant="ghost"
              size="sm"
              className="text-[var(--bm-muted)] hover:bg-[var(--bm-hover)] hover:text-[var(--bm-text)]"
              onClick={() => dissolveAll(onOpenAdmin)}
            >
              <Users className="size-3.5" />
              Equipe
            </Button>
          )}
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

      {/* overflow-y + my-auto: centra quando cabe, rola quando não cabe (mobile) */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-5">
        <div className="my-auto flex w-full flex-col items-center pb-10 pt-2 sm:pb-12">
        <div className="mb-7 flex w-full max-w-xl flex-col items-center text-center sm:mb-10">
          <img
            src={brandLogoSrc(dark)}
            alt="Pulse Mapas"
            draggable={false}
            className="bm-hub__brand bm-brand-logo mb-6 h-16 w-auto max-w-[72vw] object-contain sm:mb-8 sm:h-24"
          />
          <p className="bm-hub__eyebrow text-[11px] font-semibold uppercase tracking-[0.42em] text-[var(--bm-muted)]">
            Central de ferramentas
          </p>
          <h1 className="bm-hub__title mt-4 text-2xl font-semibold tracking-tight text-[var(--bm-text)] sm:text-5xl">
            Escolha sua ferramenta
          </h1>
          <div className="bm-hub__line mt-6 h-px w-24 origin-center bg-[var(--bm-text)]/25" />
        </div>

        {error && (
          <div className="mb-4 max-w-md rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bm-hub__deck">
          {tools.map((tool) => {
            const soon = tool.status === "soon";
            const locked = !!tool.locked || tool.status === "locked";
            return (
              <button
                key={tool.id}
                type="button"
                className={`bm-hub__poster ${soon || locked ? "is-soon" : ""}`}
                onClick={() => !soon && !locked && openTool(tool)}
                aria-label={
                  locked
                    ? `${tool.name} (não incluso no pacote)`
                    : soon
                      ? `${tool.name} (em migração)`
                      : `Abrir ${tool.name}`
                }
              >
                {locked && <span className="bm-hub__poster-chip">Trancado</span>}
                {soon && !locked && <span className="bm-hub__poster-chip">Em migração</span>}
                <div className="bm-hub__poster-logo">
                  {tool.id === "brasil-mapas" ? (
                    <img
                      ref={(el) => {
                        bmLogoRef.current = el;
                      }}
                      src={ecumapLogoSrc(dark)}
                      alt="ECUmap"
                      draggable={false}
                    />
                  ) : (
                    <img src={dark ? tool.logo_dark : tool.logo} alt="" draggable={false} />
                  )}
                </div>
                <div className="bm-hub__poster-copy">
                  <h2 className="bm-hub__poster-name">{tool.name}</h2>
                  <p className="bm-hub__poster-tag">{tool.tagline}</p>
                </div>
                <span className={`bm-hub__poster-cta ${soon || locked ? "is-ghost" : ""}`}>
                  {locked ? "Não incluso no pacote" : soon ? "Disponível em breve" : "Abrir"}
                  {!soon && !locked && <ArrowRight className="size-4" />}
                </span>
              </button>
            );
          })}
        </div>
        </div>
      </main>

      {thanksOpen && (
        <div
          className="bm-thanks"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bm-thanks-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setThanksOpen(false);
          }}
        >
          <div className="bm-thanks__card">
            <p className="bm-thanks__eyebrow">Obrigado pelo teste</p>
            <h2 id="bm-thanks-title" className="bm-thanks__title">
              Valeu por experimentar o Pulse Mapas
            </h2>
            <p className="bm-thanks__text">
              Se você testou a aplicação e agora quer adquirir o acesso, chama no WhatsApp.
              O sistema está com promoção especial pra quem testou.
            </p>
            <a
              className="bm-thanks__wa"
              href={TESTER_WA_HREF}
              target="_blank"
              rel="noreferrer"
            >
              Chamar no {TESTER_WA_DISPLAY}
            </a>
            <button
              type="button"
              className="bm-thanks__close"
              onClick={() => setThanksOpen(false)}
            >
              Continuar testando
            </button>
          </div>
        </div>
      )}
    </GarageShell>
  );
}
