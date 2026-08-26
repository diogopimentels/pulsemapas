#!/usr/bin/env python3
"""Gera cache de traduções PT-BR para todos os textos de labels."""

from __future__ import annotations

import json
import re
import sqlite3
import time
from pathlib import Path

from deep_translator import GoogleTranslator

ROOT = Path(__file__).resolve().parents[1]
DB = Path(__file__).resolve().parents[2] / "backend" / "data" / "brasil_mapas.db"
# local dump DB may be under backend/data
for cand in (
    ROOT / "data" / "brasil_mapas.db",
    Path("/home/abyss/Downloads/BRASIL MAPAS v1.0/webapp/backend/data/brasil_mapas.db"),
    Path("/opt/brasil_mapas/data/brasil_mapas.db"),
):
    if cand.exists():
        DB = cand
        break

OUT = ROOT / "data" / "translations_pt.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

SKIP_RE = re.compile(
    r"^("
    r"\d+([.,]\d+)?|"
    r"[A-Z0-9_+\-/]{1,12}|"
    r"GND|VCC|VDD|VSS|BAT|IGN|CAN|LIN|OBD|ECU|MCU|IC|PWM|SPI|I2C|USB|"
    r"5V|12V|3\.3V|\+5V|\+12V|\+30|\+15"
    r")$",
    re.I,
)


def looks_pt(s: str) -> bool:
    low = s.lower()
    hits = sum(
        1
        for w in (
            "ção",
            "são",
            "ã",
            "õ",
            "para",
            "com",
            "não",
            "placa",
            "tensão",
            "sensor",
            "injetor",
            "motor",
            "alimentação",
            "proteção",
            "regulador",
            "processador",
            "capacitor",
            "diodo",
            "bobina",
            "borboleta",
        )
        if w in low
    )
    en = sum(
        1
        for w in (" the ", " and ", " with ", " for ", " voltage ", " driver ", " processor ")
        if w in f" {low} "
    )
    return hits >= 1 and en == 0 and not re.search(r"\b(the|and|with|for|voltage|unknown|click)\b", low)


def collect() -> list[str]:
    conn = sqlite3.connect(DB)
    vals: set[str] = set()
    for a, b, d in conn.execute("SELECT text, title, description FROM labels"):
        for t in (a, b, d):
            if not t:
                continue
            t = str(t).strip()
            if len(t) < 2:
                continue
            vals.add(t)
    conn.close()
    return sorted(vals, key=lambda s: (len(s), s.lower()))


def main() -> None:
    existing: dict[str, str] = {}
    if OUT.exists():
        existing = json.loads(OUT.read_text(encoding="utf-8"))
        print(f"cache existente: {len(existing)}")

    all_strs = collect()
    print(f"únicos no DB: {len(all_strs)} @ {DB}")

    todo = []
    for s in all_strs:
        if s in existing and existing[s].strip():
            continue
        if SKIP_RE.fullmatch(s):
            existing[s] = s
            continue
        if looks_pt(s) and s not in existing:
            existing[s] = s
            continue
        todo.append(s)

    print(f"a traduzir: {len(todo)}")
    tr = GoogleTranslator(source="auto", target="pt")
    batch: list[str] = []
    done = 0

    def flush() -> None:
        nonlocal done, batch
        if not batch:
            return
        for attempt in range(4):
            try:
                out = tr.translate_batch(batch)
                if not isinstance(out, list):
                    out = [out]
                for src, dst in zip(batch, out):
                    existing[src] = (dst or src).strip() or src
                done += len(batch)
                print(f"  {done}/{len(todo)}")
                batch = []
                OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=0), encoding="utf-8")
                time.sleep(0.35)
                return
            except Exception as e:  # noqa: BLE001
                wait = 1.5 * (attempt + 1)
                print(f"  retry {attempt+1}: {e} (sleep {wait}s)")
                time.sleep(wait)
        # fallback one-by-one
        for src in batch:
            try:
                existing[src] = tr.translate(src) or src
            except Exception:
                existing[src] = src
            time.sleep(0.2)
        done += len(batch)
        batch = []
        OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=0), encoding="utf-8")
        print(f"  {done}/{len(todo)} (fallback)")

    for s in todo:
        batch.append(s)
        if len(batch) >= 25:
            flush()
    flush()

    # pós-processamento oficina
    swaps = [
        (r"\bunidade de controle do motor\b", "ECU"),
        (r"\bunidade de controle\b", "ECU"),
        (r"\bmódulo de controle do motor\b", "ECU"),
        (r"\bcorpo de aceleração\b", "corpo de borboleta"),
        (r"\bválvula borboleta\b", "corpo de borboleta"),
        (r"\bterra\b", "massa (GND)"),
        (r"\bclique com o botão direito\b", "clique com o direito"),
    ]
    for k, v in list(existing.items()):
        nv = v
        for pat, repl in swaps:
            nv = re.sub(pat, repl, nv, flags=re.I)
        existing[k] = nv

    OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"salvo {len(existing)} → {OUT}")


if __name__ == "__main__":
    main()
