"""Parse Label*| pipe rows from pcb_txt into structured fields."""

from __future__ import annotations

import json
import re
from typing import Any


def num(v: Any, default=None):
    try:
        if v is None or v == "" or v == "none":
            return default
        return float(v)
    except (TypeError, ValueError):
        return default


def parse_path(line: str) -> list[dict] | None:
    m = re.search(r"BEGIN\s*>\s*(.*?)<\s*END", line, re.I)
    if not m:
        return None
    pts = []
    for chunk in m.group(1).split("|"):
        chunk = chunk.strip()
        if not chunk:
            continue
        parts = chunk.split(",")
        if len(parts) < 3:
            continue
        pts.append({"flags": num(parts[0], 0), "x": num(parts[1], 0), "y": num(parts[2], 0)})
    return pts or None


def parse_label(line: str, sort_order: int) -> dict | None:
    if not line or not str(line).startswith("Label") or "|" not in str(line):
        return None
    p = str(line).split("|")
    typ = p[0]

    def g(i: int, default=None):
        return p[i] if len(p) > i else default

    base: dict[str, Any] = {
        "type": typ,
        "source_id": g(1),
        "net": g(2),
        "color_idx": int(num(g(4), 0) or 0),
        "text": None,
        "title": None,
        "description": None,
        "x": None,
        "y": None,
        "x2": None,
        "y2": None,
        "x1": None,
        "y1": None,
        "radius": None,
        "width": None,
        "height": None,
        "font_size": None,
        "path_json": None,
        "raw_line": line,
        "sort_order": sort_order,
    }

    if typ == "LabelSimple":
        # size_texto @6, x/y @7/8, widthComment @11
        base.update(
            text=g(3),
            font_size=num(g(6), 14),
            x=num(g(7)),
            y=num(g(8)),
            width=num(g(11)),
        )
    elif typ == "LabelComment":
        base.update(
            text=g(3),
            font_size=num(g(6), 14),
            x=num(g(7)),
            y=num(g(8)),
            x2=num(g(9)),
            y2=num(g(10)),
            width=num(g(11)),
        )
    elif typ == "LabelNumber":
        base.update(
            text=g(3),
            font_size=num(g(6), 14),
            x=num(g(7)),
            y=num(g(8)),
            x2=num(g(9)),
            y2=num(g(10)),
        )
    elif typ in ("LabelRegion", "LabelBorde"):
        base.update(
            title=g(10, g(3)),
            description=g(19, g(11)),
            text=g(3),
            x1=num(g(13)),
            y1=num(g(14)),
            x2=num(g(15)),
            y2=num(g(16)),
        )
    elif typ == "LabelIc":
        base.update(
            title=g(9, g(3)),
            description=g(10),
            text=g(3),
            x1=num(g(13)),
            y1=num(g(14)),
            x2=num(g(15)),
            y2=num(g(16)),
        )
    elif typ == "LabelJumper":
        path = parse_path(line)
        base.update(text=g(3), path_json=path)
        if path:
            base["x"] = path[0]["x"]
            base["y"] = path[0]["y"]
    elif typ == "LabelPadCir":
        # size_nodo @8, x/y @12/13 (ellipse CENTER)
        base.update(
            text=g(3),
            x=num(g(12)),
            y=num(g(13)),
            radius=num(g(8), 12),
            font_size=num(g(15), 12),
        )
    elif typ in ("LabelPadPin", "LabelPad"):
        # w/h @10/11, x/y @12/13 (rect CORNER), size_texto @15
        base.update(
            text=g(3),
            x=num(g(12)),
            y=num(g(13)),
            width=num(g(10), 20),
            height=num(g(11), 14),
            font_size=num(g(15), 12),
        )
    elif typ in ("LabelFlecha", "LabelLibrary"):
        base.update(text=g(3) or typ, x=num(g(12)), y=num(g(13)))
    elif typ in ("LabelMeasureA", "LabelMeasureB"):
        base.update(
            text=g(9, g(3)),
            x1=num(g(10)),
            y1=num(g(11)),
            x2=num(g(12)),
            y2=num(g(13)),
        )
    else:
        base["text"] = g(3, typ)

    return base


def dumps_path(path) -> str | None:
    if path is None:
        return None
    return json.dumps(path)
