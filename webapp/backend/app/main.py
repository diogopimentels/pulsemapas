"""ECUmap API (Pulse Mapas + hub) — FastAPI + SQLite (VPS, atrás do Caddy)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .auth import init_users_schema, require_auth, router as auth_router
from .admin_panel import package_for, router as admin_router
from .ecuworld import router as ecuworld_router
from .db import DUMP_DIR, IMAGES_DIR, STATIC_DIR, get_conn, init_schema, row_to_dict, rows_to_dicts


def require_ecumap(user: dict = Depends(require_auth)) -> dict:
    if not package_for(user)["ecumap"]:
        raise HTTPException(403, "ECUmap não incluso no seu pacote")
    return user
from .montadoras import CENTRAIS, MONTADORAS, categorias_for_slug
from .pt_br import translate_label_fields

app = FastAPI(title="ECUmap API", version="2.0.0")

origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins != ["*"] else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(ecuworld_router)


@app.on_event("startup")
def startup():
    with get_conn() as conn:
        init_schema(conn)
        init_users_schema(conn)


@app.get("/health")
def health():
    with get_conn() as conn:
        n = conn.execute("SELECT COUNT(*) AS n FROM boards").fetchone()["n"]
    return {"ok": True, "boards": n}


@app.get("/api/stats")
def stats(_user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        boards = conn.execute("SELECT COUNT(*) AS boards FROM boards").fetchone()["boards"]
        labels = conn.execute("SELECT COUNT(*) AS labels FROM labels").fetchone()["labels"]
        cats = rows_to_dicts(
            conn.execute(
                "SELECT categoria, COUNT(*) AS n FROM boards GROUP BY categoria ORDER BY n DESC"
            ).fetchall()
        )
        types = rows_to_dicts(
            conn.execute(
                "SELECT type, COUNT(*) AS n FROM labels GROUP BY type ORDER BY n DESC"
            ).fetchall()
        )
    return {"boards": boards, "labels": labels, "categorias": cats, "label_types": types}


def _counts_by_categoria(conn) -> dict[str, int]:
    rows = conn.execute(
        "SELECT categoria, COUNT(*) AS n FROM boards GROUP BY categoria"
    ).fetchall()
    return {r["categoria"]: r["n"] for r in rows}


def _group_payload(slug: str, meta: dict, cat_counts: dict[str, int]) -> dict | None:
    cats = meta["categorias"]
    n = sum(cat_counts.get(c, 0) for c in cats)
    if n <= 0:
        return None
    logo = meta.get("logo")
    return {
        "slug": slug,
        "name": meta["name"],
        "logo": f"/montadoras/{logo}" if logo else None,
        "count": n,
        "categorias": cats,
        "kind": meta.get("kind", "montadora"),
    }


@app.get("/api/montadoras")
def list_montadoras(_user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        cat_counts = _counts_by_categoria(conn)

    montadoras = []
    for slug, meta in MONTADORAS.items():
        item = _group_payload(slug, meta, cat_counts)
        if item:
            montadoras.append(item)
    montadoras.sort(key=lambda x: (-x["count"], x["name"].lower()))

    centrais = []
    for slug, meta in CENTRAIS.items():
        item = _group_payload(slug, meta, cat_counts)
        if item:
            centrais.append(item)
    centrais.sort(key=lambda x: (-x["count"], x["name"].lower()))

    return {"montadoras": montadoras, "centrais": centrais}


@app.get("/api/categorias")
def categorias(_user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        return rows_to_dicts(
            conn.execute(
                "SELECT categoria, COUNT(*) AS n FROM boards GROUP BY categoria ORDER BY categoria"
            ).fetchall()
        )


@app.get("/api/boards")
def list_boards(
    q: str | None = None,
    categoria: str | None = None,
    sub_categoria: str | None = None,
    montadora: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _user: dict = Depends(require_ecumap),
):
    clauses: list[str] = []
    params: list[Any] = []

    if montadora:
        cats = categorias_for_slug(montadora)
        if not cats:
            raise HTTPException(404, f"montadora desconhecida: {montadora}")
        placeholders = ",".join("?" for _ in cats)
        clauses.append(f"categoria IN ({placeholders})")
        params.extend(cats)
    if categoria:
        clauses.append("categoria = ?")
        params.append(categoria)
    if sub_categoria:
        clauses.append("sub_categoria = ?")
        params.append(sub_categoria)
    if q:
        clauses.append(
            "(categoria LIKE ? OR sub_categoria LIKE ? OR solucion LIKE ? OR CAST(id AS TEXT) = ?)"
        )
        like = f"%{q}%"
        params.extend([like, like, like, q.strip()])

    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    with get_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) AS n FROM boards {where}", params).fetchone()["n"]
        items = rows_to_dicts(
            conn.execute(
                f"""
                SELECT id, categoria, sub_categoria, solucion, estado, date_creation,
                       url_image, image_path, label_count
                FROM boards
                {where}
                ORDER BY categoria, sub_categoria, solucion, id
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()
        )
    return {"total": total, "limit": limit, "offset": offset, "items": items}


