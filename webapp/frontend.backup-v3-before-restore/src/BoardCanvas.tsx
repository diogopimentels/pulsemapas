import { useEffect, useMemo, useRef, useState } from "react";
import type { Label } from "./api";

const COLORS: Record<number, string> = {
  1: "#ff4d4d",
  2: "#ffb020",
  3: "#22e38a",
  4: "#3db4ff",
  5: "#c084fc",
  6: "#f5d000",
  7: "#2dd4bf",
  8: "#fb7185",
  9: "#84cc16",
  10: "#60a5fa",
  11: "#fb923c",
  12: "#e2e8f0",
  13: "#f8fafc",
};

function colorOf(idx: number | null | undefined) {
  const n = Number(idx) || 10;
  return COLORS[n] || COLORS[((Math.abs(n) % 13) + 1) as keyof typeof COLORS] || "#22e38a";
}

export type Toggles = {
  jumpers: boolean;
  regions: boolean;
  texts: boolean;
  pads: boolean;
  other: boolean;
};

function kindOf(type: string): keyof Toggles {
  if (type === "LabelJumper") return "jumpers";
  if (type === "LabelRegion" || type === "LabelBorde" || type === "LabelIc") return "regions";
  if (type === "LabelSimple" || type === "LabelComment" || type === "LabelNumber") return "texts";
  if (type === "LabelPadCir" || type === "LabelPadPin" || type === "LabelPad") return "pads";
  return "other";
}

const PLACEHOLDER_RX =
  /^(?:ic\s+)?(?:t[ií]tulo|title|titulo)(?:\s*(?:ic|do\s+bloco))?[\s_]*\d+$|^(?:block\s+)?title[\s_]*\d+$|^t[ií]tulo\s+do\s+bloco[_\s]*\d+$|^descri[cç][aã]o$|^description$/i;

function isNoiseText(t: string | null | undefined) {
  if (!t) return true;
  const s = t.trim();
  if (!s) return true;
  const low = s.toLowerCase();
  if (
    low === "comentario" ||
    low === "comentário" ||
    low === "comment" ||
    low === "description" ||
    low === "descrição" ||
    low === "pad" ||
    low === "-" ||
    low === "não disponível" ||
    low === "not available" ||
    low === "bloco" ||
    low.includes("error 500") ||
    low.includes("server error")
  ) {
    return true;
  }
  return PLACEHOLDER_RX.test(s);
}

/** Jumpers que vão até callouts de texto fora da imagem (linhas coloridas antigas). */
function isCalloutLeader(
  path: { x: number; y: number }[],
  imgW: number,
  imgH: number,
): boolean {
  if (!path.length || !imgW || !imgH) return false;
  const outside = (x: number, y: number) => x < -4 || y < -4 || x > imgW + 4 || y > imgH + 4;
  const outs = path.filter((p) => outside(p.x, p.y)).length;
  if (outs === 0) return false;
  if (outs / path.length >= 0.35) return true;
  const last = path[path.length - 1];
  const first = path[0];
  return outside(last.x, last.y) || outside(first.x, first.y);
}

function collectCaption(parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const p = (raw || "").trim();
    if (!p || isNoiseText(p)) continue;
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out.join(" — ");
}

type Props = {
  labels: Label[];
  imageUrl: string | null;
  toggles: Toggles;
  selectedId: number | null;
  onSelect: (label: Label | null) => void;
};

type Hotspot = {
  label: Label;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "region" | "pad" | "point";
};

/**
 * Coordenadas = pixels da imagem (igual ECU Repair ref_w/ref_h):
 * imagem em (0,0), 1 unidade = 1 px do bitmap.
 * Hotspots só sobre componentes; texto só no clique (tip).
 */
