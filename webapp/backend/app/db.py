"""SQLite database for BRASIL MAPAS (VPS-safe, no Docker/Postgres required)."""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DB_PATH = Path(os.environ.get("DATABASE_PATH", "/opt/brasil_mapas/data/brasil_mapas.db"))
IMAGES_DIR = Path(os.environ.get("IMAGES_DIR", "/opt/brasil_mapas/data/images"))
DUMP_DIR = Path(os.environ.get("DUMP_DIR", "/opt/brasil_mapas/data"))
STATIC_DIR = Path(os.environ.get("STATIC_DIR", "/opt/brasil_mapas/frontend/dist"))

SCHEMA_SQL = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS boards (
  id INTEGER PRIMARY KEY,
  categoria TEXT NOT NULL,
  sub_categoria TEXT NOT NULL,
  solucion TEXT NOT NULL,
  estado TEXT,
  date_creation TEXT,
  url_image TEXT,
  image_path TEXT,
  pcb_txt_json TEXT NOT NULL DEFAULT '[]',
  label_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS labels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  source_id TEXT,
  net TEXT,
  color_idx INTEGER,
  text TEXT,
  title TEXT,
  description TEXT,
  x REAL,
  y REAL,
  x2 REAL,
  y2 REAL,
  x1 REAL,
  y1 REAL,
  radius REAL,
  width REAL,
  height REAL,
  font_size REAL,
  path_json TEXT,
  raw_line TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_boards_categoria ON boards(categoria);
CREATE INDEX IF NOT EXISTS idx_boards_sub ON boards(sub_categoria);
CREATE INDEX IF NOT EXISTS idx_boards_solucion ON boards(solucion);
CREATE INDEX IF NOT EXISTS idx_labels_board ON labels(board_id);
CREATE INDEX IF NOT EXISTS idx_labels_type ON labels(type);
CREATE INDEX IF NOT EXISTS idx_labels_net ON labels(net);
"""


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def get_conn():
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA_SQL)
    # Migrate existing DBs created before font_size existed
    cols = {row[1] for row in conn.execute("PRAGMA table_info(labels)").fetchall()}
    if "font_size" not in cols:
        conn.execute("ALTER TABLE labels ADD COLUMN font_size REAL")
    conn.commit()


def row_to_dict(row: sqlite3.Row | None):
    if row is None:
        return None
    d = dict(row)
    # decode json fields
    if "pcb_txt_json" in d and isinstance(d["pcb_txt_json"], str):
        try:
            d["pcb_txt_json"] = json.loads(d["pcb_txt_json"])
        except json.JSONDecodeError:
            pass
    if "path_json" in d and isinstance(d["path_json"], str) and d["path_json"]:
        try:
            d["path_json"] = json.loads(d["path_json"])
        except json.JSONDecodeError:
            pass
    return d


def rows_to_dicts(rows):
    return [row_to_dict(r) for r in rows]
