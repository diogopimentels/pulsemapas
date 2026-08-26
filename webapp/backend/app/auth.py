"""ECUmap auth — multi-team users, scrypt hashing, HMAC tokens, admin scoping.

Teams are hard-isolated: every admin query is scoped to the admin's own
team_id. There is intentionally no "global" view or cross-team total.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import sqlite3
import time

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel

from .db import get_conn

_auth_secret = os.environ.get("BM_AUTH_SECRET", "").strip()
if not _auth_secret:
    # Dev fallback only. Production MUST set BM_AUTH_SECRET in the unit/.env.
    _auth_secret = "brasil-mapas-dev-secret"
AUTH_SECRET = _auth_secret.encode()
TOKEN_TTL_SEC = int(os.environ.get("BM_TOKEN_TTL", str(60 * 60 * 24 * 14)))  # 14 days

# Seeds (first boot only) — never ship real passwords as code defaults
ADMIN_DEFAULT_PASS = os.environ.get("ECUMAP_ADMIN_PASS", "").strip()
LEGACY_USER = os.environ.get("BM_USER", "").strip()
LEGACY_PASS = os.environ.get("BM_PASS", "").strip()

ECUREPAIR_URL = os.environ.get("ECUREPAIR_URL", "").strip() or None

USERS_SCHEMA = """
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  display_name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('master', 'admin', 'client')),
  team_id INTEGER NOT NULL REFERENCES teams(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_login TEXT,
  pkg_ecumap INTEGER NOT NULL DEFAULT 1,
  pkg_ecurepair INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  is_trial INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_users_team ON users(team_id);
"""

MASTER_USER = os.environ.get("PULSE_MASTER_USER", "").strip().lower()
MASTER_PASS = os.environ.get("PULSE_MASTER_PASS", "").strip()
MASTER_DISPLAY = os.environ.get("PULSE_MASTER_NAME", "Diogo · Master")

SEED_TEAMS = [
    ("pulse-master", "Pulse Mapas · Master"),
]

# Admins de equipe são criados pelo master no painel — sem seed automático
SEED_ADMINS: dict[str, list[tuple[str, str]]] = {}


# ——— password hashing (stdlib scrypt) ———

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    try:
        algo, salt_hex, digest_hex = stored.split("$", 2)
        if algo != "scrypt":
            return False
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=16384, r=8, p=1)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


# ——— schema / seed ———

def _migrate_role_check(conn: sqlite3.Connection) -> None:
    """SQLite: recria users se o CHECK antigo não aceitar 'master'."""
    try:
        conn.execute(
            "INSERT INTO users (username, display_name, password_hash, role, team_id, active) "
            "VALUES ('__role_probe__', 'probe', 'x', 'master', "
            "(SELECT id FROM teams LIMIT 1), 0)"
        )
        conn.execute("DELETE FROM users WHERE username = '__role_probe__'")
        conn.commit()
        return
    except sqlite3.IntegrityError:
        conn.rollback()
    # sem team ainda — schema novo já aceita master
    if not conn.execute("SELECT 1 FROM teams LIMIT 1").fetchone():
        return

    conn.executescript(
        """
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL COLLATE NOCASE,
          display_name TEXT,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('master', 'admin', 'client')),
          team_id INTEGER NOT NULL REFERENCES teams(id),
          active INTEGER NOT NULL DEFAULT 1,
          created_by INTEGER,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          last_login TEXT,
          pkg_ecumap INTEGER NOT NULL DEFAULT 1,
          pkg_ecurepair INTEGER NOT NULL DEFAULT 1,
          expires_at TEXT,
          is_trial INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO users_new
          (id, username, display_name, password_hash, role, team_id, active, created_by, created_at, last_login,
           pkg_ecumap, pkg_ecurepair, expires_at, is_trial)
        SELECT id, username, display_name, password_hash, role, team_id, active, created_by, created_at, last_login,
               COALESCE(pkg_ecumap, 1), COALESCE(pkg_ecurepair, 1), expires_at, COALESCE(is_trial, 0)
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        CREATE INDEX IF NOT EXISTS idx_users_team ON users(team_id);
        """
    )
    conn.commit()


def _ensure_team(conn: sqlite3.Connection, slug: str, name: str) -> int:
    row = conn.execute("SELECT id FROM teams WHERE slug = ?", (slug,)).fetchone()
    if row:
        return row["id"]
    cur = conn.execute("INSERT INTO teams (slug, name) VALUES (?, ?)", (slug, name))
    return int(cur.lastrowid)


def _ensure_master(conn: sqlite3.Connection) -> None:
    """Create the master account once. Never overwrite an existing password hash."""
    if not MASTER_USER or not MASTER_PASS:
        return
    team_id = _ensure_team(conn, "pulse-master", "Pulse Mapas · Master")
    row = conn.execute("SELECT id FROM users WHERE username = ?", (MASTER_USER,)).fetchone()
    if row:
        conn.execute(
            "UPDATE users SET role = 'master', team_id = ?, "
            "display_name = ?, active = 1 WHERE id = ?",
            (team_id, MASTER_DISPLAY, row["id"]),
        )
    else:
        conn.execute(
            "INSERT INTO users (username, display_name, password_hash, role, team_id, "
            "pkg_ecumap, pkg_ecurepair) VALUES (?, ?, ?, 'master', ?, 1, 1)",
            (MASTER_USER, MASTER_DISPLAY, hash_password(MASTER_PASS), team_id),
        )
    conn.commit()


def init_users_schema(conn: sqlite3.Connection) -> None:
    from .admin_panel import ensure_admin_schema

    conn.executescript(USERS_SCHEMA)
    # Additive columns (pkg_*, trial) MUST exist before any seed INSERT
    ensure_admin_schema(conn)
    n = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"]
    if not n:
        team_ids: dict[str, int] = {}
        for slug, name in SEED_TEAMS:
            team_ids[slug] = _ensure_team(conn, slug, name)

        if ADMIN_DEFAULT_PASS:
            for slug, admins in SEED_ADMINS.items():
                for username, display in admins:
                    conn.execute(
                        "INSERT INTO users (username, display_name, password_hash, role, team_id, "
                        "pkg_ecumap, pkg_ecurepair) VALUES (?, ?, ?, 'admin', ?, 1, 1)",
                        (username, display, hash_password(ADMIN_DEFAULT_PASS), team_ids[slug]),
                    )

        # Cliente legado — só se BM_USER e BM_PASS vierem do ambiente
        if LEGACY_USER and LEGACY_PASS:
            conn.execute(
                "INSERT INTO users (username, display_name, password_hash, role, team_id, "
                "pkg_ecumap, pkg_ecurepair) VALUES (?, ?, ?, 'client', ?, 1, 1)",
                (LEGACY_USER, LEGACY_USER.capitalize(), hash_password(LEGACY_PASS), team_ids["pulse-master"]),
            )
        conn.commit()
    else:
        # bases já existentes: garante team master + migração de role
        _ensure_team(conn, "pulse-master", "Pulse Mapas · Master")
        conn.commit()
        _migrate_role_check(conn)

    _ensure_master(conn)


# ——— tokens ———

def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def mint_token(user_id: int) -> str:
    exp = int(time.time()) + TOKEN_TTL_SEC
    nonce = secrets.token_hex(8)
    payload = f"v2:{user_id}:{exp}:{nonce}".encode()
    sig = hmac.new(AUTH_SECRET, payload, hashlib.sha256).digest()
    return f"{_b64url(payload)}.{_b64url(sig)}"


def _token_user_id(token: str) -> int:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        payload = _b64url_decode(payload_b64)
        sig = _b64url_decode(sig_b64)
        expected = hmac.new(AUTH_SECRET, payload, hashlib.sha256).digest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("bad sig")
        version, user_id_s, exp_s, _nonce = payload.decode().split(":", 3)
        if version != "v2":
            raise ValueError("old token")
        if int(exp_s) < int(time.time()):
            raise ValueError("expired")
        return int(user_id_s)
    except Exception as exc:
        raise HTTPException(401, "sessão inválida ou expirada") from exc


def _fetch_user(conn: sqlite3.Connection, user_id: int) -> dict:
    row = conn.execute(
        """
        SELECT u.id, u.username, u.display_name, u.role, u.active, u.last_login, u.created_at,
               u.pkg_ecumap, u.pkg_ecurepair, u.expires_at, u.is_trial,
               t.id AS team_id, t.slug AS team_slug, t.name AS team_name
        FROM users u JOIN teams t ON t.id = u.team_id
        WHERE u.id = ?
        """,
        (user_id,),
    ).fetchone()
    if not row or not row["active"]:
        raise HTTPException(401, "sessão inválida ou expirada")
    user = dict(row)
    # lazy import to avoid circular at module load for expired check
    from .admin_panel import user_expired

    if user.get("role") == "client" and user_expired(user):
        conn.execute("UPDATE users SET active = 0 WHERE id = ?", (user_id,))
        conn.commit()
        raise HTTPException(401, "conta de teste expirada")
    return user


def require_auth(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> dict:
    raw = None
    if authorization and authorization.lower().startswith("bearer "):
        raw = authorization.split(" ", 1)[1].strip()
    elif token:
        raw = token.strip()
    if not raw:
        raise HTTPException(401, "login necessário")
    user_id = _token_user_id(raw)
    with get_conn() as conn:
        return _fetch_user(conn, user_id)


def require_admin(user: dict = Depends(require_auth)) -> dict:
    if user["role"] not in ("admin", "master"):
        raise HTTPException(403, "acesso restrito a administradores")
    return user


def require_master(user: dict = Depends(require_auth)) -> dict:
    if user["role"] != "master":
        raise HTTPException(403, "acesso restrito ao admin master")
    return user


def is_staff_role(role: str) -> bool:
    return role in ("admin", "master")


def profile_payload(user: dict) -> dict:
    from .admin_panel import package_for

    return {
        "username": user["username"],
        "display_name": user["display_name"] or user["username"],
        "role": user["role"],
        "team": {"slug": user["team_slug"], "name": user["team_name"]},
        "package": package_for(user),
        "expires_at": user.get("expires_at"),
        "is_trial": bool(user.get("is_trial")),
    }


# ——— routes ———

router = APIRouter(prefix="/api")


class LoginBody(BaseModel):
    username: str
    password: str


@router.post("/login")
def login(body: LoginBody, request: Request):
    from .admin_panel import client_ip, is_ip_banned, log_event, user_expired

    ip = client_ip(request)
    with get_conn() as conn:
        if is_ip_banned(conn, ip):
            raise HTTPException(403, "acesso bloqueado neste IP")
        row = conn.execute(
            """
            SELECT u.*, t.slug AS team_slug, t.name AS team_name
            FROM users u JOIN teams t ON t.id = u.team_id
            WHERE u.username = ?
            """,
            (body.username.strip().lower(),),
        ).fetchone()
        if not row or not row["active"] or not check_password(body.password, row["password_hash"]):
            raise HTTPException(401, "usuário ou senha inválidos")
        user = dict(row)
        if user.get("role") == "client" and is_ip_banned(conn, ip, user.get("team_id")):
            raise HTTPException(403, "acesso bloqueado neste IP")
        if user.get("role") == "client" and user_expired(user):
            conn.execute("UPDATE users SET active = 0 WHERE id = ?", (user["id"],))
            conn.commit()
            raise HTTPException(401, "conta de teste expirada")
        conn.execute("UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?", (row["id"],))
        log_event(conn, user_id=user["id"], team_id=user["team_id"], event="login", ip=ip)
        conn.commit()
    token = mint_token(user["id"])
    return {"ok": True, "token": token, **profile_payload(user)}


@router.get("/me")
def me(user: dict = Depends(require_auth)):
    return {"ok": True, **profile_payload(user)}


class PasswordBody(BaseModel):
    current: str
    new: str


@router.post("/me/password")
def change_password(body: PasswordBody, user: dict = Depends(require_auth)):
    if len(body.new) < 6:
        raise HTTPException(400, "a nova senha precisa de pelo menos 6 caracteres")
    with get_conn() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
        if not row or not check_password(body.current, row["password_hash"]):
            raise HTTPException(401, "senha atual incorreta")
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(body.new), user["id"]),
        )
    return {"ok": True}


@router.get("/hub")
def hub(user: dict = Depends(require_auth)):
    from .admin_panel import package_for

    pkg = package_for(user)
    tools = [
        {
            "id": "brasil-mapas",
            "name": "ECUmap",
            "tagline": "Mapas interativos de ECUs — pinouts, redes e componentes",
            "kind": "internal",
            "status": "online" if pkg["ecumap"] else "locked",
            "locked": not pkg["ecumap"],
            "logo": "/lightmode.png",
            "logo_dark": "/darkmode.png",
        },
        {
            "id": "ecu-repair",
            "name": "ECU World",
            "tagline": "Base de reparos e soluções ECU World",
            "kind": "external",
            "status": (
                "locked"
                if not pkg["ecurepair"]
                else ("online" if ECUREPAIR_URL else "soon")
            ),
            "locked": not pkg["ecurepair"],
            "url": ECUREPAIR_URL,
            "logo": "/tools/ecu-repair.png",
            "logo_dark": "/tools/ecu-repair-dark.png",
        },
    ]
    return {"ok": True, "tools": tools, **profile_payload(user)}


# ——— SSO ECU World (2 softwares, 1 login) ———

SSO_SECRET = (os.environ.get("PULSE_SSO_SECRET", "").strip() or "").encode() or AUTH_SECRET
SSO_TTL_SEC = 60


@router.get("/hub/ecurepair-sso")
def ecurepair_sso(user: dict = Depends(require_auth)):
    """Short-lived signed ticket. sso.php on ECU Repair opens the PHP session."""
    from .admin_panel import package_for

    if not package_for(user)["ecurepair"]:
        raise HTTPException(403, "ECU World não incluso no seu pacote")
    if not ECUREPAIR_URL:
        raise HTTPException(404, "ECU World indisponível")
    exp = int(time.time()) + SSO_TTL_SEC
    display = (user["display_name"] or user["username"]).replace(":", " ")
    role = user.get("role") or "client"
    payload = f"sso1:{user['username']}:{exp}:{role}:{display}".encode()
    sig = hmac.new(SSO_SECRET, payload, hashlib.sha256).digest()
    ticket = f"{_b64url(payload)}.{_b64url(sig)}"
    return {"ok": True, "url": f"{ECUREPAIR_URL.rstrip('/')}/sso.php?t={ticket}"}