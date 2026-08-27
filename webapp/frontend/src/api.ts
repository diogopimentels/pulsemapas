const TOKEN_KEY = "bm_token";
const USER_KEY = "bm_user";
const PROFILE_KEY = "bm_profile";

export type Profile = {
  username: string;
  display_name: string;
  role: "master" | "admin" | "client";
  team: { slug: string; name: string };
  package?: { ecumap: boolean; ecurepair: boolean };
  expires_at?: string | null;
  is_trial?: boolean;
};

/** Admin master ou admin de equipe → painel /admin */
export function isStaff(role: Profile["role"] | string | null | undefined) {
  return role === "master" || role === "admin";
}

export type HubTool = {
  id: string;
  name: string;
  tagline: string;
  kind: "internal" | "external";
  status: "online" | "soon" | "locked";
  locked?: boolean;
  url?: string | null;
  logo: string;
  logo_dark: string;
};

export type PackageFlags = { ecumap: boolean; ecurepair: boolean };

export type TeamClient = {
  id: number;
  username: string;
  display_name: string | null;
  active: boolean;
  created_at: string;
  last_login: string | null;
  expires_at?: string | null;
  is_trial?: boolean;
  package?: PackageFlags;
  team?: { slug: string; name: string };
  team_id?: number;
};

export type TeamOverview = {
  scope?: "master" | "team";
  team: { slug: string; name: string };
  admins: string[];
  clients_total: number;
  clients_active: number;
  teams_total?: number;
  admins_total?: number;
  trials_active?: number;
};

export type AdminTeam = {
  id: number;
  slug: string;
  name: string;
  created_at: string;
  admins: number;
  clients: number;
};

export type TeamAdmin = {
  id: number;
  username: string;
  display_name: string | null;
  active: boolean;
  created_at: string;
  last_login: string | null;
  team: { id: number; slug: string; name: string };
};

export type IpBan = {
  id: number;
  ip: string;
  reason: string | null;
  team_id: number | null;
  global: boolean;
  created_at: string;
};

export type TelemetryItem = {
  id: number;
  event: string;
  username: string | null;
  team_name: string | null;
  ip: string | null;
  meta: Record<string, unknown>;
  created_at: string;
};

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
  /** Nome do circuito traduzido pra oficina (null p/ nets autogerados) */
  net_label?: string | null;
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

export function setSession(token: string, username: string, profile?: Profile) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, username);
  if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function getProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function setProfile(profile: Profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PROFILE_KEY);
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

export type EcuBrand = {
  name: string;
  slug: string;
  count: number;
  logo: string | null;
};

export type EcuManualListItem = {
  id: number;
  manual_id: string;
  title: string;
  subtitle: string | null;
  tipo: string | null;
  vehicles: number;
  models: string[];
};

export type EcuTag = {
  id?: number;
  label?: string;
  box?: { top: number; left: number; width: number; height: number };
};

export type EcuBoard = {
  img: string;
  label: string;
  ref_w: number;
  ref_h: number;
  image_url: string | null;
  tags: EcuTag[];
};

export type EcuManual = {
  id: string;
  title: string;
  subtitle: string;
  tipo: string;
  full_title: string;
  items: Array<{ marca?: string; modelo?: string; ano_texto?: string }>;
  boards: EcuBoard[];
};

export function ecuImageUrl(path: string | null | undefined) {
  if (!path) return "";
  const token = getToken();
  const joiner = path.includes("?") ? "&" : "?";
  return token ? `${API_BASE}${path}${joiner}token=${encodeURIComponent(token)}` : `${API_BASE}${path}`;
}

export function boardImageUrl(boardId: number) {
  const token = getToken();
  const q = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${API_BASE}/boards/${boardId}/image${q}`;
}

export const api = {
  login: (username: string, password: string) =>
    request<{ ok: boolean; token: string } & Profile>("/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<{ ok: boolean } & Profile>("/me"),
  changePassword: (current: string, next: string) =>
    request<{ ok: boolean }>("/me/password", {
      method: "POST",
      body: JSON.stringify({ current, new: next }),
    }),
  hub: () => request<{ ok: boolean; tools: HubTool[] } & Profile>("/hub"),
  ecuBrands: () => request<{ ok: boolean; items: EcuBrand[] }>("/ecuworld/brands"),
  ecuManuals: (params: { marca?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params.marca) qs.set("marca", params.marca);
    if (params.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs}` : "";
    return request<{ ok: boolean; items: EcuManualListItem[] }>(`/ecuworld/manuals${suffix}`);
  },
  ecuManual: (id: string) => request<EcuManual & { ok: boolean }>(`/ecuworld/manuals/${encodeURIComponent(id)}`),
  track: (event: string, meta?: Record<string, unknown>) =>
    request<{ ok: boolean }>("/telemetry", {
      method: "POST",
      body: JSON.stringify({ event, meta }),
    }).catch(() => ({ ok: false as const })),
  adminOverview: () => request<{ ok: boolean } & TeamOverview>("/admin/overview"),
  adminClients: () => request<{ ok: boolean; items: TeamClient[] }>("/admin/clients"),
  adminCreateClient: (data: {
    username: string;
    password: string;
    display_name?: string;
    package?: PackageFlags;
    team_id?: number;
  }) =>
    request<{ ok: boolean; client: TeamClient }>("/admin/clients", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminCreateTrial: (data?: {
    username?: string;
    display_name?: string;
    package?: PackageFlags;
    hours?: number;
  }) =>
    request<{ ok: boolean; client: TeamClient; password: string; expires_at: string }>(
      "/admin/clients/trial",
      { method: "POST", body: JSON.stringify(data || {}) },
    ),
  adminPatchClient: (
    id: number,
    data: {
      display_name?: string;
      password?: string;
      active?: boolean;
      package?: PackageFlags;
    },
  ) =>
    request<{ ok: boolean; client: TeamClient }>(`/admin/clients/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  adminDeleteClient: (id: number) =>
    request<{ ok: boolean }>(`/admin/clients/${id}`, { method: "DELETE" }),
  adminBans: () => request<{ ok: boolean; items: IpBan[] }>("/admin/ip-bans"),
  adminCreateBan: (data: { ip: string; reason?: string; global_ban?: boolean }) =>
    request<{ ok: boolean; id: number }>("/admin/ip-bans", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminDeleteBan: (id: number) =>
    request<{ ok: boolean }>(`/admin/ip-bans/${id}`, { method: "DELETE" }),
  adminTelemetry: (limit = 100) =>
    request<{ ok: boolean; items: TelemetryItem[] }>(`/admin/telemetry?limit=${limit}`),
  masterTeams: () => request<{ ok: boolean; items: AdminTeam[] }>("/master/teams"),
  masterCreateTeam: (data: {
    name: string;
    slug?: string;
    admins: { username: string; password: string; display_name?: string }[];
  }) =>
    request<{
      ok: boolean;
      team: { id: number; slug: string; name: string };
      admins: { id: number; username: string; display_name: string; password: string }[];
    }>("/master/teams", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  masterAdmins: () => request<{ ok: boolean; items: TeamAdmin[] }>("/master/admins"),
  masterCreateAdmin: (data: {
    username: string;
    password: string;
    display_name?: string;
    team_id: number;
  }) =>
    request<{ ok: boolean; admin: TeamAdmin }>("/master/admins", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  masterDeleteAdmin: (id: number) =>
    request<{ ok: boolean }>(`/master/admins/${id}`, { method: "DELETE" }),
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
