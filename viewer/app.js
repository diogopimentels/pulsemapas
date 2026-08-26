/* BRASIL MAPAS local viewer */

const COLORS = {
  1: "#e36b6b",
  2: "#e6b35a",
  3: "#3ecf8e",
  4: "#6db3e8",
  5: "#b38de8",
  6: "#f0d56a",
  7: "#7ad7c7",
  8: "#f28bb5",
  9: "#9ad17b",
  10: "#7aa2ff",
  11: "#ff9b6a",
  12: "#c2d4c8",
  13: "#ffffff",
};

const state = {
  catalog: null,
  items: [],
  filtered: [],
  current: null,
  parsed: [],
  image: null,
  bounds: null,
  view: { x: 0, y: 0, scale: 1 },
  drag: null,
  selected: null,
  toggles: {
    jumpers: true,
    regions: true,
    texts: true,
    pads: true,
    other: true,
  },
};

const $ = (id) => document.getElementById(id);

function colorOf(idx) {
  const n = Number(idx);
  return COLORS[n] || COLORS[((Math.abs(n) || 10) % 13) + 1] || "#3ecf8e";
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function parsePath(line) {
  const m = line.match(/BEGIN\s*>\s*(.*?)<\s*END/i);
  if (!m) return [];
  return m[1]
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const parts = p.split(",");
      if (parts.length < 3) return null;
      return { flags: num(parts[0]), x: num(parts[1]), y: num(parts[2]) };
    })
    .filter(Boolean);
}

function parseLabel(line) {
  if (!line || !line.startsWith("Label") || !line.includes("|")) return null;
  const p = line.split("|");
  const type = p[0];
  const base = {
    type,
    id: p[1],
    net: p[2],
    raw: line,
    colorIdx: p[4],
  };

  switch (type) {
    case "LabelSimple":
      return {
        ...base,
        kind: "texts",
        text: p[3] || "",
        colorIdx: p[4],
        fontSize: num(p[6], 14),
        x: num(p[7]),
        y: num(p[8]),
        w: num(p[11], 80),
      };
    case "LabelComment":
      return {
        ...base,
        kind: "texts",
        text: p[3] || "",
        colorIdx: p[4],
        x: num(p[7]),
        y: num(p[8]),
        x2: num(p[9]),
        y2: num(p[10]),
        w: num(p[11], 100),
      };
    case "LabelNumber":
      return {
        ...base,
        kind: "texts",
        text: p[3] || "",
        colorIdx: p[4],
        x: num(p[7]),
        y: num(p[8]),
        x2: num(p[9]),
        y2: num(p[10]),
      };
    case "LabelRegion":
    case "LabelBorde":
      return {
        ...base,
        kind: "regions",
        title: p[10] || p[3] || type,
        desc: p[19] || p[11] || "",
        colorIdx: p[4],
        x1: num(p[13]),
        y1: num(p[14]),
        x2: num(p[15]),
        y2: num(p[16]),
      };
    case "LabelIc":
      return {
        ...base,
        kind: "regions",
        title: p[9] || p[3] || "IC",
        desc: p[10] || "",
        colorIdx: p[4],
        x1: num(p[13]),
        y1: num(p[14]),
        x2: num(p[15]),
        y2: num(p[16]),
      };
    case "LabelJumper":
      return {
        ...base,
        kind: "jumpers",
        text: p[3] || "",
        colorIdx: p[4],
        points: parsePath(line),
      };
    case "LabelPadCir":
      return {
        ...base,
        kind: "pads",
        text: p[3] || "",
        colorIdx: p[4],
        x: num(p[12]),
        y: num(p[13]),
        r: Math.max(4, num(p[15], 8) || num(p[14], 12) / 4),
      };
    case "LabelPadPin":
    case "LabelPad":
      return {
        ...base,
        kind: "pads",
        text: p[3] || "",
        colorIdx: p[4],
        x: num(p[12]),
        y: num(p[13]),
        w: Math.max(8, num(p[10], 20)),
        h: Math.max(8, num(p[11], 14)),
      };
    case "LabelFlecha":
    case "LabelLibrary":
      return {
        ...base,
        kind: "other",
        text: p[3] || type,
        colorIdx: p[4],
        x: num(p[12]),
        y: num(p[13]),
      };
    case "LabelMeasureA":
    case "LabelMeasureB":
      return {
        ...base,
        kind: "other",
        text: p[9] || p[3] || type,
        colorIdx: p[4],
        x1: num(p[10]),
        y1: num(p[11]),
        x2: num(p[12]),
        y2: num(p[13]),
      };
    default:
      return { ...base, kind: "other", text: p[3] || type };
  }
}

