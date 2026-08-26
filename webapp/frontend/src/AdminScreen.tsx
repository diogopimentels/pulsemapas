import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  clearSession,
  getProfile,
  type AdminTeam,
  type IpBan,
  type PackageFlags,
  type TeamAdmin,
  type TeamClient,
  type TeamOverview,
  type TelemetryItem,
} from "@/api";
import "./admin/pulse-admin.css";

type Props = {
  onLogout: () => void;
  onBack?: () => void;
};

type Tab = "painel" | "clients" | "create" | "teams" | "admins" | "bans" | "telemetry";
type PkgChoice = "completo" | "ecumap" | "ecurepair";

function fmtDate(s: string | null | undefined): string {
  if (!s) return "—";
  const d = new Date(s.replace(" ", "T") + (s.includes("Z") ? "" : "Z"));
  if (Number.isNaN(d.getTime())) return s;
  return (
    d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) +
    " · " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}

function pkgLabel(p?: PackageFlags) {
  if (!p) return "Completo (ECUmap + ECU World)";
  if (p.ecumap && p.ecurepair) return "Completo (ECUmap + ECU World)";
  if (p.ecumap) return "ECUmap";
  if (p.ecurepair) return "ECU World";
  return "Sem pacote";
}

function flagsFromChoice(choice: PkgChoice): PackageFlags {
  if (choice === "ecumap") return { ecumap: true, ecurepair: false };
  if (choice === "ecurepair") return { ecumap: false, ecurepair: true };
  return { ecumap: true, ecurepair: true };
}

const TRIAL_PRESETS = [
  { label: "3h", hours: 3 },
  { label: "2h", hours: 2 },
  { label: "1h", hours: 1 },
  { label: "20 min", hours: 20 / 60 },
  { label: "10 min", hours: 10 / 60 },
  { label: "5 min", hours: 5 / 60 },
] as const;

