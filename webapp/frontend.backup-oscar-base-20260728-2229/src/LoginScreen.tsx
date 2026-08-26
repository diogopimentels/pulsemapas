import { FormEvent, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { LogIn, Moon, Sun } from "lucide-react";
import { api, setSession } from "@/api";
import { GarageShell } from "@/components/GarageShell";
import { Button } from "@/components/ui/button";
import { useBmTheme } from "@/hooks/useBmTheme";
import { clearBmPortals, pinPortal } from "@/lib/bmPortal";
import { brandLogoSrc } from "@/lib/brandLogo";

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
    gsap.set(root, { opacity: 1 });
    gsap.fromTo(
      ".bm-login__brand, .bm-login__panel, .bm-login__hint",
      { opacity: 0, y: 16, filter: "blur(8px)" },
      {
        opacity: 1,
        y: 0,
        filter: "blur(0px)",
        duration: 0.55,
        stagger: 0.08,
        ease: "power2.out",
      },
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
      }, 1200);

      if (!root || !source) {
        window.clearTimeout(safety);
        finish();
        return;
      }

      const rect = source.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) {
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

      const destH = window.matchMedia("(min-width: 640px)").matches ? 80 : 64;
      const aspect = rect.width / Math.max(rect.height, 1);
      const destW = Math.max(destH * aspect, destH * 0.7);
      const destTop = 56;
      const destLeft = (window.innerWidth - destW) / 2;

      await gsap
        .timeline({
          onComplete: () => {
            window.clearTimeout(safety);
            finish();
          },
        })
        .to(
          root.querySelectorAll("header, .bm-login__panel, .bm-login__hint, .bm-login__brand p"),
          { opacity: 0, y: -8, filter: "blur(6px)", duration: 0.28, ease: "power2.out" },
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
            duration: 0.72,
            ease: "power3.inOut",
          },
          0.04,
        );
    } catch (err) {
      leavingRef.current = false;
      setError(String((err as Error).message || err));
      setBusy(false);
    }
  }

  return (
    <GarageShell rootRef={rootRef} className="bm-login">
      <header className="relative z-20 flex items-center justify-end px-4 py-3 sm:px-7">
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

      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center px-5 pb-10">
        <div className="bm-login__brand mb-8 flex flex-col items-center text-center">
          <img
            ref={brandRef}
            src={brandLogoSrc(dark)}
            alt="Brasil Mapas"
            className="bm-brand-logo h-20 w-auto object-contain sm:h-24"
          />
          <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.28em] text-[var(--bm-muted)]">
            Acesso ao acervo
          </p>
        </div>

        <form className="bm-login__panel w-full max-w-sm" onSubmit={onSubmit}>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--bm-text)]">Entrar</h1>
          <p className="mt-1 text-sm text-[var(--bm-muted)]">Pinouts e mapas de ECU</p>

          <label className="bm-login__field mt-6 block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--bm-muted)]">
              Usuário
            </span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              required
              className="bm-input h-11 w-full rounded-xl px-3.5"
            />
          </label>

          <label className="bm-login__field mt-4 block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--bm-muted)]">
              Senha
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="bm-input h-11 w-full rounded-xl px-3.5"
            />
          </label>

          {error && <p className="bm-login__error mt-3 text-sm font-medium text-red-500">{error}</p>}

          <button type="submit" className="bm-login__submit mt-6" disabled={busy}>
            <LogIn className="size-4" />
            {busy ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="bm-login__hint mt-8 text-center text-[11px] text-[var(--bm-muted)]">
          Use o tema claro ou escuro no canto superior
        </p>
      </main>
    </GarageShell>
  );
}
