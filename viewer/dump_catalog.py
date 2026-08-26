#!/usr/bin/env python3
"""Download BRASIL MAPAS catalog + pcb_txt (+ optional board images)."""

from __future__ import annotations

import argparse
import json
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

BASE = "http://brasiljr.com.br"
UA = "BRASIL MAPAS"
ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
BOARDS = DATA / "boards"
IMAGES = DATA / "images"


def http(path: str = "", url: str | None = None, data: dict | None = None) -> bytes:
    target = url or (BASE + path)
    headers = {"User-Agent": UA}
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(target, data=body, headers=headers)
    # Some hosts have flaky TLS/redirect; keep simple HTTP
    with urllib.request.urlopen(req, timeout=90) as resp:
        return resp.read()


def fetch_json(path: str, data: dict | None = None):
    raw = http(path, data=data)
    return json.loads(raw.decode("utf-8", "replace"))


def image_candidates(url: str) -> list[str]:
    urls = [url]
    if "www.brasiljr.com.br" in url:
        urls.append(url.replace("www.brasiljr.com.br", "brasiljr.com.br"))
    elif "brasiljr.com.br" in url:
        urls.append(url.replace("://brasiljr.com.br", "://www.brasiljr.com.br"))
    # unique preserve order
    seen = set()
    out = []
    for u in urls:
        if u and u not in seen:
            seen.add(u)
            out.append(u)
    return out


def download_image(board_id: int, url: str) -> str | None:
    if not url:
        return None
    dest = IMAGES / f"{board_id}.png"
    if dest.exists() and dest.stat().st_size > 1000:
        return f"images/{board_id}.png"
    last_err = None
    for u in image_candidates(url):
        try:
            blob = http(url=u)
            if len(blob) < 100:
                continue
            dest.write_bytes(blob)
            return f"images/{board_id}.png"
        except Exception as e:  # noqa: BLE001
            last_err = e
    print(f"  ! image id={board_id} failed: {last_err}", file=sys.stderr)
    return None


def dump_board(item: dict, with_images: bool) -> dict:
    board_id = int(item["id"])
    out_path = BOARDS / f"{board_id}.json"
    if out_path.exists():
        data = json.loads(out_path.read_text(encoding="utf-8"))
    else:
        row = fetch_json(
            "/security/boards_security/leer_fila_especifica.php",
            {
                "categoria": item["categoria"],
                "sub_categoria": item["sub_categoria"],
                "solucion": item["solucion"],
            },
        )
        if not row.get("success"):
            raise RuntimeError(f"board {board_id}: {row}")
        data = row["data"]
        out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    local_image = None
    if with_images:
        local_image = download_image(board_id, data.get("url_image") or item.get("url_image") or "")

    return {
        "id": board_id,
        "categoria": data.get("categoria") or item.get("categoria"),
        "sub_categoria": data.get("sub_categoria") or item.get("sub_categoria"),
        "solucion": data.get("solucion") or item.get("solucion"),
        "estado": item.get("estado"),
        "date_creation": item.get("date_creation"),
        "url_image": data.get("url_image") or item.get("url_image") or "",
        "local_image": local_image,
        "pcb_lines": len(data.get("pcb_txt") or []),
        "file": f"boards/{board_id}.json",
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Dump BRASIL MAPAS catalog locally")
    ap.add_argument("--images", action="store_true", help="Also download board PNGs")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--limit", type=int, default=0, help="Limit boards (0=all)")
    args = ap.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    BOARDS.mkdir(parents=True, exist_ok=True)
    IMAGES.mkdir(parents=True, exist_ok=True)

    print("Fetching solution index…")
    sols = fetch_json("/security/boards_security/leer_tabla_soluciones.php", {})
    if not isinstance(sols, list):
        print("Unexpected catalog response", sols, file=sys.stderr)
        sys.exit(1)

    if args.limit:
        sols = sols[: args.limit]

    print(f"{len(sols)} solutions — dumping pcb_txt{' + images' if args.images else ''}…")
    catalog = []
    errors = 0
    t0 = time.time()

    def work(item):
        return dump_board(item, args.images)

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(work, item): item for item in sols}
        done = 0
        for fut in as_completed(futs):
            done += 1
            item = futs[fut]
            try:
                entry = fut.result()
                catalog.append(entry)
                print(f"[{done}/{len(sols)}] id={entry['id']} lines={entry['pcb_lines']} {entry['categoria']} > {entry['solucion']}")
            except Exception as e:  # noqa: BLE001
                errors += 1
                print(f"[{done}/{len(sols)}] FAIL id={item.get('id')}: {e}", file=sys.stderr)

    catalog.sort(key=lambda x: (x["categoria"] or "", x["sub_categoria"] or "", x["solucion"] or "", x["id"]))
    meta = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "source": BASE,
        "count": len(catalog),
        "errors": errors,
        "with_images": args.images,
        "items": catalog,
    }
    (DATA / "catalog.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    elapsed = time.time() - t0
    print(f"\nDone in {elapsed:.1f}s — {len(catalog)} boards, {errors} errors")
    print(f"Wrote {DATA / 'catalog.json'}")


if __name__ == "__main__":
    main()
