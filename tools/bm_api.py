#!/usr/bin/env python3
"""BRASIL MAPAS — Linux API client (no Windows/.exe needed).

Auth via env:
  BM_USER=junior
  BM_PASS=...

Examples:
  python3 bm_api.py login
  python3 bm_api.py catalog
  python3 bm_api.py catalog --categoria "CENTRAL BOSCH DIESEL"
  python3 bm_api.py get --categoria "CENTRAL BOSCH DIESEL" --sub "BOSCH EDC17C64" --solucion "Pinouts connector"
  python3 bm_api.py files --q bosch
  python3 bm_api.py recent
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

BASE = "http://brasiljr.com.br"
UA = "BRASIL MAPAS"


def creds() -> tuple[str, str]:
    user = os.environ.get("BM_USER", "").strip()
    password = os.environ.get("BM_PASS", "").strip()
    if not user or not password:
        print("Set BM_USER and BM_PASS env vars.", file=sys.stderr)
        sys.exit(2)
    return user, password


def call(path: str, data: dict | None = None, get: dict | None = None):
    url = BASE + path
    headers = {"User-Agent": UA}
    body = None
    if get is not None:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(get)
    elif data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
            status = resp.status
    except urllib.error.HTTPError as e:
        raw = e.read()
        status = e.code
    text = raw.decode("utf-8", "replace")
    try:
        obj = json.loads(text)
    except json.JSONDecodeError:
        obj = None
    return status, text, obj


def cmd_login(_: argparse.Namespace) -> None:
    user, password = creds()
    st, _, obj = call(
        "/security/login_usuario.php",
        data={"usuario": user, "password": password},
    )
    if not isinstance(obj, dict) or not obj.get("success"):
        print(f"LOGIN FAILED [{st}]: {obj or _}")
        sys.exit(1)
    d = obj["data"]
    # Never print senha even if API returns it
    safe = {k: v for k, v in d.items() if k.lower() not in {"senha", "password"}}
    print(json.dumps({"success": True, "data": safe}, ensure_ascii=False, indent=2))


def cmd_catalog(args: argparse.Namespace) -> None:
    st, _, sols = call("/security/boards_security/leer_tabla_soluciones.php", data={})
    if not isinstance(sols, list):
        print(f"Failed [{st}]")
        sys.exit(1)
    if args.categoria:
        sols = [s for s in sols if s.get("categoria") == args.categoria]
    if args.sub:
        sols = [s for s in sols if s.get("sub_categoria") == args.sub]

    if args.summary:
        cats = Counter(s.get("categoria") for s in sols)
        print(f"total={len(sols)}")
        for c, n in cats.most_common():
            print(f"{n:4d}  {c}")
        return

    for s in sols:
        print(
            f"{s.get('id'):4} | {s.get('categoria')} > {s.get('sub_categoria')} > {s.get('solucion')}"
        )


def cmd_get(args: argparse.Namespace) -> None:
    st, text, obj = call(
        "/security/boards_security/leer_fila_especifica.php",
        data={
            "categoria": args.categoria,
            "sub_categoria": args.sub,
            "solucion": args.solucion,
        },
    )
    if not isinstance(obj, dict) or not obj.get("success"):
        print(f"Failed [{st}]: {text[:400]}")
        sys.exit(1)

    data = obj["data"]
    pcb = data.get("pcb_txt") or []
    types = Counter()
    for line in pcb:
        if isinstance(line, str) and "|" in line and not line.startswith(" "):
            types[line.split("|", 1)[0]] += 1

    print(f"id={data.get('id')}")
    print(f"path={data.get('categoria')} > {data.get('sub_categoria')} > {data.get('solucion')}")
    print(f"url_image={data.get('url_image')}")
    print(f"pcb_lines={len(pcb)} types={dict(types)}")

    if args.out:
        out = Path(args.out)
        out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"wrote {out}")

    if args.dump_labels:
        for line in pcb:
            if isinstance(line, str) and line.startswith("Label"):
                print(line)


def cmd_files(args: argparse.Namespace) -> None:
    user, password = creds()
    st, text, obj = call(
        "/security_users_bd/api_global_files/api_global_search_files.php",
        data={"usuario": user, "password": password, "q": args.q},
    )
    if not isinstance(obj, dict) or not obj.get("success"):
        print(f"Failed [{st}]: {text[:400]}")
        sys.exit(1)
    items = obj.get("items") or []
    print(f"count={len(items)}")
    for it in items[: args.limit]:
        print(
            f"[{it.get('id')}] {it.get('title')} .{it.get('ext')} "
            f"by {it.get('username')} views={it.get('views')}"
        )
        if args.urls:
            print(f"  {it.get('relative_path')}")


def cmd_recent(_: argparse.Namespace) -> None:
    user, password = creds()
    st, text, obj = call(
        "/security_users_bd/api_global_server/api_recent_projects_stream.php",
        data={"usuario": user, "password": password},
    )
    if not isinstance(obj, dict) or not obj.get("success"):
        print(f"Failed [{st}]: {text[:400]}")
        sys.exit(1)
    for it in obj.get("items") or []:
        print(
            f"#{it.get('project_id')} {it.get('usuario')} | "
            f"{it.get('categoria')} > {it.get('sub_categoria')} > {it.get('solucion')}"
        )


def main() -> None:
    p = argparse.ArgumentParser(description="BRASIL MAPAS API (Linux)")
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("login", help="Authenticate and show account (password redacted)")

    c = sub.add_parser("catalog", help="List board solutions (public)")
    c.add_argument("--categoria")
    c.add_argument("--sub")
    c.add_argument("--summary", action="store_true")
    c.set_defaults(func=cmd_catalog)

    g = sub.add_parser("get", help="Fetch one board + pcb_txt (public)")
    g.add_argument("--categoria", required=True)
    g.add_argument("--sub", required=True)
    g.add_argument("--solucion", required=True)
    g.add_argument("--out", help="Write full JSON to file")
    g.add_argument("--dump-labels", action="store_true")
    g.set_defaults(func=cmd_get)

    f = sub.add_parser("files", help="Search global files (auth)")
    f.add_argument("--q", default="")
    f.add_argument("--limit", type=int, default=20)
    f.add_argument("--urls", action="store_true")
    f.set_defaults(func=cmd_files)

    r = sub.add_parser("recent", help="Recent community projects (auth)")
    r.set_defaults(func=cmd_recent)

    # default funcs for login/recent already set via set_defaults where needed
    sub.choices["login"].set_defaults(func=cmd_login)
    sub.choices["recent"].set_defaults(func=cmd_recent)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
