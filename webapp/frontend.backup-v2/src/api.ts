const TOKEN_KEY = "bm_token";
const USER_KEY = "bm_user";

export type BoardListItem = {
  id: number;
  categoria: string;
  sub_categoria: string;
  solucion: string;
  estado: string | null;
  date_creation: string | null;
  url_image: string | null;
  image_path: string | null;
  label_count: number;
};

export type Label = {
  id: number;
  type: string;
  source_id: string | null;
  net: string | null;
  color_idx: number | null;
  text: string | null;
  title: string | null;
  description: string | null;
  x: number | null;
  y: number | null;
  x2: number | null;
  y2: number | null;
  x1: number | null;
  y1: number | null;
  radius: number | null;
  width: number | null;
  height: number | null;
  font_size?: number | null;
  path_json: { flags: number; x: number; y: number }[] | null;
  sort_order: number;
};

export type BoardDetail = BoardListItem & {
  labels: Label[];
  image_url: string | null;
  pcb_txt_json?: unknown;
};

export type Montadora = {
  slug: string;
  name: string;
  logo: string | null;
  count: number;
  categorias: string[];
  kind: string;
};

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUsername(): string | null {
  return localStorage.getItem(USER_KEY);
}

export function setSession(token: string, username: string) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, username);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401) {
    clearSession();
    throw new Error("UNAUTHORIZED");
  }
  if (!res.ok) {
    let msg = `${res.status} ${path}`;
    try {
      const body = await res.json();
      if (body?.detail) msg = typeof body.detail === "string" ? body.detail : msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json();
}

export function boardImageUrl(boardId: number) {
  const token = getToken();
  const q = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${API_BASE}/boards/${boardId}/image${q}`;
}

export const api = {
  login: (username: string, password: string) =>
    request<{ ok: boolean; token: string; username: string }>("/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<{ ok: boolean; username: string }>("/me"),
  montadoras: () =>
    request<{ montadoras: Montadora[]; centrais: Montadora[] }>("/montadoras"),
  stats: () =>
    request<{ boards: number; labels: number; categorias: { categoria: string; n: number }[] }>(
      "/stats",
    ),
  categorias: () => request<{ categoria: string; n: number }[]>("/categorias"),
  boards: (params: { q?: string; categoria?: string; montadora?: string; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.categoria) sp.set("categoria", params.categoria);
    if (params.montadora) sp.set("montadora", params.montadora);
    sp.set("limit", String(params.limit ?? 300));
    return request<{ total: number; items: BoardListItem[] }>(`/boards?${sp}`);
  },
  board: (id: number) => request<BoardDetail>(`/boards/${id}`),
};