function formatTrialLabel(hours: number): string {
  const minutes = Math.round(hours * 60);
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m} min`;
}

function buildClientWhatsApp(opts: {
  username: string;
  password: string;
  package: PackageFlags;
  trialHours?: number;
}) {
  const link = window.location.origin;
  const pkg = pkgLabel(opts.package);
  const trial = opts.trialHours
    ? `\n⏳ Teste: ${formatTrialLabel(opts.trialHours)} (depois libera a assinatura)`
    : "";
  return [
    "Olá! Sua conta *Pulse Mapas* está pronta ✅",
    "",
    `🔗 Acesso: ${link}`,
    `👤 Usuário: ${opts.username}`,
    `🔑 Senha: ${opts.password}`,
    `📦 Pacote: ${pkg}${trial}`,
    "",
    "Qualquer dúvida, estou à disposição.",
  ].join("\n");
}

export function AdminScreen({ onLogout, onBack }: Props) {
  const profile = getProfile();
  const isMaster = profile?.role === "master";
  const [tab, setTab] = useState<Tab>("painel");
  const [navOpen, setNavOpen] = useState(false);
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [clients, setClients] = useState<TeamClient[]>([]);
  const [teams, setTeams] = useState<AdminTeam[]>([]);
  const [admins, setAdmins] = useState<TeamAdmin[]>([]);
  const [bans, setBans] = useState<IpBan[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const [newUser, setNewUser] = useState("");
  const [newPass, setNewPass] = useState("");
  const [pkgChoice, setPkgChoice] = useState<PkgChoice>("completo");
  const [trialHours, setTrialHours] = useState(3);
  const [teamId, setTeamId] = useState<number | "">("");
  const [creating, setCreating] = useState(false);
  const [waMsg, setWaMsg] = useState<string | null>(null);
  const [clientQuery, setClientQuery] = useState("");

  const [teamName, setTeamName] = useState("");
  const [admin1User, setAdmin1User] = useState("");
  const [admin1Pass, setAdmin1Pass] = useState("");
  const [admin2User, setAdmin2User] = useState("");
  const [admin2Pass, setAdmin2Pass] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);

  const [adminUser, setAdminUser] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminTeamId, setAdminTeamId] = useState<number | "">("");
  const [banIp, setBanIp] = useState("");
  const [banReason, setBanReason] = useState("");
  const [banGlobal, setBanGlobal] = useState(false);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const fail = useCallback(
    (e: unknown) => {
      const msg = String((e as Error).message || e);
      if (msg === "UNAUTHORIZED") {
        clearSession();
        onLogout();
        return;
      }
      setError(msg);
    },
    [onLogout],
  );

  const reload = useCallback(async () => {
    setError(null);
    const ov = await api.adminOverview();
    setOverview(ov);
    const cl = await api.adminClients();
    setClients(cl.items);
    if (isMaster) {
      const [t, a] = await Promise.all([api.masterTeams(), api.masterAdmins()]);
      setTeams(t.items);
      setAdmins(a.items);
      setTeamId((prev) => prev || (t.items[0]?.id ?? ""));
      setAdminTeamId((prev) => prev || (t.items[0]?.id ?? ""));
    }
    const [b, tel] = await Promise.all([api.adminBans(), api.adminTelemetry(80)]);
    setBans(b.items);
    setTelemetry(tel.items);
  }, [isMaster]);

  useEffect(() => {
    reload()
      .catch(fail)
      .finally(() => setLoading(false));
    return () => window.clearTimeout(toastTimer.current);
  }, [reload, fail]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setNavOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function go(next: Tab) {
    setTab(next);
    setNavOpen(false);
    setError(null);
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      flash("Mensagem copiada");
    } catch {
      flash("Não foi possível copiar");
    }
  }

  async function onCreateClient(e: FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    const username = newUser.trim();
    const password = newPass;
    const packageFlags = flagsFromChoice(pkgChoice);
    try {
      await api.adminCreateClient({
        username,
        password,
        package: packageFlags,
        team_id: isMaster && teamId ? Number(teamId) : undefined,
      });
      setWaMsg(buildClientWhatsApp({ username, password, package: packageFlags }));
      setNewUser("");
      setNewPass("");
      flash("Conta criada");
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setCreating(false);
    }
  }

  async function onTrial() {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const packageFlags = flagsFromChoice(pkgChoice);
      const r = await api.adminCreateTrial({
        package: packageFlags,
        hours: trialHours,
      });
      setWaMsg(
        buildClientWhatsApp({
          username: r.client.username,
          password: r.password,
          package: packageFlags,
          trialHours,
        }),
      );
      flash(`Teste ${formatTrialLabel(trialHours)} criado`);
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(c: TeamClient) {
    try {
      await api.adminPatchClient(c.id, { active: !c.active });
      flash(c.active ? "Conta bloqueada" : "Conta liberada");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function resetPassword(c: TeamClient) {
    const pass = window.prompt(`Nova senha para ${c.username}:`, "102030");
    if (!pass) return;
    try {
      await api.adminPatchClient(c.id, { password: pass });
      flash(`Senha resetada para: ${pass}`);
    } catch (err) {
      fail(err);
    }
  }

  async function setPackage(c: TeamClient, packageFlags: PackageFlags) {
    try {
      await api.adminPatchClient(c.id, { package: packageFlags });
      flash(`Pacote: ${pkgLabel(packageFlags)}`);
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function removeClient(c: TeamClient) {
    if (!window.confirm(`Excluir definitivamente a conta ${c.username}?`)) return;
    try {
      await api.adminDeleteClient(c.id);
      flash("Conta excluída");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function onCreateTeam(e: FormEvent) {
    e.preventDefault();
    if (creatingTeam) return;
    setCreatingTeam(true);
    setError(null);
    try {
      await api.masterCreateTeam({
        name: teamName.trim(),
        admins: [
          { username: admin1User.trim(), password: admin1Pass },
          { username: admin2User.trim(), password: admin2Pass },
        ],
      });
      setTeamName("");
      setAdmin1User("");
      setAdmin1Pass("");
      setAdmin2User("");
      setAdmin2Pass("");
      flash("Equipe + 2 admins criados");
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setCreatingTeam(false);
    }
  }

  async function onCreateAdmin(e: FormEvent) {
    e.preventDefault();
    if (!adminTeamId) return;
    try {
      await api.masterCreateAdmin({
        username: adminUser.trim(),
        password: adminPass,
        display_name: adminName.trim() || undefined,
        team_id: Number(adminTeamId),
      });
      setAdminUser("");
      setAdminPass("");
      setAdminName("");
      flash("Admin criado");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function removeAdmin(a: TeamAdmin) {
    if (!window.confirm(`Remover admin ${a.username}?`)) return;
    try {
      await api.masterDeleteAdmin(a.id);
      flash("Admin removido");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function onBan(e: FormEvent) {
    e.preventDefault();
    try {
      await api.adminCreateBan({
        ip: banIp.trim(),
        reason: banReason.trim() || undefined,
        global_ban: isMaster && banGlobal,
      });
      setBanIp("");
      setBanReason("");
      flash("IP banido");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  async function removeBan(b: IpBan) {
    try {
      await api.adminDeleteBan(b.id);
      flash("Ban removido");
      await reload();
    } catch (err) {
      fail(err);
    }
  }

  const nav: { id: Tab; label: string; masterOnly?: boolean }[] = [
    { id: "painel", label: "Painel" },
    { id: "clients", label: "Usuários" },
    { id: "create", label: "Cadastrar" },
    { id: "teams", label: "Equipes", masterOnly: true },
    { id: "admins", label: "Admins", masterOnly: true },
    { id: "bans", label: "IPs" },
    { id: "telemetry", label: "Logs" },
  ];

  const titles: Record<Tab, string> = {
    painel: "Painel",
    clients: "Usuários",
    create: "Cadastrar",
    teams: "Equipes",
    admins: "Admins",
    bans: "IPs",
    telemetry: "Logs",
  };

  const filteredClients = clients.filter((c) => {
    const q = clientQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.username.toLowerCase().includes(q) ||
      (c.display_name || "").toLowerCase().includes(q) ||
      (c.team?.name || "").toLowerCase().includes(q)
    );
  });

  const adminNameLabel = profile?.display_name || profile?.username || "Admin";
  const roleLabel = isMaster ? "Master" : "Administrador";

  return (
    <div className={`pa${navOpen ? " is-nav-open" : ""}`}>
      <div className="pa-layout">
        <aside className="pa-sidebar" aria-label="Menu admin">
          <div className="pa-sidebar__top">
            <button type="button" className="pa-sidebar__brand" onClick={() => go("painel")}>
              <img className="pa-sidebar__logo" src="/darkmode.png" alt="Pulse Mapas" />
              <span className="pa-sidebar__brand-text">
                <strong>Pulse Mapas</strong>
                <span>{isMaster ? "Admin master" : "Painel admin"}</span>
              </span>
            </button>
            <button
              type="button"
              className="pa-sidebar__close"
              aria-label="Fechar menu"
              onClick={() => setNavOpen(false)}
            >
              <span />
              <span />
            </button>
          </div>

          <nav className="pa-sidebar__nav">
            {nav
              .filter((n) => !n.masterOnly || isMaster)
              .map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={tab === n.id ? "is-active" : undefined}
                  onClick={() => go(n.id)}
                >
                  {n.label}
                </button>
              ))}
            {onBack && (
              <button
                type="button"
                onClick={() => {
                  setNavOpen(false);
                  onBack();
                }}
              >
                Hub
              </button>
            )}
            <button
              type="button"
              className="is-danger"
              onClick={() => {
                clearSession();
                onLogout();
              }}
            >
              Sair
            </button>
          </nav>

          <div className="pa-sidebar__user">
            <strong>{adminNameLabel}</strong>
            {roleLabel}
          </div>
        </aside>

        <button
          type="button"
          className="pa-backdrop"
          aria-label="Fechar menu"
          onClick={() => setNavOpen(false)}
        />

        <main className="pa-content">
          <div className="pa-topbar">
            <button
              type="button"
              className="pa-topbar__toggle"
              aria-expanded={navOpen}
              aria-label="Abrir menu"
              onClick={() => setNavOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>
            <div className="pa-topbar__title">{titles[tab]}</div>
          </div>

          {error && <div className="pa-alert pa-alert--error">{error}</div>}
          {loading && <div className="pa-empty">Carregando…</div>}

          {!loading && tab === "painel" && (
            <div>
              <h1 className="pa-title">Bem-vindo, {adminNameLabel.split(" ")[0]}</h1>
              <p className="pa-subtitle">
                {isMaster
                  ? "Painel master · equipes, admins e clientes."
                  : `Painel da equipe ${overview?.team.name || ""} · cadastro e controle de clientes.`}
              </p>

              <div className="pa-cards">
                <div className="pa-card">
                  <h3>Total de clientes</h3>
                  <div className="pa-value">{overview?.clients_total ?? 0}</div>
                  <div className="pa-mini">Cadastros no escopo</div>
                </div>
                <div className="pa-card">
                  <h3>Clientes ativos</h3>
                  <div className="pa-value">{overview?.clients_active ?? 0}</div>
                  <div className="pa-mini">Contas liberadas</div>
                </div>
                <div className="pa-card">
                  <h3>Admins</h3>
                  <div className="pa-value">
                    {isMaster ? (overview?.admins_total ?? 0) : (overview?.admins.length ?? 0)}
                  </div>
                  <div className="pa-mini">Acesso ao painel</div>
                </div>
                <div className="pa-card">
                  <h3>{isMaster ? "Equipes" : "Testes rápidos"}</h3>
                  <div className="pa-value">
                    {isMaster ? (overview?.teams_total ?? 0) : (overview?.trials_active ?? 0)}
                  </div>
                  <div className="pa-mini">
                    {isMaster ? "Revendas ativas" : "Contas trial em andamento"}
                  </div>
                </div>
              </div>

              <div className="pa-section">
                <h2>Últimos eventos</h2>
                {!telemetry.length ? (
                  <div className="pa-empty">Nenhum log encontrado ainda.</div>
                ) : (
                  <div className="pa-table-wrap">
                    <table className="pa-table">
                      <thead>
                        <tr>
                          <th>Quando</th>
                          <th>Evento</th>
                          <th>Usuário</th>
                          <th>Equipe</th>
                          <th>IP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {telemetry.slice(0, 12).map((t) => (
                          <tr key={t.id}>
                            <td>{fmtDate(t.created_at)}</td>
                            <td>{t.event}</td>
                            <td>{t.username || "—"}</td>
                            <td>{t.team_name || "—"}</td>
                            <td>{t.ip || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {!loading && tab === "create" && (
            <div>
              <h1 className="pa-title">Cadastrar usuário</h1>
              <p className="pa-subtitle">Cria a conta e gera mensagem pronta pro WhatsApp.</p>

              <form className="pa-form" style={{ maxWidth: 560 }} onSubmit={onCreateClient}>
                {isMaster && (
                  <>
                    <label className="pa-label">Equipe</label>
                    <select
                      className="pa-input"
                      value={teamId}
                      onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : "")}
                      required={teams.length > 0}
                    >
                      <option value="">Equipe…</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                <label className="pa-label">Usuário *</label>
                <input
                  className="pa-input"
                  placeholder="usuário"
                  value={newUser}
                  onChange={(e) => setNewUser(e.target.value)}
                  required
                  minLength={3}
                  autoComplete="off"
                />

                <label className="pa-label">Senha *</label>
                <input
                  className="pa-input"
                  placeholder="Defina uma senha"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  required
                  minLength={4}
                  autoComplete="new-password"
                />

                <label className="pa-label">Pacote</label>
                <div className="pa-pkg" role="radiogroup" aria-label="Pacote">
                  {(
                    [
                      ["completo", "Completo"],
                      ["ecumap", "ECUmap"],
                      ["ecurepair", "ECU World"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={pkgChoice === id}
                      className={`pa-pkg-opt${pkgChoice === id ? " is-on" : ""}`}
                      onClick={() => setPkgChoice(id)}
                    >
                      <span className="pa-pkg-box" aria-hidden />
                      {label}
                    </button>
                  ))}
                </div>

                <div className="pa-note">
                  <strong>WhatsApp</strong>
                  <span>Após criar, aparece a mensagem pronta pra colar no cliente.</span>
                </div>

                <span className="pa-label">Teste rápido</span>
                <div className="pa-trial" role="radiogroup" aria-label="Duração do teste">
                  {TRIAL_PRESETS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      role="radio"
                      aria-checked={trialHours === opt.hours}
                      className={`pa-trial-opt${trialHours === opt.hours ? " is-on" : ""}`}
                      onClick={() => setTrialHours(opt.hours)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button className="pa-btn" disabled={creating} type="submit">
                  {creating ? "Criando…" : "Cadastrar"}
                </button>
                <button
                  className="pa-btn pa-btn--ghost"
                  type="button"
                  disabled={creating}
                  onClick={onTrial}
                >
                  {creating ? "Criando…" : `Conta teste ${formatTrialLabel(trialHours)}`}
                </button>

                {waMsg && (
                  <div className="pa-wa">
                    <p className="pa-wa__title">Mensagem · WhatsApp</p>
                    <pre className="pa-wa__text">{waMsg}</pre>
                    <button type="button" className="pa-btn" onClick={() => copyText(waMsg)}>
                      Copiar mensagem
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {!loading && tab === "clients" && (
            <div>
              <h1 className="pa-title">Usuários</h1>
              <p className="pa-subtitle">Lista, pacote, bloqueio e exclusão de clientes.</p>

              <form
                className="pa-actions"
                style={{ marginBottom: 16, gap: 8 }}
                onSubmit={(e) => e.preventDefault()}
              >
                <input
                  className="pa-input"
                  style={{ flex: 1, minWidth: 220 }}
                  placeholder="Buscar usuário ou equipe"
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                />
                <button type="button" className="pa-btn pa-btn--sm" onClick={() => go("create")}>
                  Novo
                </button>
              </form>

              {!filteredClients.length ? (
                <div className="pa-empty">Nenhum cliente encontrado.</div>
              ) : (
                <div className="pa-table-wrap">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Usuário</th>
                        <th>Pacote</th>
                        <th>Equipe</th>
                        <th>Status</th>
                        <th>Acesso</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredClients.map((c) => (
                        <tr key={c.id}>
                          <td>{c.id}</td>
                          <td>
                            {c.display_name || c.username}
                            <div style={{ color: "var(--pa-muted)", fontSize: 12 }}>{c.username}</div>
                          </td>
                          <td>
                            {pkgLabel(c.package)}
                            {c.is_trial && (
                              <>
                                {" "}
                                <span className="pa-badge pa-badge--warn">teste</span>
                              </>
                            )}
                          </td>
                          <td>{c.team?.name || "—"}</td>
                          <td>
                            {c.active ? (
                              <span className="pa-badge pa-badge--ok">Ativo</span>
                            ) : (
                              <span className="pa-badge pa-badge--muted">Bloqueado</span>
                            )}
                          </td>
                          <td>{fmtDate(c.last_login)}</td>
                          <td>
                            <div className="pa-actions">
                              <button
                                type="button"
                                className="pa-link"
                                onClick={() => setPackage(c, { ecumap: true, ecurepair: true })}
                              >
                                Completo
                              </button>
                              <button
                                type="button"
                                className="pa-link"
                                onClick={() => setPackage(c, { ecumap: true, ecurepair: false })}
                              >
                                ECUmap
                              </button>
                              <button
                                type="button"
                                className="pa-link"
                                onClick={() => setPackage(c, { ecumap: false, ecurepair: true })}
                              >
                                ECU World
                              </button>
                              <button type="button" className="pa-link" onClick={() => resetPassword(c)}>
                                Resetar
                              </button>
                              <button type="button" className="pa-link" onClick={() => toggleActive(c)}>
                                {c.active ? "Bloquear" : "Liberar"}
                              </button>
                              <button
                                type="button"
                                className="pa-link is-danger"
                                onClick={() => removeClient(c)}
                              >
                                Excluir
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {!loading && tab === "teams" && isMaster && (
            <div>
              <h1 className="pa-title">Equipes</h1>
              <p className="pa-subtitle">Cria a revenda com administrador 1 e administrador 2.</p>

              <div className="pa-grid">
                <form className="pa-form" onSubmit={onCreateTeam}>
                  <label className="pa-label">Nome da equipe *</label>
                  <input
                    className="pa-input"
                    placeholder="ex: Remochips"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    required
                    minLength={2}
                  />

                  <div className="pa-section-block">
                    <label className="pa-label">Administrador 1</label>
                    <input
                      className="pa-input"
                      placeholder="usuário"
                      value={admin1User}
                      onChange={(e) => setAdmin1User(e.target.value)}
                      required
                      minLength={3}
                      autoComplete="off"
                      style={{ marginTop: 8 }}
                    />
                    <input
                      className="pa-input"
                      placeholder="senha"
                      value={admin1Pass}
                      onChange={(e) => setAdmin1Pass(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      style={{ marginTop: 8 }}
                    />
                  </div>

                  <div className="pa-section-block">
                    <label className="pa-label">Administrador 2</label>
                    <input
                      className="pa-input"
                      placeholder="usuário"
                      value={admin2User}
                      onChange={(e) => setAdmin2User(e.target.value)}
                      required
                      minLength={3}
                      autoComplete="off"
                      style={{ marginTop: 8 }}
                    />
                    <input
                      className="pa-input"
                      placeholder="senha"
                      value={admin2Pass}
                      onChange={(e) => setAdmin2Pass(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      style={{ marginTop: 8 }}
                    />
                  </div>

                  <button className="pa-btn" disabled={creatingTeam} type="submit">
                    {creatingTeam ? "Criando…" : "Criar equipe"}
                  </button>
                </form>

                <div className="pa-section">
                  <h2>Equipes ativas</h2>
                  {!teams.length ? (
                    <div className="pa-empty">Nenhuma equipe ainda.</div>
                  ) : (
                    <div className="pa-table-wrap">
                      <table className="pa-table" style={{ minWidth: 420 }}>
                        <thead>
                          <tr>
                            <th>Nome</th>
                            <th>Slug</th>
                            <th>Admins</th>
                            <th>Clientes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {teams.map((t) => (
                            <tr key={t.id}>
                              <td>{t.name}</td>
                              <td>{t.slug}</td>
                              <td>{t.admins}</td>
                              <td>{t.clients}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {!loading && tab === "admins" && isMaster && (
            <div>
              <h1 className="pa-title">Admins</h1>
              <p className="pa-subtitle">Admins extras de uma equipe já criada.</p>

              <div className="pa-grid">
                <form className="pa-form" onSubmit={onCreateAdmin}>
                  <label className="pa-label">Equipe *</label>
                  <select
                    className="pa-input"
                    value={adminTeamId}
                    onChange={(e) => setAdminTeamId(e.target.value ? Number(e.target.value) : "")}
                    required
                  >
                    <option value="">Equipe…</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <label className="pa-label">Usuário *</label>
                  <input
                    className="pa-input"
                    value={adminUser}
                    onChange={(e) => setAdminUser(e.target.value)}
                    required
                    minLength={3}
                  />
                  <label className="pa-label">Nome</label>
                  <input
                    className="pa-input"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                  />
                  <label className="pa-label">Senha *</label>
                  <input
                    className="pa-input"
                    value={adminPass}
                    onChange={(e) => setAdminPass(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                  />
                  <button className="pa-btn" type="submit">
                    Criar admin
                  </button>
                </form>

                <div className="pa-section">
                  <h2>Admins cadastrados</h2>
                  {!admins.length ? (
                    <div className="pa-empty">Nenhum admin de equipe.</div>
                  ) : (
                    <div className="pa-table-wrap">
                      <table className="pa-table" style={{ minWidth: 480 }}>
                        <thead>
                          <tr>
                            <th>Usuário</th>
                            <th>Equipe</th>
                            <th>Último acesso</th>
                            <th>Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {admins.map((a) => (
                            <tr key={a.id}>
                              <td>
                                {a.display_name || a.username}
                                <div style={{ color: "var(--pa-muted)", fontSize: 12 }}>
                                  {a.username}
                                </div>
                              </td>
                              <td>{a.team.name}</td>
                              <td>{fmtDate(a.last_login)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="pa-link is-danger"
                                  onClick={() => removeAdmin(a)}
                                >
                                  Excluir
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {!loading && tab === "bans" && (
            <div>
              <h1 className="pa-title">IPs</h1>
              <p className="pa-subtitle">Banimento de IP no escopo do painel.</p>

              <div className="pa-grid">
                <form className="pa-form" onSubmit={onBan}>
                  <label className="pa-label">IP *</label>
                  <input
                    className="pa-input"
                    value={banIp}
                    onChange={(e) => setBanIp(e.target.value)}
                    required
                    placeholder="0.0.0.0"
                  />
                  <label className="pa-label">Motivo</label>
                  <input
                    className="pa-input"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="opcional"
                  />
                  {isMaster && (
                    <label className="pa-label" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        type="checkbox"
                        checked={banGlobal}
                        onChange={(e) => setBanGlobal(e.target.checked)}
                      />
                      Ban global
                    </label>
                  )}
                  <button className="pa-btn pa-btn--danger" type="submit">
                    Banir IP
                  </button>
                </form>

                <div className="pa-section">
                  <h2>IPs banidos</h2>
                  {!bans.length ? (
                    <div className="pa-empty">Nenhum ban.</div>
                  ) : (
                    <div className="pa-table-wrap">
                      <table className="pa-table" style={{ minWidth: 480 }}>
                        <thead>
                          <tr>
                            <th>IP</th>
                            <th>Motivo</th>
                            <th>Quando</th>
                            <th>Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bans.map((b) => (
                            <tr key={b.id}>
                              <td>
                                {b.ip}
                                {b.global && (
                                  <>
                                    {" "}
                                    <span className="pa-badge pa-badge--warn">global</span>
                                  </>
                                )}
                              </td>
                              <td>{b.reason || "—"}</td>
                              <td>{fmtDate(b.created_at)}</td>
                              <td>
                                <button type="button" className="pa-link" onClick={() => removeBan(b)}>
                                  Remover
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {!loading && tab === "telemetry" && (
            <div>
              <h1 className="pa-title">Logs</h1>
              <p className="pa-subtitle">Telemetria e leads recentes.</p>
              <div className="pa-section">
                {!telemetry.length ? (
                  <div className="pa-empty">Sem eventos ainda.</div>
                ) : (
                  <div className="pa-table-wrap">
                    <table className="pa-table">
                      <thead>
                        <tr>
                          <th>Quando</th>
                          <th>Evento</th>
                          <th>Usuário</th>
                          <th>Equipe</th>
                          <th>IP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {telemetry.map((t) => (
                          <tr key={t.id}>
                            <td>{fmtDate(t.created_at)}</td>
                            <td>{t.event}</td>
                            <td>{t.username || "—"}</td>
                            <td>{t.team_name || "—"}</td>
                            <td>{t.ip || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {toast && <div className="pa-toast">{toast}</div>}
    </div>
  );
}