@app.get("/api/boards/{board_id}")
def get_board(board_id: int, include_raw: bool = False, _user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        board = row_to_dict(
            conn.execute(
                """
                SELECT id, categoria, sub_categoria, solucion, estado, date_creation,
                       url_image, image_path, label_count, pcb_txt_json
                FROM boards WHERE id=?
                """,
                (board_id,),
            ).fetchone()
        )
        if not board:
            raise HTTPException(404, "board not found")

        labels = rows_to_dicts(
            conn.execute(
                """
                SELECT id, type, source_id, net, color_idx, text, title, description,
                       x, y, x2, y2, x1, y1, radius, width, height, font_size, path_json, sort_order
                FROM labels
                WHERE board_id=?
                ORDER BY sort_order, id
                """,
                (board_id,),
            ).fetchall()
        )

    if not include_raw:
        board.pop("pcb_txt_json", None)
    translated = [translate_label_fields(L) for L in labels]
    # Remove LabelSimple duplicados (EN+ES virando o mesmo PT)
    seen: set[str] = set()
    deduped = []
    for L in translated:
        if L.get("type") == "LabelSimple":
            key = (L.get("text") or "").strip().lower()
            if key and key in seen:
                continue
            if key:
                seen.add(key)
        deduped.append(L)
    board["labels"] = deduped
    board["image_url"] = (
        f"/api/boards/{board_id}/image" if board.get("image_path") or board.get("url_image") else None
    )
    return board


@app.get("/api/boards/{board_id}/image")
def board_image(board_id: int, _user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        row = row_to_dict(
            conn.execute(
                "SELECT image_path, url_image FROM boards WHERE id=?",
                (board_id,),
            ).fetchone()
        )
    if not row:
        raise HTTPException(404, "board not found")

    cache = {"Cache-Control": "public, max-age=604800, immutable"}

    if row.get("image_path"):
        name = Path(row["image_path"]).name
        stem = Path(name).stem
        for path, media in (
            (IMAGES_DIR / f"{stem}.webp", "image/webp"),
            (DUMP_DIR / "images" / f"{stem}.webp", "image/webp"),
            (IMAGES_DIR / name, "image/png"),
            (DUMP_DIR / row["image_path"], "image/png"),
        ):
            if path.exists():
                return FileResponse(path, media_type=media, headers=cache)

    raise HTTPException(404, "image not found locally")


@app.get("/api/boards/{board_id}/labels")
def board_labels(board_id: int, type: str | None = None, _user: dict = Depends(require_ecumap)):
    with get_conn() as conn:
        exists = conn.execute("SELECT 1 AS x FROM boards WHERE id=?", (board_id,)).fetchone()
        if not exists:
            raise HTTPException(404, "board not found")
        if type:
            rows = conn.execute(
                "SELECT * FROM labels WHERE board_id=? AND type=? ORDER BY sort_order, id",
                (board_id, type),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM labels WHERE board_id=? ORDER BY sort_order, id",
                (board_id,),
            ).fetchall()
        return [translate_label_fields(r) for r in rows_to_dicts(rows)]


class SPAStaticFiles(StaticFiles):
    """Assets com hash ficam imutáveis; HTML/logo sempre revalidam (evita versão presa no cache)."""

    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if path.startswith("assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
        return response


# SPA: /admin e deep-links caem no index.html (StaticFiles html=True não cobre isso)
if STATIC_DIR.exists():
    _index = STATIC_DIR / "index.html"

    @app.get("/admin")
    @app.get("/admin/{rest:path}")
    def spa_admin(rest: str = ""):
        return FileResponse(_index, headers={"Cache-Control": "no-cache"})

    app.mount("/", SPAStaticFiles(directory=str(STATIC_DIR), html=True), name="spa")