function collectBounds(labels, imgW, imgH) {
  let minX = 0;
  let minY = 0;
  let maxX = imgW || 800;
  let maxY = imgH || 600;
  const push = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const L of labels) {
    push(L.x, L.y);
    push(L.x2, L.y2);
    push(L.x1, L.y1);
    if (L.points) L.points.forEach((pt) => push(pt.x, pt.y));
  }
  const pad = 40;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

function hitTest(mx, my) {
  // reverse for top-most
  for (let i = state.parsed.length - 1; i >= 0; i--) {
    const L = state.parsed[i];
    if (!state.toggles[L.kind]) continue;
    if (L.kind === "regions" && L.x1 != null) {
      const x = Math.min(L.x1, L.x2);
      const y = Math.min(L.y1, L.y2);
      const w = Math.abs(L.x2 - L.x1);
      const h = Math.abs(L.y2 - L.y1);
      if (mx >= x && mx <= x + w && my >= y && my <= y + h) return L;
    }
    if (L.points && L.points.length) {
      for (const pt of L.points) {
        if (Math.hypot(mx - pt.x, my - pt.y) < 10 / state.view.scale) return L;
      }
    }
    if (L.x != null && L.y != null) {
      const r = (L.r || 12) + 6;
      if (Math.hypot(mx - L.x, my - L.y) < r) return L;
    }
  }
  return null;
}