export function BoardCanvas({ labels, imageUrl, toggles, selectedId, onSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imgMeta, setImgMeta] = useState({ w: 0, h: 0, rev: 0 });
  const view = useRef({ x: 0, y: 0, scale: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const selected = useRef<Label | null>(null);
  const hover = useRef<Label | null>(null);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  const captionFor = (L: Label): string => {
    // Preferir texto útil da net (LabelSimple) — title das regiões costuma ser "Título N"
    if (L.net) {
      const related = labelsRef.current.filter(
        (o) =>
          o.net === L.net &&
          o.id !== L.id &&
          (o.type === "LabelSimple" || o.type === "LabelComment" || o.type === "LabelNumber"),
      );
      const fromNet = collectCaption(related.flatMap((o) => [o.text, o.title, o.description]));
      if (fromNet) return fromNet;
    }
    const own = collectCaption([L.text, L.title, L.description]);
    if (own) return own;
    // Nunca mostrar Net_xxx cru
    if (L.net && !/^net[_/]/i.test(L.net)) return L.net.trim();
    return "";
  };

  const bounds = useMemo(() => {
    const imgW = imgMeta.w || 800;
    const imgH = imgMeta.h || 600;
    const pad = 8;
    return { minX: -pad, minY: -pad, width: imgW + pad * 2, height: imgH + pad * 2 };
  }, [imgMeta.w, imgMeta.h, imgMeta.rev]);

  /** Hotspots alinhados aos componentes na placa (estilo ECU Repair box). */
  const hotspots = useMemo(() => {
    const list: Hotspot[] = [];
    const imgW = imgMeta.w || 0;
    const imgH = imgMeta.h || 0;

    for (const L of labels) {
      const kind = kindOf(L.type);
      if (kind === "regions" && L.x1 != null && L.y1 != null && L.x2 != null && L.y2 != null) {
        const x = Math.min(L.x1, L.x2);
        const y = Math.min(L.y1, L.y2);
        const w = Math.abs(L.x2 - L.x1);
        const h = Math.abs(L.y2 - L.y1);
        if (w < 2 || h < 2) continue;
        // só hotspots que intersectam a imagem (coords da placa)
        if (imgW && (x > imgW || y > imgH || x + w < 0 || y + h < 0)) continue;
        list.push({ label: L, x, y, w, h, kind: "region" });
      } else if (kind === "pads" && L.x != null && L.y != null) {
        if (L.type === "LabelPadCir") {
          const r = Math.max(L.radius ?? 8, 6);
          list.push({ label: L, x: L.x - r, y: L.y - r, w: r * 2, h: r * 2, kind: "pad" });
        } else {
          const w = Math.max(L.width || 16, 10);
          const h = Math.max(L.height || 12, 10);
          list.push({ label: L, x: L.x, y: L.y, w, h, kind: "pad" });
        }
      }
    }

    // LabelSimple sobre a placa vira hotspot pontual (quando não há region)
    for (const L of labels) {
      if (kindOf(L.type) !== "texts" || L.x == null || L.y == null) continue;
      if (isNoiseText(L.text) && isNoiseText(L.title)) continue;
      if (!imgW || L.x < 0 || L.y < 0 || L.x > imgW || L.y > imgH) continue;
      const hit = list.some(
        (h) => L.x! >= h.x && L.x! <= h.x + h.w && L.y! >= h.y && L.y! <= h.y + h.h,
      );
      if (hit) continue;
      list.push({ label: L, x: L.x - 8, y: L.y - 8, w: 16, h: 16, kind: "point" });
    }
    return list;
  }, [labels, imgMeta.w, imgMeta.h]);

  const fit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scale = Math.min(canvas.clientWidth / bounds.width, canvas.clientHeight / bounds.height) * 0.96;
    view.current.scale = Math.max(0.05, scale);
    view.current.x = (canvas.clientWidth - bounds.width * view.current.scale) / 2;
    view.current.y = (canvas.clientHeight - bounds.height * view.current.scale) / 2;
    draw();
  };

  const toWorld = (sx: number, sy: number) => {
    const { x: vx, y: vy, scale: s } = view.current;
    return {
      x: (sx - vx) / s + bounds.minX,
      y: (sy - vy) / s + bounds.minY,
    };
  };

  const hitHotspot = (mx: number, my: number): Hotspot | null => {
    for (let i = hotspots.length - 1; i >= 0; i--) {
      const h = hotspots[i];
      const L = h.label;
      const k = kindOf(L.type);
      if (k === "regions" && !toggles.regions) continue;
      if (k === "pads" && !toggles.pads) continue;
      if (k === "texts" && !toggles.texts) continue;
      if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) return h;
    }
    return null;
  };

  const drawTip = (
    ctx: CanvasRenderingContext2D,
    cssW: number,
    cssH: number,
    dpr: number,
    h: Hotspot,
    text: string,
  ) => {
    if (!text) return;
    const { x: vx, y: vy, scale: s } = view.current;
    // hotspot → screen
    const hx = (h.x - bounds.minX) * s + vx;
    const hy = (h.y - bounds.minY) * s + vy;
    const hw = h.w * s;
    const hh = h.h * s;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `600 13px Geist, "Segoe UI", sans-serif`;
    const padX = 12;
    const padY = 10;
    const maxW = Math.min(300, cssW - 24);
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW - padX * 2) {
        if (line) lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    const lineH = 18;
    const boxH = padY * 2 + 16 + lines.length * lineH;
    const boxW = Math.min(
      maxW,
      Math.max(160, ...lines.map((l) => ctx.measureText(l).width)) + padX * 2,
    );

    let left = hx + hw + 10;
    let top = hy;
    if (left + boxW > cssW - 8) left = hx - boxW - 10;
    if (left < 8) left = 8;
    if (top + boxH > cssH - 8) top = Math.max(8, cssH - boxH - 8);
    if (top < 8) top = 8;

    ctx.fillStyle = "rgba(17,17,17,0.94)";
    ctx.strokeStyle = "rgba(232,93,4,0.85)";
    ctx.lineWidth = 2;
    roundRect(ctx, left, top, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e85d04";
    ctx.font = `700 10px Geist, "Segoe UI", sans-serif`;
    ctx.fillText("DETALHE", left + padX, top + padY + 10);
    ctx.fillStyle = "#fff";
    ctx.font = `600 13px Geist, "Segoe UI", sans-serif`;
    lines.forEach((l, i) => {
      ctx.fillText(l, left + padX, top + padY + 28 + i * lineH);
    });
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    const bw = Math.max(1, Math.floor(cssW * dpr));
    const bh = Math.max(1, Math.floor(cssH * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#141614";
    ctx.fillRect(0, 0, cssW, cssH);

    const { x: vx, y: vy, scale: s } = view.current;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (vx - bounds.minX * s), dpr * (vy - bounds.minY * s));

    const nearInt = Math.abs(s - Math.round(s)) < 0.02;
    ctx.imageSmoothingEnabled = !nearInt;
    ctx.imageSmoothingQuality = "high";

    const image = imageRef.current;
    const imgW = imgMeta.w;
    const imgH = imgMeta.h;
    if (image && imgW && imgH) {
      ctx.drawImage(image, 0, 0, imgW, imgH, 0, 0, imgW, imgH);
    }

    const lw = 1.5 / s;
    const active =
      selectedId != null
        ? labels.find((L) => L.id === selectedId) || selected.current
        : selected.current;
    selected.current = active;
    const hovered = hover.current;

    // Jumpers (nets) — nunca desenha callouts que iam até o texto antigo
    if (toggles.jumpers) {
      for (const L of labels) {
        if (L.type !== "LabelJumper" || !L.path_json?.length) continue;
        if (imgW && imgH && isCalloutLeader(L.path_json, imgW, imgH)) continue;
        const col = colorOf(L.color_idx);
        const on = active?.id === L.id || hovered?.id === L.id;
        ctx.strokeStyle = on ? col : col + "55";
        ctx.lineWidth = on ? 2.5 / s : lw;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        L.path_json.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
        ctx.stroke();
      }
    }

    // Hotspots — estilo ECU Repair (só aparece no hover/active)
    for (const h of hotspots) {
      const L = h.label;
      const k = kindOf(L.type);
      if (k === "regions" && !toggles.regions) continue;
      if (k === "pads" && !toggles.pads) continue;
      if (k === "texts" && !toggles.texts) continue;

      const on = active?.id === L.id || hovered?.id === L.id;
      if (!on) continue;
      if (h.kind === "region" || h.kind === "pad") {
        ctx.fillStyle = "rgba(232,93,4,0.22)";
        ctx.strokeStyle = "rgba(232,93,4,0.9)";
        ctx.lineWidth = 2 / s;
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeRect(h.x, h.y, h.w, h.h);
      } else {
        ctx.fillStyle = "rgba(232,93,4,0.35)";
        ctx.strokeStyle = "rgba(232,93,4,0.95)";
        ctx.lineWidth = 2 / s;
        ctx.beginPath();
        ctx.arc(h.x + h.w / 2, h.y + h.h / 2, Math.max(h.w, h.h) / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Tip só com seleção (clique) — como ECU Repair
    if (active) {
      const h = hotspots.find((x) => x.label.id === active.id) || hotspots.find((x) => x.label === active);
      const caption = captionFor(active);
      if (h && caption) {
        drawTip(ctx, cssW, cssH, dpr, h, caption);
      }
    }
  };

  useEffect(() => {
    if (!imageUrl) {
      imageRef.current = null;
      setImgMeta((m) => ({ w: 0, h: 0, rev: m.rev + 1 }));
      draw();
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      imageRef.current = img;
      setImgMeta((m) => ({ w: img.naturalWidth, h: img.naturalHeight, rev: m.rev + 1 }));
    };
    img.onerror = () => {
      if (cancelled) return;
      imageRef.current = null;
      setImgMeta((m) => ({ w: 0, h: 0, rev: m.rev + 1 }));
      draw();
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  useEffect(() => {
    selected.current = selectedId != null ? labels.find((L) => L.id === selectedId) || null : null;
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, labels, toggles, hotspots, imgMeta.rev]);

  useEffect(() => {
    const onResize = () => draw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full cursor-grab overflow-hidden touch-none [&.dragging]:cursor-grabbing"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        style={{ touchAction: "none" }}
        onWheel={(e) => {
          e.preventDefault();
          const rect = canvasRef.current!.getBoundingClientRect();
          const sx = e.clientX - rect.left;
          const sy = e.clientY - rect.top;
          const before = toWorld(sx, sy);
          const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
          view.current.scale = Math.min(12, Math.max(0.05, view.current.scale * factor));
          view.current.x = sx - (before.x - bounds.minX) * view.current.scale;
          view.current.y = sy - (before.y - bounds.minY) * view.current.scale;
          draw();
        }}
        onPointerDown={(e) => {
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) {
            const pts = [...pointers.current.values()];
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            pinch.current = { dist, scale: view.current.scale };
            drag.current = null;
            return;
          }
          wrapRef.current?.classList.add("dragging");
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            vx: view.current.x,
            vy: view.current.y,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          if (pointers.current.has(e.pointerId)) {
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }
          if (pointers.current.size === 2 && pinch.current) {
            const pts = [...pointers.current.values()];
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const rect = canvasRef.current!.getBoundingClientRect();
            const cx = (pts[0].x + pts[1].x) / 2 - rect.left;
            const cy = (pts[0].y + pts[1].y) / 2 - rect.top;
            const before = toWorld(cx, cy);
            view.current.scale = Math.min(12, Math.max(0.05, pinch.current.scale * (dist / pinch.current.dist)));
            view.current.x = cx - (before.x - bounds.minX) * view.current.scale;
            view.current.y = cy - (before.y - bounds.minY) * view.current.scale;
            draw();
            return;
          }
          if (drag.current) {
            const dx = e.clientX - drag.current.x;
            const dy = e.clientY - drag.current.y;
            if (Math.hypot(dx, dy) > 3) drag.current.moved = true;
            view.current.x = drag.current.vx + dx;
            view.current.y = drag.current.vy + dy;
            draw();
            return;
          }
          // hover highlight
          const rect = canvasRef.current!.getBoundingClientRect();
          const world = toWorld(e.clientX - rect.left, e.clientY - rect.top);
          const hit = hitHotspot(world.x, world.y);
          const next = hit?.label ?? null;
          if (next !== hover.current) {
            hover.current = next;
            draw();
          }
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinch.current = null;
          wrapRef.current?.classList.remove("dragging");
          if (drag.current && !drag.current.moved && pointers.current.size === 0) {
            const rect = canvasRef.current!.getBoundingClientRect();
            const world = toWorld(e.clientX - rect.left, e.clientY - rect.top);
            const hit = hitHotspot(world.x, world.y);
            selected.current = hit?.label ?? null;
            onSelect(selected.current);
            draw();
          }
          if (pointers.current.size === 0) drag.current = null;
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          pinch.current = null;
          drag.current = null;
          wrapRef.current?.classList.remove("dragging");
        }}
        onPointerLeave={() => {
          if (hover.current) {
            hover.current = null;
            draw();
          }
        }}
      />
      <button
        type="button"
        onClick={fit}
        className="absolute right-3 top-3 z-[4] rounded-md border border-white/15 bg-black/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-black/80"
      >
        Enquadrar
      </button>
    </div>
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
