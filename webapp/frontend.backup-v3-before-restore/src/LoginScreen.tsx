import { FormEvent, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { api, setSession } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { brandLogoSrc } from "@/lib/brandLogo";
import { clearBmPortals, dissolveChrome, pinPortal } from "@/lib/bmPortal";

type Props = {
  onSuccess: (username: string) => void;
};

export function LoginScreen({ onSuccess }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLImageElement>(null);
  const leavingRef = useRef(false);
  const { dark, toggle } = useBmTheme();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    gsap.set(
      ".bm-login__rail, .bm-login__hero-mark, .bm-login__hero-copy, .bm-login__console, .bm-login__top",
      { opacity: 0 },
    );
    gsap.set(".bm-login__hero-mark", { scale: 0.9, filter: "blur(18px)", y: 12 });
    gsap.set(".bm-login__hero-copy", { y: 18, filter: "blur(10px)" });
    gsap.set(".bm-login__console", { y: 48, filter: "blur(12px)" });
    gsap.set(".bm-login__rail", { x: -24, filter: "blur(8px)" });

    const tl = gsap.timeline();
    tl.to(".bm-login__rail", {
      opacity: 1,
      x: 0,
      filter: "blur(0px)",
      duration: 0.7,
      ease: "power3.out",
    })
      .to(
        ".bm-login__hero-mark",
        {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 1,
          ease: "power3.out",
        },
        "-=0.45",
      )
      .to(
        ".bm-login__hero-copy",
        { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.55, ease: "power2.out" },
        "-=0.45",
      )
      .to(
        ".bm-login__console, .bm-login__top",
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 0.65,
          stagger: 0.08,
          ease: "power3.out",
        },
        "-=0.2",
      );
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (leavingRef.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password);
      setSession(res.token, res.username);
      leavingRef.current = true;
      sessionStorage.setItem("bm_enter_login", "1");

      const root = rootRef.current;
      const source = brandRef.current;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        onSuccess(res.username);
      };

      const safety = window.setTimeout(() => {
        clearBmPortals();
        finish();
      }, 1400);

      if (!root || !source) {
        window.clearTimeout(safety);
        finish();
        return;
      }

      const rect = source.getBoundingClientRect();
      if (rect.width < 4) {
        window.clearTimeout(safety);
        finish();
        return;
      }

      clearBmPortals();
      const portal = document.createElement("div");
      portal.className = "bm-enter-portal bm-enter-portal--brand";
      const img = document.createElement("img");
      img.src = brandLogoSrc(dark);
      img.alt = "";
      img.draggable = false;
      portal.appendChild(img);
      document.body.appendChild(portal);
      pinPortal(portal, rect);
      gsap.set(img, { width: "100%", height: "100%", objectFit: "contain" });

      const destH = window.matchMedia("(min-width: 640px)").matches ? 72 : 56;
      const aspect = rect.width / Math.max(rect.height, 1);
      const destW = Math.max(destH * aspect, destH * 0.7);
      const destTop = 48;
      const destLeft = (window.innerWidth - destW) / 2;

      await gsap
        .timeline({
          onComplete: () => {
            window.clearTimeout(safety);
            finish();
          },
        })
        .add(
          dissolveChrome(
            ".bm-login__top, .bm-login__console, .bm-login__hero-copy, .bm-login__rail",
          ),
          0,
        )
        .to(source, { opacity: 0, duration: 0.15 }, 0)
        .to(
          portal,
          {
            left: destLeft,
            top: destTop,
            width: destW,
            height: destH,
            duration: 0.9,
            ease: "power3.inOut",
          },
          0.05,
        );
    } catch (err) {
      leavingRef.current = false;
      setError(String((err as Error).message || err));
      setBusy(false);
    }
  }

  return (
    <GarageShell rootRef={rootRef} className="bm-login bm-login--bay">
      <aside className="bm-login__rail" aria-hidden>
        <span className="bm-login__rail-dot" />
        <span className="bm-login__rail-line" />
        <span className="bm-login__rail-code">BM · 01</span>
      </aside>

      <header className="bm-login__top relative z-20 flex items-center justify-end px-5 py-4 sm:px-8">
        <Button
          variant="ghost"
          size="icon"
          className="text-[var(--bm-muted)] hover:bg-[var(--bm-hover)] hover:text-[var(--bm-text)]"
          aria-label={dark ? "Modo claro" : "Modo escuro"}
          onClick={toggle}
        >
          {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>

      <main className="bm-login__stage relative z-10 flex min-h-0 flex-1 flex-col">
        <div className="bm-login__hero flex flex-1 flex-col items-center justify-center px-6 text-center">
          <img
            ref={brandRef}
            src={brandLogoSrc(dark)}
            alt="Brasil Mapas"
            className="bm-login__hero-mark bm-brand-logo h-28 w-auto object-contain sm:h-40"
          />
          <div className="bm-login__hero-copy mt-7 max-w-md">
            <p className="bm-login__eyebrow">Bancada diagnóstica</p>
            <p className="bm-login__lede">
              Pinouts, redes e componentes — o acervo entra como um sinal vivo.
            </p>
          </div>
        </div>

        <form className="bm-login__console" onSubmit={onSubmit}>
          <div className="bm-login__console-head">
            <span className="bm-login__pulse" aria-hidden />
            <span>Acesso à bancada</span>
          </div>

          <div className="bm-login__fields">
            <label className="bm-login__field">
              <span className="bm-login__label">Usuário</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                required
                placeholder="seu usuário"
                className="bm-login__control"
              />
            </label>
            <label className="bm-login__field">
              <span className="bm-login__label">Senha</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                placeholder="••••••••"
                className="bm-login__control"
              />
            </label>
          </div>

          {error && <p className="bm-login__error">{error}</p>}

          <button type="submit" className="bm-login__submit" disabled={busy}>
            {busy ? "Sincronizando…" : "Ligar bancada"}
            <ArrowRight className="size-4" />
          </button>
        </form>
      </main>
    </GarageShell>
  );
}
