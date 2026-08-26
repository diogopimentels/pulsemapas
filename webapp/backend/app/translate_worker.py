#!/usr/bin/env python3
import json
import sys
import time
from pathlib import Path

from deep_translator import GoogleTranslator

wid = int(sys.argv[1])
root = Path(__file__).resolve().parents[1] / "data"
todo = json.loads((root / f"todo_w{wid}.json").read_text(encoding="utf-8"))
outp = root / f"part_w{wid}.json"
existing = json.loads(outp.read_text(encoding="utf-8")) if outp.exists() else {}
todo = [s for s in todo if s not in existing]
print(f"w{wid} start remaining={len(todo)}", flush=True)
tr = GoogleTranslator(source="auto", target="pt")
batch: list[str] = []
done = 0
t0 = time.time()


def save() -> None:
    outp.write_text(json.dumps(existing, ensure_ascii=False), encoding="utf-8")


def flush() -> None:
    global batch, done
    if not batch:
        return
    for attempt in range(5):
        try:
            out = tr.translate_batch(batch)
            if not isinstance(out, list):
                out = [out]
            for src, dst in zip(batch, out):
                existing[src] = (dst or src).strip() or src
            done += len(batch)
            batch = []
            save()
            if done % 60 == 0 or done >= len(todo):
                print(f"w{wid} {done}/{len(todo)} {time.time() - t0:.0f}s", flush=True)
            time.sleep(0.12)
            return
        except Exception as e:  # noqa: BLE001
            print(f"w{wid} err {e}", flush=True)
            time.sleep(1.0 * (attempt + 1))
            if attempt == 4:
                for src in batch:
                    try:
                        existing[src] = tr.translate(src) or src
                    except Exception:
                        existing[src] = src
                    time.sleep(0.1)
                done += len(batch)
                batch = []
                save()


for s in todo:
    batch.append(s)
    if len(batch) >= 12:
        flush()
flush()
print(f"w{wid} DONE {len(existing)}", flush=True)