function draw() {
  const canvas = $("stage");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  if (!state.bounds) return;
  const { view, bounds, image, parsed } = state;

  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-bounds.minX, -bounds.minY);

  // board image at PCB origin
  if (image) {
    ctx.drawImage(image, 0, 0);
  } else {
    ctx.fillStyle = "#18221d";
    ctx.fillRect(0, 0, 900, 700);
    ctx.fillStyle = "#8fa399";
    ctx.font = "16px sans-serif";
    ctx.fillText("imagem indisponível", 20, 40);
  }

  for (const L of parsed) {
    if (!state.toggles[L.kind]) continue;
    const col = colorOf(L.colorIdx);
    ctx.lineWidth = 1.5 / view.scale;

    if (L.kind === "jumpers" && L.points?.length) {
      ctx.strokeStyle = col;
      ctx.beginPath();
      L.points.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      for (const pt of L.points) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.5 / view.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (L.kind === "regions" && L.x1 != null) {
      const x = Math.min(L.x1, L.x2);
      const y = Math.min(L.y1, L.y2);
      const w = Math.abs(L.x2 - L.x1);
      const h = Math.abs(L.y2 - L.y1);
      ctx.fillStyle = col + "33";
      ctx.strokeStyle = col;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      if (L.title && !/^title\s*\d+$/i.test(L.title) && L.title !== "Description") {
        ctx.fillStyle = col;
        ctx.font = `${12 / view.scale}px sans-serif`;
        ctx.fillText(L.title, x + 4, y - 4);
      }
    }

    if (L.kind === "texts") {
      ctx.fillStyle = col;
      ctx.font = `${Math.max(10, L.fontSize || 14)}px sans-serif`;
      if (L.x2 != null && (L.x2 !== L.x || L.y2 !== L.y)) {
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        ctx.lineTo(L.x2, L.y2);
        ctx.stroke();
      }
      ctx.fillText(L.text || "", L.x, L.y);
    }

    if (L.kind === "pads") {
      ctx.strokeStyle = col;
      ctx.fillStyle = col + "55";
      if (L.r != null) {
        ctx.beginPath();
        ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(L.x - (L.w || 16) / 2, L.y - (L.h || 12) / 2, L.w || 16, L.h || 12);
        ctx.strokeRect(L.x - (L.w || 16) / 2, L.y - (L.h || 12) / 2, L.w || 16, L.h || 12);
      }
      if (L.text) {
        ctx.fillStyle = col;
        ctx.font = `${11}px sans-serif`;
        ctx.fillText(L.text, L.x + 8, L.y - 6);
      }
    }

    if (L.kind === "other") {
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      if (L.x1 != null) {
        ctx.beginPath();
        ctx.moveTo(L.x1, L.y1);
        ctx.lineTo(L.x2, L.y2);
        ctx.stroke();
      } else if (L.x != null) {
        ctx.beginPath();
        ctx.arc(L.x, L.y, 5, 0, Math.PI * 2);
        ctx.stroke();
        if (L.text) ctx.fillText(L.text, L.x + 8, L.y);
      }
    }

    if (state.selected === L) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 / view.scale;
      if (L.x1 != null) {
        ctx.strokeRect(
          Math.min(L.x1, L.x2) - 2,
          Math.min(L.y1, L.y2) - 2,
          Math.abs(L.x2 - L.x1) + 4,
          Math.abs(L.y2 - L.y1) + 4
        );
      } else if (L.x != null) {
        ctx.beginPath();
        ctx.arc(L.x, L.y, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function fitView() {
  if (!state.bounds) return;
  const canvas = $("stage");
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const scale = Math.min(w / state.bounds.width, h / state.bounds.height) * 0.92;
  state.view.scale = Math.max(0.05, scale);
  state.view.x = (w - state.bounds.width * state.view.scale) / 2;
  state.view.y = (h - state.bounds.height * state.view.scale) / 2;
  draw();
}

function screenToWorld(sx, sy) {
  const { view, bounds } = state;
  return {
    x: (sx - view.x) / view.scale + bounds.minX,
    y: (sy - view.y) / view.scale + bounds.minY,
  };
}

function renderList() {
  const list = $("list");
  list.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const item of state.filtered) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "item" + (state.current?.id === item.id ? " active" : "");
    btn.innerHTML = `
      <div class="cat">${escapeHtml(item.categoria)} › ${escapeHtml(item.sub_categoria)}</div>
      <div class="name">${escapeHtml(item.solucion)}</div>
      <div class="meta">#${item.id} · ${item.pcb_lines || "?"} labels</div>
    `;
    btn.addEventListener("click", () => openBoard(item));
    frag.appendChild(btn);
  }
  list.appendChild(frag);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function applyFilters() {
  const q = $("search").value.trim().toLowerCase();
  const cat = $("categoria").value;
  state.filtered = state.items.filter((it) => {
    if (cat && it.categoria !== cat) return false;
    if (!q) return true;
    const blob = `${it.categoria} ${it.sub_categoria} ${it.solucion} ${it.id}`.toLowerCase();
    return blob.includes(q);
  });
  renderList();
}

async function openBoard(item) {
  state.current = item;
  renderList();
  $("board-title").textContent = `${item.categoria} › ${item.sub_categoria} › ${item.solucion}`;
  $("empty").hidden = true;
  $("stage-wrap").hidden = false;
  $("selected").textContent = "carregando…";

  const board = await fetch(`data/${item.file}`).then((r) => r.json());
  const labels = (board.pcb_txt || []).map(parseLabel).filter(Boolean);
  state.parsed = labels;

  const stats = {};
  for (const L of labels) stats[L.type] = (stats[L.type] || 0) + 1;
  $("label-stats").innerHTML = Object.entries(stats)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<div><span>${escapeHtml(k)}</span><span>${v}</span></div>`)
    .join("") || "<div><span>nenhum</span><span>0</span></div>";

  const img = new Image();
  img.decoding = "async";
  const local = item.local_image ? `data/${item.local_image}` : null;
  const remote = board.url_image || item.url_image || "";

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.onload = done;
    img.onerror = () => {
      if (local && img.src.endsWith(item.local_image)) {
        // try remote fallback
        if (remote) {
          img.src = remote;
          return;
        }
      }
      state.image = null;
      done();
    };
    img.src = local || remote || "";
    if (!img.src) {
      state.image = null;
      done();
    }
  });

  state.image = img.complete && img.naturalWidth ? img : null;
  const iw = state.image?.naturalWidth || 900;
  const ih = state.image?.naturalHeight || 700;
  state.bounds = collectBounds(labels, iw, ih);
  state.selected = null;
  $("selected").textContent = "nenhum";
  fitView();
}

async function boot() {
  try {
    const catalog = await fetch("data/catalog.json").then((r) => {
      if (!r.ok) throw new Error("catalog.json não encontrado — rode dump_catalog.py");
      return r.json();
    });
    state.catalog = catalog;
    state.items = catalog.items || [];
    $("meta").textContent = `${catalog.count} placas · ${catalog.generated_at || ""}`;

    const cats = [...new Set(state.items.map((i) => i.categoria).filter(Boolean))].sort();
    const sel = $("categoria");
    for (const c of cats) {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    }

    applyFilters();

    // open first bosch diesel hardware if present
    const prefer =
      state.items.find((i) => i.id === 31) ||
      state.items.find((i) => /BOSCH/i.test(i.categoria)) ||
      state.items[0];
    if (prefer) openBoard(prefer);
  } catch (err) {
    $("meta").textContent = "dump pendente";
    $("empty").querySelector("p").textContent = String(err.message || err);
  }
}

function wire() {
  $("search").addEventListener("input", applyFilters);
  $("categoria").addEventListener("change", applyFilters);
  $("btn-fit").addEventListener("click", fitView);
  $("btn-reset").addEventListener("click", () => {
    state.view = { x: 40, y: 40, scale: 1 };
    draw();
  });

  for (const [id, key] of [
    ["tog-jumpers", "jumpers"],
    ["tog-regions", "regions"],
    ["tog-texts", "texts"],
    ["tog-pads", "pads"],
    ["tog-other", "other"],
  ]) {
    $(id).addEventListener("change", (e) => {
      state.toggles[key] = e.target.checked;
      draw();
    });
  }

  const wrap = $("stage-wrap");
  const canvas = $("stage");

  canvas.addEventListener("wheel", (e) => {
    if (!state.bounds) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    state.view.scale = Math.min(8, Math.max(0.05, state.view.scale * factor));
    state.view.x = sx - (before.x - state.bounds.minX) * state.view.scale;
    state.view.y = sy - (before.y - state.bounds.minY) * state.view.scale;
    draw();
  }, { passive: false });

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    wrap.classList.add("dragging");
    state.drag = { x: e.clientX, y: e.clientY, vx: state.view.x, vy: state.view.y, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!state.drag) return;
    const dx = e.clientX - state.drag.x;
    const dy = e.clientY - state.drag.y;
    if (Math.hypot(dx, dy) > 3) state.drag.moved = true;
    state.view.x = state.drag.vx + dx;
    state.view.y = state.drag.vy + dy;
    draw();
  });
  canvas.addEventListener("pointerup", (e) => {
    wrap.classList.remove("dragging");
    if (state.drag && !state.drag.moved && state.bounds) {
      const rect = canvas.getBoundingClientRect();
      const world = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const hit = hitTest(world.x, world.y);
      state.selected = hit;
      $("selected").textContent = hit
        ? `${hit.type} #${hit.id}\nnet: ${hit.net}\n${hit.text || hit.title || ""}\n\n${hit.raw}`
        : "nenhum";
      draw();
    }
    state.drag = null;
  });

  window.addEventListener("resize", () => draw());
}

wire();
boot();
