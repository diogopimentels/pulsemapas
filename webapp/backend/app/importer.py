"""Import local dump into SQLite."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from .db import DUMP_DIR, connect, init_schema
from .labels import parse_label


def load_catalog(dump_dir: Path) -> list[dict]:
    catalog_path = dump_dir / "catalog.json"
    if not catalog_path.exists():
        raise SystemExit(f"Missing {catalog_path}")
    data = json.loads(catalog_path.read_text(encoding="utf-8"))
    return data.get("items") or []


def import_all(dump_dir: Path | None = None) -> None:
    dump_dir = dump_dir or DUMP_DIR
    items = load_catalog(dump_dir)
    print(f"Importing {len(items)} boards from {dump_dir}")

    conn = connect()
    # Recreate schema so column upgrades (e.g. font_size) always apply
    conn.execute("DROP TABLE IF EXISTS labels")
    conn.execute("DROP TABLE IF EXISTS boards")
    init_schema(conn)
    t0 = time.time()
    ok = 0
    skip = 0

    for item in items:
        board_id = int(item["id"])
        board_file = dump_dir / (item.get("file") or f"boards/{board_id}.json")
        if not board_file.exists():
            print(f"  skip missing board json id={board_id}")
            skip += 1
            continue

        board = json.loads(board_file.read_text(encoding="utf-8"))
        pcb_txt = board.get("pcb_txt") or []
        image_rel = item.get("local_image")
        if image_rel and not (dump_dir / image_rel).exists():
            image_rel = None

        conn.execute(
            """
            INSERT INTO boards (
              id, categoria, sub_categoria, solucion, estado, date_creation,
              url_image, image_path, pcb_txt_json, label_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                board_id,
                board.get("categoria") or item.get("categoria") or "",
                board.get("sub_categoria") or item.get("sub_categoria") or "",
                board.get("solucion") or item.get("solucion") or "",
                item.get("estado"),
                item.get("date_creation"),
                board.get("url_image") or item.get("url_image") or "",
                image_rel,
                json.dumps(pcb_txt, ensure_ascii=False),
                0,
            ),
        )

        labels = []
        for i, line in enumerate(pcb_txt):
            try:
                parsed = parse_label(line, i)
            except Exception as e:  # noqa: BLE001
                print(f"  warn parse id={board_id} line={i}: {e}")
                continue
            if parsed:
                labels.append(parsed)

        for lab in labels:
            conn.execute(
                """
                INSERT INTO labels (
                  board_id, type, source_id, net, color_idx, text, title, description,
                  x, y, x2, y2, x1, y1, radius, width, height, font_size, path_json, raw_line, sort_order
                ) VALUES (
                  ?, ?, ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                )
                """,
                (
                    board_id,
                    lab["type"],
                    lab["source_id"],
                    lab["net"],
                    lab["color_idx"],
                    lab["text"],
                    lab["title"],
                    lab["description"],
                    lab["x"],
                    lab["y"],
                    lab["x2"],
                    lab["y2"],
                    lab["x1"],
                    lab["y1"],
                    lab["radius"],
                    lab["width"],
                    lab["height"],
                    lab.get("font_size"),
                    json.dumps(lab["path_json"]) if lab.get("path_json") is not None else None,
                    lab["raw_line"],
                    lab["sort_order"],
                ),
            )

        conn.execute("UPDATE boards SET label_count=? WHERE id=?", (len(labels), board_id))
        ok += 1
        if ok % 25 == 0:
            print(f"  … {ok}/{len(items)}")

    conn.commit()
    conn.close()
    print(f"Done in {time.time() - t0:.1f}s — imported={ok} skipped={skip}")


def main():
    dump = Path(sys.argv[1]) if len(sys.argv) > 1 else DUMP_DIR
    import_all(dump)


if __name__ == "__main__":
    main()
