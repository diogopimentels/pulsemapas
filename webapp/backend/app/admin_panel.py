"""Admin panel APIs — master + team admins (packages, trials, IP bans, telemetry)."""

from __future__ import annotations

import json
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .auth import (
    hash_password,
    require_admin,
    require_auth,
    require_master,
)
from .db import get_conn

router = APIRouter(prefix="/api", tags=["admin"])

VALID_EVENTS = {"login", "hub_view", "tool_open", "board_view", "sso_ecurepair"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def client_ip(request: Request) -> str:
    # Caddy sets X-Real-IP to the connecting client (see webapp/Caddyfile).
    # Prefer it over X-Forwarded-For[0], which a client can spoof.
    real = (request.headers.get("x-real-ip") or "").strip()
    if real:
        return real
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        return xff.split(",")[-1].strip()
    if request.client:
        return request.client.host
    return ""


def _bool(v) -> bool:
    return bool(int(v or 0))


def _pkg(row) -> dict:
    return {
        "ecumap": _bool(row["pkg_ecumap"]) if "pkg_ecumap" in row.keys() else True,
        "ecurepair": _bool(row["pkg_ecurepair"]) if "pkg_ecurepair" in row.keys() else True,
    }


def _user_public(row) -> dict:
    d = dict(row)
    out = {
        "id": d["id"],
        "username": d["username"],
        "display_name": d.get("display_name"),
        "role": d.get("role", "client"),
        "active": _bool(d.get("active", 1)),
        "created_at": d.get("created_at"),
        "last_login": d.get("last_login"),
        "expires_at": d.get("expires_at"),
        "is_trial": _bool(d.get("is_trial", 0)),
        "package": _pkg(d),
        "team_id": d.get("team_id"),
    }
    if d.get("team_slug"):
        out["team"] = {"slug": d["team_slug"], "name": d.get("team_name")}
    return out


def _slugify(name: str) -> str:
    s = name.strip().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s or f"equipe-{secrets.token_hex(3)}"


def ensure_admin_schema(conn: sqlite3.Connection) -> None:
    """Additive migrations for packages / bans / telemetry."""
    cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    alters = []
    if "pkg_ecumap" not in cols:
        alters.append("ALTER TABLE users ADD COLUMN pkg_ecumap INTEGER NOT NULL DEFAULT 1")
    if "pkg_ecurepair" not in cols:
        alters.append("ALTER TABLE users ADD COLUMN pkg_ecurepair INTEGER NOT NULL DEFAULT 1")
    if "expires_at" not in cols:
        alters.append("ALTER TABLE users ADD COLUMN expires_at TEXT")
    if "is_trial" not in cols:
        alters.append("ALTER TABLE users ADD COLUMN is_trial INTEGER NOT NULL DEFAULT 0")
    for sql in alters:
        conn.execute(sql)

    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS ip_bans (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ip TEXT NOT NULL,
          reason TEXT,
          team_id INTEGER,
          created_by INTEGER,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_ip_bans_ip ON ip_bans(ip);

        CREATE TABLE IF NOT EXISTS telemetry (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER,
          team_id INTEGER,
          event TEXT NOT NULL,
          meta TEXT,
          ip TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_telemetry_team ON telemetry(team_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_telemetry_user ON telemetry(user_id, created_at);
        """
    )
    conn.commit()


def is_ip_banned(conn: sqlite3.Connection, ip: str, team_id: int | None = None) -> bool:
    if not ip:
        return False
    # global bans (team_id IS NULL) + team bans
    row = conn.execute(
        """
        SELECT 1 FROM ip_bans
        WHERE active = 1 AND ip = ?
          AND (team_id IS NULL OR (? IS NOT NULL AND team_id = ?))
        LIMIT 1
        """,
        (ip, team_id, team_id),
    ).fetchone()
    return bool(row)


def log_event(
    conn: sqlite3.Connection,
    *,
    user_id: int | None,
    team_id: int | None,
    event: str,
    ip: str = "",
    meta: dict | None = None,
) -> None:
    conn.execute(
        "INSERT INTO telemetry (user_id, team_id, event, meta, ip) VALUES (?, ?, ?, ?, ?)",
        (user_id, team_id, event, json.dumps(meta or {}, ensure_ascii=False), ip or None),
    )


def user_expired(row) -> bool:
    exp = row["expires_at"] if "expires_at" in row.keys() else None
    if not exp:
        return False
    try:
        # stored as UTC "YYYY-MM-DD HH:MM:SS"
        dt = datetime.strptime(str(exp), "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        return dt <= _utcnow()
    except ValueError:
        return False


def package_for(user: dict) -> dict:
    # staff always unlocked
    if user.get("role") in ("master", "admin"):
        return {"ecumap": True, "ecurepair": True}
    return {
        "ecumap": _bool(user.get("pkg_ecumap", 1)),
        "ecurepair": _bool(user.get("pkg_ecurepair", 1)),
    }


# ——— shared helpers ———

class PackageBody(BaseModel):
    ecumap: bool = True
    ecurepair: bool = True


class ClientCreateBody(BaseModel):
    username: str
    password: str
    display_name: str | None = None
    package: PackageBody | None = None
    team_id: int | None = None  # master only


class ClientPatchBody(BaseModel):
    display_name: str | None = None
    password: str | None = None
    active: bool | None = None
    package: PackageBody | None = None


class TrialBody(BaseModel):
    username: str | None = None
    display_name: str | None = None
    package: PackageBody | None = None
    # Permite testes curtos (5 min = 5/60 h) até 72h
    hours: float = Field(default=3, ge=5 / 60, le=72)


class TeamAdminSeed(BaseModel):
    username: str
    password: str
    display_name: str | None = None


class TeamCreateBody(BaseModel):
    name: str
    slug: str | None = None
    # Fluxo master: nome da equipe + admin 1 e admin 2
    admins: list[TeamAdminSeed] = Field(default_factory=list)


class AdminCreateBody(BaseModel):
    username: str
    password: str
    display_name: str | None = None
    team_id: int


class BanBody(BaseModel):
    ip: str
    reason: str | None = None
    global_ban: bool = False  # master only


class TelemetryBody(BaseModel):
    event: str
    meta: dict | None = None


def _create_client(
    conn: sqlite3.Connection,
    *,
    username: str,
    password: str,
    display_name: str | None,
    team_id: int,
    created_by: int,
    package: PackageBody | None,
    expires_at: str | None = None,
    is_trial: bool = False,
) -> dict:
    username = username.strip().lower()
    if not username or len(username) < 3:
        raise HTTPException(400, "usuário precisa de pelo menos 3 caracteres")
    if len(password) < 4:
        raise HTTPException(400, "senha muito curta")
    exists = conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone()
    if exists:
        raise HTTPException(409, "esse usuário já existe")
    pkg = package or PackageBody()
    if not pkg.ecumap and not pkg.ecurepair:
        raise HTTPException(400, "escolha pelo menos um sistema no pacote")
    cur = conn.execute(
        """
        INSERT INTO users
          (username, display_name, password_hash, role, team_id, created_by,
           pkg_ecumap, pkg_ecurepair, expires_at, is_trial)
        VALUES (?, ?, ?, 'client', ?, ?, ?, ?, ?, ?)
        """,
        (
            username,
            (display_name or username).strip(),
            hash_password(password),
            team_id,
            created_by,
            1 if pkg.ecumap else 0,
            1 if pkg.ecurepair else 0,
            expires_at,
            1 if is_trial else 0,
        ),
    )
    row = conn.execute(
        """
        SELECT u.*, t.slug AS team_slug, t.name AS team_name
        FROM users u JOIN teams t ON t.id = u.team_id
        WHERE u.id = ?
        """,
        (cur.lastrowid,),
    ).fetchone()
    return _user_public(row)


# ——— team admin routes ———

@router.get("/admin/overview")
def admin_overview(admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            total = conn.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'client'").fetchone()["n"]
            active = conn.execute(
                "SELECT COUNT(*) AS n FROM users WHERE role = 'client' AND active = 1"
            ).fetchone()["n"]
            teams_n = conn.execute(
                "SELECT COUNT(*) AS n FROM teams WHERE slug != 'pulse-master'"
            ).fetchone()["n"]
            admins_n = conn.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").fetchone()["n"]
            trials = conn.execute(
                "SELECT COUNT(*) AS n FROM users WHERE role = 'client' AND is_trial = 1 AND active = 1"
            ).fetchone()["n"]
            return {
                "ok": True,
                "scope": "master",
                "team": {"slug": admin["team_slug"], "name": admin["team_name"]},
                "admins": [],
                "clients_total": total,
                "clients_active": active,
                "teams_total": teams_n,
                "admins_total": admins_n,
                "trials_active": trials,
            }

        total = conn.execute(
            "SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND role = 'client'",
            (admin["team_id"],),
        ).fetchone()["n"]
        active = conn.execute(
            "SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND role = 'client' AND active = 1",
            (admin["team_id"],),
        ).fetchone()["n"]
        admins = [
            r["display_name"] or r["username"]
            for r in conn.execute(
                "SELECT username, display_name FROM users "
                "WHERE team_id = ? AND role = 'admin' ORDER BY username",
                (admin["team_id"],),
            ).fetchall()
        ]
        trials = conn.execute(
            "SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND role = 'client' AND is_trial = 1 AND active = 1",
            (admin["team_id"],),
        ).fetchone()["n"]
    return {
        "ok": True,
        "scope": "team",
        "team": {"slug": admin["team_slug"], "name": admin["team_name"]},
        "admins": admins,
        "clients_total": total,
        "clients_active": active,
        "trials_active": trials,
    }


@router.get("/admin/clients")
def admin_clients(admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            rows = conn.execute(
                """
                SELECT u.*, t.slug AS team_slug, t.name AS team_name
                FROM users u JOIN teams t ON t.id = u.team_id
                WHERE u.role = 'client'
                ORDER BY u.active DESC, u.created_at DESC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT u.*, t.slug AS team_slug, t.name AS team_name
                FROM users u JOIN teams t ON t.id = u.team_id
                WHERE u.team_id = ? AND u.role = 'client'
                ORDER BY u.active DESC, u.username
                """,
                (admin["team_id"],),
            ).fetchall()
    return {"ok": True, "items": [_user_public(r) for r in rows]}


@router.post("/admin/clients")
def admin_create_client(body: ClientCreateBody, admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        team_id = admin["team_id"]
        if admin["role"] == "master" and body.team_id:
            team = conn.execute("SELECT id FROM teams WHERE id = ?", (body.team_id,)).fetchone()
            if not team:
                raise HTTPException(404, "equipe não encontrada")
            team_id = body.team_id
        client = _create_client(
            conn,
            username=body.username,
            password=body.password,
            display_name=body.display_name,
            team_id=team_id,
            created_by=admin["id"],
            package=body.package,
        )
        conn.commit()
    return {"ok": True, "client": client}


def _trial_label(hours: float) -> str:
    minutes = round(hours * 60)
    if minutes % 60 == 0:
        return f"{minutes // 60}h"
    if minutes < 60:
        return f"{minutes} min"
    h, m = divmod(minutes, 60)
    return f"{h}h {m} min"


@router.post("/admin/clients/trial")
def admin_create_trial(body: TrialBody, admin: dict = Depends(require_admin)):
    hours = body.hours or 3
    expires = _iso(_utcnow() + timedelta(hours=hours))
    username = (body.username or f"teste{secrets.token_hex(3)}").strip().lower()
    password = secrets.token_urlsafe(6)
    label = _trial_label(hours)
    with get_conn() as conn:
        client = _create_client(
            conn,
            username=username,
            password=password,
            display_name=body.display_name or f"Teste {label}",
            team_id=admin["team_id"] if admin["role"] != "master" else admin["team_id"],
            created_by=admin["id"],
            package=body.package or PackageBody(),
            expires_at=expires,
            is_trial=True,
        )
        # master trial goes to master's team unless we later add team_id — ok for quick tests
        conn.commit()
    return {"ok": True, "client": client, "password": password, "expires_at": expires}


@router.patch("/admin/clients/{client_id}")
def admin_patch_client(client_id: int, body: ClientPatchBody, admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            row = conn.execute(
                "SELECT id FROM users WHERE id = ? AND role = 'client'", (client_id,)
            ).fetchone()
        else:
            row = conn.execute(
                "SELECT id FROM users WHERE id = ? AND team_id = ? AND role = 'client'",
                (client_id, admin["team_id"]),
            ).fetchone()
        if not row:
            raise HTTPException(404, "cliente não encontrado")

        if body.display_name is not None:
            conn.execute(
                "UPDATE users SET display_name = ? WHERE id = ?",
                (body.display_name.strip(), client_id),
            )
        if body.password is not None:
            if len(body.password) < 4:
                raise HTTPException(400, "senha muito curta")
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (hash_password(body.password), client_id),
            )
        if body.active is not None:
            conn.execute(
                "UPDATE users SET active = ? WHERE id = ?",
                (1 if body.active else 0, client_id),
            )
        if body.package is not None:
            if not body.package.ecumap and not body.package.ecurepair:
                raise HTTPException(400, "escolha pelo menos um sistema no pacote")
            conn.execute(
                "UPDATE users SET pkg_ecumap = ?, pkg_ecurepair = ? WHERE id = ?",
                (1 if body.package.ecumap else 0, 1 if body.package.ecurepair else 0, client_id),
            )
        updated = conn.execute(
            """
            SELECT u.*, t.slug AS team_slug, t.name AS team_name
            FROM users u JOIN teams t ON t.id = u.team_id WHERE u.id = ?
            """,
            (client_id,),
        ).fetchone()
        conn.commit()
    return {"ok": True, "client": _user_public(updated)}


@router.delete("/admin/clients/{client_id}")
def admin_delete_client(client_id: int, admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            row = conn.execute(
                "SELECT id FROM users WHERE id = ? AND role = 'client'", (client_id,)
            ).fetchone()
        else:
            row = conn.execute(
                "SELECT id FROM users WHERE id = ? AND team_id = ? AND role = 'client'",
                (client_id, admin["team_id"]),
            ).fetchone()
        if not row:
            raise HTTPException(404, "cliente não encontrado")
        conn.execute("DELETE FROM users WHERE id = ?", (client_id,))
        conn.commit()
    return {"ok": True}


# ——— IP bans ———

@router.get("/admin/ip-bans")
def list_bans(admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            rows = conn.execute(
                "SELECT * FROM ip_bans WHERE active = 1 ORDER BY id DESC LIMIT 500"
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM ip_bans WHERE active = 1 AND team_id = ? ORDER BY id DESC LIMIT 200",
                (admin["team_id"],),
            ).fetchall()
    return {
        "ok": True,
        "items": [
            {
                "id": r["id"],
                "ip": r["ip"],
                "reason": r["reason"],
                "team_id": r["team_id"],
                "global": r["team_id"] is None,
                "created_at": r["created_at"],
            }
            for r in rows
        ],
    }


@router.post("/admin/ip-bans")
def create_ban(body: BanBody, admin: dict = Depends(require_admin)):
    ip = body.ip.strip()
    if not ip or len(ip) < 3:
        raise HTTPException(400, "IP inválido")
    team_id = None
    if admin["role"] == "master" and body.global_ban:
        team_id = None
    else:
        team_id = admin["team_id"] if admin["role"] != "master" else (
            None if body.global_ban else admin["team_id"]
        )
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO ip_bans (ip, reason, team_id, created_by) VALUES (?, ?, ?, ?)",
            (ip, (body.reason or "").strip() or None, team_id, admin["id"]),
        )
        conn.commit()
        ban_id = cur.lastrowid
    return {"ok": True, "id": ban_id}


@router.delete("/admin/ip-bans/{ban_id}")
def delete_ban(ban_id: int, admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        if admin["role"] == "master":
            row = conn.execute("SELECT id FROM ip_bans WHERE id = ?", (ban_id,)).fetchone()
        else:
            row = conn.execute(
                "SELECT id FROM ip_bans WHERE id = ? AND team_id = ?",
                (ban_id, admin["team_id"]),
            ).fetchone()
        if not row:
            raise HTTPException(404, "ban não encontrado")
        conn.execute("UPDATE ip_bans SET active = 0 WHERE id = ?", (ban_id,))
        conn.commit()
    return {"ok": True}


# ——— telemetry ———

@router.get("/admin/telemetry")
def get_telemetry(admin: dict = Depends(require_admin), limit: int = 100):
    limit = max(1, min(limit, 500))
    with get_conn() as conn:
        if admin["role"] == "master":
            rows = conn.execute(
                """
                SELECT t.*, u.username, tm.name AS team_name
                FROM telemetry t
                LEFT JOIN users u ON u.id = t.user_id
                LEFT JOIN teams tm ON tm.id = t.team_id
                ORDER BY t.id DESC LIMIT ?
                """,
                (limit,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT t.*, u.username, tm.name AS team_name
                FROM telemetry t
                LEFT JOIN users u ON u.id = t.user_id
                LEFT JOIN teams tm ON tm.id = t.team_id
                WHERE t.team_id = ?
                ORDER BY t.id DESC LIMIT ?
                """,
                (admin["team_id"], limit),
            ).fetchall()
    items = []
    for r in rows:
        items.append(
            {
                "id": r["id"],
                "event": r["event"],
                "username": r["username"],
                "team_name": r["team_name"],
                "ip": r["ip"],
                "meta": json.loads(r["meta"] or "{}"),
                "created_at": r["created_at"],
            }
        )
    return {"ok": True, "items": items}


@router.post("/telemetry")
def post_telemetry(
    body: TelemetryBody,
    request: Request,
    user: dict = Depends(require_auth),
):
    event = (body.event or "").strip()
    if event not in VALID_EVENTS:
        raise HTTPException(400, f"evento inválido: {event}")
    with get_conn() as conn:
        log_event(
            conn,
            user_id=user["id"],
            team_id=user["team_id"],
            event=event,
            ip=client_ip(request),
            meta=body.meta,
        )
        conn.commit()
    return {"ok": True}


# ——— master: equipes e admins ———

@router.get("/master/teams")
def master_teams(master: dict = Depends(require_master)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT t.id, t.slug, t.name, t.created_at,
                   (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id AND u.role = 'admin') AS admins,
                   (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id AND u.role = 'client') AS clients
            FROM teams t
            WHERE t.slug != 'pulse-master'
            ORDER BY t.name
            """
        ).fetchall()
    return {
        "ok": True,
        "items": [
            {
                "id": r["id"],
                "slug": r["slug"],
                "name": r["name"],
                "created_at": r["created_at"],
                "admins": r["admins"],
                "clients": r["clients"],
            }
            for r in rows
        ],
    }


@router.post("/master/teams")
def master_create_team(body: TeamCreateBody, master: dict = Depends(require_master)):
    name = body.name.strip()
    if len(name) < 2:
        raise HTTPException(400, "nome da equipe inválido")
    if len(body.admins) < 2:
        raise HTTPException(400, "informe administrador 1 e administrador 2")
    if len(body.admins) > 2:
        raise HTTPException(400, "máximo de 2 administradores na criação")

    seeds: list[tuple[str, str, str]] = []
    seen: set[str] = set()
    for i, adm in enumerate(body.admins, start=1):
        username = adm.username.strip().lower()
        if len(username) < 3:
            raise HTTPException(400, f"usuário do administrador {i} inválido")
        if len(adm.password) < 6:
            raise HTTPException(400, f"senha do administrador {i} precisa de pelo menos 6 caracteres")
        if username in seen:
            raise HTTPException(400, "os dois administradores precisam de usuários diferentes")
        seen.add(username)
        seeds.append((username, adm.password, (adm.display_name or username).strip()))

    slug = (body.slug or _slugify(name)).strip().lower()
    with get_conn() as conn:
        if conn.execute("SELECT 1 FROM teams WHERE slug = ?", (slug,)).fetchone():
            raise HTTPException(409, "slug já existe")
        for username, _, _ in seeds:
            if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
                raise HTTPException(409, f"usuário já existe: {username}")

        cur = conn.execute("INSERT INTO teams (slug, name) VALUES (?, ?)", (slug, name))
        tid = cur.lastrowid
        created_admins = []
        for username, password, display_name in seeds:
            acur = conn.execute(
                """
                INSERT INTO users (username, display_name, password_hash, role, team_id, created_by,
                                   pkg_ecumap, pkg_ecurepair)
                VALUES (?, ?, ?, 'admin', ?, ?, 1, 1)
                """,
                (username, display_name, hash_password(password), tid, master["id"]),
            )
            created_admins.append(
                {
                    "id": acur.lastrowid,
                    "username": username,
                    "display_name": display_name,
                    "password": password,
                }
            )
        conn.commit()
    return {
        "ok": True,
        "team": {"id": tid, "slug": slug, "name": name},
        "admins": created_admins,
    }


@router.get("/master/admins")
def master_admins(master: dict = Depends(require_master)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT u.id, u.username, u.display_name, u.active, u.created_at, u.last_login,
                   t.id AS team_id, t.slug AS team_slug, t.name AS team_name
            FROM users u JOIN teams t ON t.id = u.team_id
            WHERE u.role = 'admin'
            ORDER BY t.name, u.username
            """
        ).fetchall()
    return {
        "ok": True,
        "items": [
            {
                "id": r["id"],
                "username": r["username"],
                "display_name": r["display_name"],
                "active": _bool(r["active"]),
                "created_at": r["created_at"],
                "last_login": r["last_login"],
                "team": {"id": r["team_id"], "slug": r["team_slug"], "name": r["team_name"]},
            }
            for r in rows
        ],
    }


@router.post("/master/admins")
def master_create_admin(body: AdminCreateBody, master: dict = Depends(require_master)):
    username = body.username.strip().lower()
    if len(username) < 3:
        raise HTTPException(400, "usuário inválido")
    if len(body.password) < 6:
        raise HTTPException(400, "senha precisa de pelo menos 6 caracteres")
    with get_conn() as conn:
        team = conn.execute("SELECT id, slug, name FROM teams WHERE id = ?", (body.team_id,)).fetchone()
        if not team:
            raise HTTPException(404, "equipe não encontrada")
        if team["slug"] == "pulse-master":
            raise HTTPException(400, "não crie admin na equipe master")
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
            raise HTTPException(409, "usuário já existe")
        cur = conn.execute(
            """
            INSERT INTO users (username, display_name, password_hash, role, team_id, created_by,
                               pkg_ecumap, pkg_ecurepair)
            VALUES (?, ?, ?, 'admin', ?, ?, 1, 1)
            """,
            (
                username,
                (body.display_name or username).strip(),
                hash_password(body.password),
                body.team_id,
                master["id"],
            ),
        )
        conn.commit()
        aid = cur.lastrowid
    return {
        "ok": True,
        "admin": {
            "id": aid,
            "username": username,
            "display_name": body.display_name or username,
            "team": {"id": team["id"], "slug": team["slug"], "name": team["name"]},
        },
    }


@router.delete("/master/admins/{admin_id}")
def master_delete_admin(admin_id: int, master: dict = Depends(require_master)):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, username FROM users WHERE id = ? AND role = 'admin'", (admin_id,)
        ).fetchone()
        if not row:
            raise HTTPException(404, "admin não encontrado")
        conn.execute("DELETE FROM users WHERE id = ?", (admin_id,))
        conn.commit()
    return {"ok": True}