"""ECU World catalog served from Pulse — same JWT, no PHP, no second origin.

Reads the existing Chiptronic sqlite + JSON + board images on disk.
The PHP app can keep running on its own host; Pulse no longer sends users there.
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from .admin_panel import package_for
from .auth import require_auth

ROOT = Path(os.environ.get("ECUWORLD_ROOT", "")).expanduser()
DB_PATH = Path(os.environ.get("ECUWORLD_DB", "")).expanduser()

_UNACCENT = str.maketrans(
    "ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ",
    "AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn",
)

_LOGO_ALIASES = {
    "ALFA ROMEU": "alfaromeo",
    "ALFA ROMEO": "alfaromeo",
    "CITROEN": "citroen",
    "CITROËN": "citroen",
    "VOLKSWAGEN": "vw",
    "VW": "vw",
    "CHEVROLET": "chevrolet",
    "GM": "gm",
    "HARLEY DAVIDSON": "harleydavidson",
    "LAND ROVER": "land",
    "FANTIC MOTOR": "fantic",
    "FB MONDIAL": "fbmondial",
    "HEULIAZ BUS": "heuliezbus",
    "HEULIEZ BUS": "heuliezbus",
    "JOHN DEERE": "johndeere",
    "MOTO GUZZI": "motoguzzi",
    "MOTO MORINI": "motomorini",
    "MV AGUSTA": "mvaugusta",
    "NEW HOLLAND": "newholland",
    "TAC MOTORS": "tacmotors",
    "MERCEDES-BENZ": "mercedes",
    "MERCEDES BENZ": "mercedes",
    "MERCEDES": "mercedes",
}

router = APIRouter(prefix="/api/ecuworld", tags=["ecuworld"])


def catalog_ready() -> bool:
    return bool(str(DB_PATH)) and DB_PATH.is_file() and bool(str(ROOT)) and ROOT.is_dir()


def require_ecurepair(user: dict = Depends(require_auth)) -> dict:
    if not package_for(user)["ecurepair"]:
        raise HTTPException(403, "ECU World não incluso no seu pacote")
    if not catalog_ready():
        raise HTTPException(503, "ECU World ainda não está disponível neste servidor")
    return user


@contextmanager
def _db() -> Iterator[sqlite3.Connection]:
    if not catalog_ready():
        raise HTTPException(503, "ECU World ainda não está disponível neste servidor")
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def _brand_slug(marca: str) -> str:
    key = marca.strip().upper()
    if key in _LOGO_ALIASES:
        return _LOGO_ALIASES[key]
    slug = marca.translate(_UNACCENT).lower()
    return re.sub(r"[^a-z0-9]+", "", slug)


def _logo_path(marca: str) -> Path | None:
    slug = _brand_slug(marca)
    if not slug:
        return None
    folder = ROOT / "public" / "montadoras"
    for ext in ("png", "svg", "webp", "jpg", "jpeg"):
        cand = folder / f"{slug}.{ext}"
        if cand.is_file():
            return cand
    return None


def _logo_url(marca: str) -> str | None:
    if _logo_path(marca) is None:
        return None
    return f"/ecuworld/brands/logo?marca={quote(marca)}"


def _digits(value: str) -> str:
    return re.sub(r"\D+", "", value)


def resolve_board_image(image_id: str) -> Path | None:
    nid = _digits(image_id)
    if not nid:
        return None
    view_dir = ROOT / "reparos" / "centrais" / "viewImg"
    candidates = [
        view_dir / nid,
        view_dir / f"{nid}.png",
        view_dir / f"{nid}.jpg",
        view_dir / f"{nid}.jpeg",
        view_dir / f"{nid}.webp",
        ROOT / "rep" / "assets" / "images" / "manuals" / f"{nid}.jpg",
        ROOT / "rep" / "ecu" / "imagens" / f"{nid}_p1_annotated.png",
    ]
    if view_dir.is_dir():
        candidates.extend(sorted(view_dir.glob(f"{nid}-*")))
    for cand in candidates:
        if cand.is_file():
            return cand
    return None


def _manual_json_path(manual_id: str) -> Path:
    nid = _digits(str(manual_id))
    return ROOT / "rep" / "ecu" / "data" / f"{nid}.json"


@router.get("/brands")
def list_brands(_user: dict = Depends(require_ecurepair)):
    with _db() as conn:
        rows = conn.execute(
            """
            SELECT marca AS name, COUNT(*) AS n
            FROM manuais_itens
            WHERE marca IS NOT NULL AND marca <> ''
            GROUP BY marca
            ORDER BY marca
            """
        ).fetchall()
    items = []
    for row in rows:
        name = str(row["name"])
        items.append(
            {
                "name": name,
                "slug": _brand_slug(name),
                "count": int(row["n"]),
                "logo": _logo_url(name),
            }
        )
    return {"ok": True, "items": items}


@router.get("/brands/logo")
def brand_logo(marca: str = Query(...), _user: dict = Depends(require_ecurepair)):
    path = _logo_path(marca)
    if path is None:
        raise HTTPException(404, "logo não encontrada")
    media, _ = mimetypes.guess_type(str(path))
    return FileResponse(
        path,
        media_type=media or "image/png",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/manuals")
def search_manuals(
    marca: str | None = Query(default=None),
    q: str = Query(default=""),
    _user: dict = Depends(require_ecurepair),
):
    needle = (q or "").strip()
    brand = (marca or "").strip()
    like = f"%{needle}%"
    sql = """
        SELECT m.id, m.manual_id, m.titulo_completo, m.ecu, m.tipo,
               COUNT(i.id) AS vehicles,
               GROUP_CONCAT(DISTINCT i.modelo) AS modelos
        FROM manuais m
        JOIN manuais_itens i ON i.manual_ref = m.id
        WHERE 1=1
    """
    params: list[Any] = []
    if brand:
        sql += " AND i.marca = ?"
        params.append(brand)
    if needle:
        sql += """ AND (
            m.ecu LIKE ? OR m.titulo_completo LIKE ? OR m.tipo LIKE ?
            OR i.modelo LIKE ? OR i.marca LIKE ? OR IFNULL(i.codigo,'') LIKE ?
        )"""
        params.extend([like, like, like, like, like, like])
    sql += " GROUP BY m.id ORDER BY m.ecu COLLATE NOCASE LIMIT 120"

    with _db() as conn:
        rows = conn.execute(sql, params).fetchall()

    items = []
    for row in rows:
        modelos = [m for m in str(row["modelos"] or "").split(",") if m.strip()]
        items.append(
            {
                "id": int(row["id"]),
                "manual_id": str(row["manual_id"]),
                "title": row["ecu"] or row["titulo_completo"],
                "subtitle": row["titulo_completo"],
                "tipo": row["tipo"],
                "vehicles": int(row["vehicles"] or 0),
                "models": modelos[:8],
            }
        )
    return {"ok": True, "items": items}


@router.get("/manuals/{manual_id}")
def get_manual(manual_id: str, _user: dict = Depends(require_ecurepair)):
    path = _manual_json_path(manual_id)
    if not path.is_file():
        raise HTTPException(404, "Manual não encontrado")
    try:
        manual = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(404, "Dados do manual indisponíveis") from exc
    if not isinstance(manual, dict):
        raise HTTPException(404, "Dados do manual indisponíveis")

    boards = []
    for board in manual.get("boards") or []:
        img = str(board.get("img") or "")
        if img and resolve_board_image(img) is None:
            continue
        boards.append(
            {
                "img": img,
                "label": board.get("label") or "Placa",
                "ref_w": board.get("ref_w") or 0,
                "ref_h": board.get("ref_h") or 0,
                "image_url": f"/ecuworld/images/{img}" if img else None,
                "tags": board.get("tags") or [],
            }
        )
    if not boards:
        raise HTTPException(404, "Manual indisponível")

    return {
        "ok": True,
        "id": str(manual.get("id") or manual_id),
        "title": manual.get("title") or f"Manual {manual_id}",
        "subtitle": manual.get("subtitle") or "",
        "tipo": manual.get("tipo") or "",
        "full_title": manual.get("titulo_completo") or "",
        "items": manual.get("items") or [],
        "boards": boards,
    }


@router.get("/images/{image_id}")
def board_image(image_id: str, _user: dict = Depends(require_ecurepair)):
    path = resolve_board_image(image_id)
    if path is None:
        raise HTTPException(404, "imagem não encontrada")
    media, _ = mimetypes.guess_type(str(path))
    if not media:
        media = "image/jpeg"
    return FileResponse(
        path,
        media_type=media,
        headers={"Cache-Control": "private, max-age=86400"},
    )
