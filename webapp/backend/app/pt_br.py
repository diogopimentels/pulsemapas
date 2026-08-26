"""Tradução EN/ES → português brasileiro de oficina (diesel / linha leve)."""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

_CACHE_PATHS = [
    Path(__file__).resolve().parent.parent / "data" / "translations_pt.json",
    Path("/opt/brasil_mapas/data/translations_pt.json"),
    Path("/opt/brasil_mapas/backend/data/translations_pt.json"),
]

_CURATED_PATHS = [
    Path(__file__).resolve().parent.parent / "data" / "curated_pt.json",
    Path("/opt/brasil_mapas/data/curated_pt.json"),
    Path("/opt/brasil_mapas/backend/data/curated_pt.json"),
]

_GLOSSARY_PATHS = [
    Path(__file__).resolve().parent.parent / "data" / "glossary_pt.json",
    Path("/opt/brasil_mapas/data/glossary_pt.json"),
    Path("/opt/brasil_mapas/backend/data/glossary_pt.json"),
]

_CACHE: dict[str, str] | None = None
_CURATED: dict[str, str] | None = None
_GLOSSARY: list[tuple[re.Pattern[str], str]] | None = None

# Frases prioritárias (regex) — última linha de defesa
_PHRASES: list[tuple[str, str]] = [
    (r"Unknown,?\s*right[-\s]?click to (?:add new info|contribute information|collaborate with information)",
     "Sem informação cadastrada"),
    (r"Desconocido,?\s*clic derecho para agregar informaci[oó]n", "Sem informação cadastrada"),
    (r"regulates and stabilizes internal ECU supply voltages",
     "regula e estabiliza as tensões internas de alimentação da ECU"),
    (r"regula y estabiliza los voltajes internos de alimentaci[oó]n de la ECU",
     "regula e estabiliza as tensões internas de alimentação da ECU"),
    (r"Main Processor", "Processador principal"),
    (r"Voltage Regulator", "Regulador de tensão"),
    (r"^Processor$", "Processador"),
    (r"Throttle Body Driver", "Driver do corpo de borboleta"),
    (r"Driver de acelerador eletr[oô]nico", "Driver da borboleta eletrônica"),
    (r"Electronic Throttle Driver", "Driver da borboleta eletrônica"),
    (r"Ignition Coil IGBT Driver", "Driver IGBT da bobina de ignição"),
    (r"Protection diode", "Diodo de proteção"),
    (r"^Comentario$", "Comentário"),
    (r"^Comment$", "Comentário"),
    (r"^Unknown$", "Desconhecido"),
    (r"^Desconocido$", "Desconhecido"),
    (r"^Not Available$", "Não disponível"),
    (r"habilita comunicaci[oó]n LIN con sensores/actuadores",
     "permite a comunicação LIN com sensores/atuadores"),
    (r"Ceramic capacitor", "Capacitor cerâmico"),
    (r"Electrolytic capacitor", "Capacitor eletrolítico"),
    (r"Tantalum capacitor", "Capacitor de tântalo"),
    (r"Pulse manager", "Driver de pulso dos injetores"),
    (r"Oxygen [Ss]ensor", "Sonda lambda"),
    (r"Lambda [Ss]ensor", "Sonda lambda"),
]

_COMPILED = [(re.compile(pat, re.IGNORECASE), repl) for pat, repl in _PHRASES]

_OFFICE = [
    (re.compile(r"\bunidade de controle do motor\b", re.I), "ECU"),
    (re.compile(r"\bunidade de controle\b", re.I), "ECU"),
    (re.compile(r"\bmódulo de controle do motor\b", re.I), "ECU"),
    (re.compile(r"\bcorpo de aceleração\b", re.I), "corpo de borboleta"),
    (re.compile(r"\bválvula borboleta\b", re.I), "corpo de borboleta"),
    (re.compile(r"\bclique com o botão direito\b", re.I), "clique com o direito"),
    (re.compile(r"\bunidade injetora individual\b", re.I), "Injetor individual"),
    (re.compile(r"\bunidade injetora\b", re.I), "Injetor"),
    (re.compile(r"\bgerenciador de pulso\b", re.I), "Driver de pulso dos injetores"),
    (re.compile(r"\bsensor de oxig[eê]nio\b", re.I), "sonda lambda"),
    (re.compile(r"\bregulador de voltagem\b", re.I), "regulador de tensão"),
    (re.compile(r"\bválvula solen[oó]ide\b", re.I), "solenoide"),
    (re.compile(r"\bmotorista de injeção de combustível\b", re.I), "Driver de injeção de combustível"),
    (re.compile(r"\bmotorista de injeção\b", re.I), "Driver de injeção"),
    (re.compile(r"\bmotorista d[eo]\b", re.I), "driver de"),
    (re.compile(r"\bcontrolador de injeção de combustível\b", re.I), "Driver de injeção de combustível"),
    (re.compile(r"\bchip de carneiro\b", re.I), "chip de RAM"),
    (re.compile(r"\bchip de energia\b", re.I), "chip de alimentação"),
    (re.compile(r"\bchip de impulso\b", re.I), "chip de pulso"),
    (re.compile(r"\bválvula do acelerador de admissão\b", re.I), "borboleta de admissão"),
    (re.compile(r"\bválvula do acelerador\b", re.I), "borboleta"),
    (re.compile(r"\bsistema de resfriamento\b", re.I), "sistema de arrefecimento"),
    (re.compile(r"\bECU do ventilador do radiador\b", re.I), "Módulo do eletroventilador do radiador"),
    (re.compile(r"\bECU da bomba de combustível\b", re.I), "Módulo da bomba de combustível"),
]


def _load_cache() -> dict[str, str]:
    global _CACHE
    if _CACHE is not None:
        return _CACHE
    for p in _CACHE_PATHS:
        if p.exists():
            _CACHE = json.loads(p.read_text(encoding="utf-8"))
            return _CACHE
    _CACHE = {}
    return _CACHE


def _load_curated() -> dict[str, str]:
    global _CURATED
    if _CURATED is not None:
        return _CURATED
    for p in _CURATED_PATHS:
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8"))
            data.pop("_comment", None)
            _CURATED = data
            return _CURATED
    _CURATED = {}
    return _CURATED


def _load_glossary() -> list[tuple[re.Pattern[str], str]]:
    """Frases do glossário, mais longas primeiro."""
    global _GLOSSARY
    if _GLOSSARY is not None:
        return _GLOSSARY
    data: dict[str, str] = {}
    for p in _GLOSSARY_PATHS:
        if p.exists():
            raw = json.loads(p.read_text(encoding="utf-8"))
            raw.pop("_comment", None)
            data = raw
            break
    items = sorted(data.items(), key=lambda kv: len(kv[0]), reverse=True)
    _GLOSSARY = [(re.compile(re.escape(src), re.IGNORECASE), dst) for src, dst in items if src]
    return _GLOSSARY


_PLACEHOLDER_RX = re.compile(
    r"^(?:ic\s+)?(?:t[ií]tulo|title|titulo)(?:\s*(?:ic|do\s+bloco))?[\s_]*\d+$"
    r"|^(?:block\s+)?title[\s_]*\d+$"
    r"|^t[ií]tulo\s+do\s+bloco[_\s]*\d+$"
    r"|^descri[cç][aã]o$"
    r"|^description$",
    re.IGNORECASE,
)


def should_skip_label_text(text: str | None) -> bool:
    if not text:
        return True
    t = text.strip().lower()
    if t in {
        "comentario",
        "comentário",
        "comment",
        "labelibrary",
        "not available",
        "não disponível",
        "-",
        "description",
        "descrição",
        "bloco",
        "pad",
    }:
        return True
    if "error 500" in t or "server error" in t:
        return True
    return bool(_PLACEHOLDER_RX.match(t))


def _prefer_half(text: str) -> str:
    if " / " not in text:
        return text
    parts = [p.strip() for p in text.split(" / ") if p.strip()]
    if len(parts) < 2 or all(len(p) <= 8 for p in parts):
        return text
    scored = []
    for p in parts:
        es = len(
            re.findall(
                r"\b(el|los|las|para|con|voltaje|desconocido|alimentaci[oó]n|clic|posición|presión)\b",
                p,
                re.I,
            )
        )
        en = len(re.findall(r"\b(the|and|with|for|voltage|unknown|click)\b", p, re.I))
        pt = len(re.findall(r"[ãõáéíóúâêôç]", p, re.I))
        scored.append((-pt, es + en, -len(p), p))
    scored.sort()
    return scored[0][3]


def _collapse_dup_halves(s: str) -> str:
    if "/" not in s:
        return s
    parts = [p.strip() for p in s.split("/") if p.strip()]
    if len(parts) >= 2 and all(len(p) >= 6 for p in parts):
        if len({p.lower() for p in parts}) == 1:
            return parts[0]
    return s


def _apply_glossary(s: str) -> str:
    for rx, repl in _load_glossary():
        s = rx.sub(repl, s)
    return s


def _polish(s: str) -> str:
    s = _apply_glossary(s)
    for rx, repl in _OFFICE:
        s = rx.sub(repl, s)
    for rx, repl in _COMPILED:
        s = rx.sub(repl, s)
    s = _collapse_dup_halves(s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    if s.startswith("(") and s.endswith(")"):
        s = s[1:-1].strip()
    return s


@lru_cache(maxsize=30000)
def to_pt_br(text: str | None) -> str | None:
    if text is None:
        return None
    raw = str(text).strip()
    if not raw:
        return raw

    curated = _load_curated()
    if raw in curated:
        return curated[raw]

    s = _prefer_half(raw)
    if s in curated:
        return curated[s]
    if s.startswith("(") and s.endswith(")"):
        s = s[1:-1].strip()
        if s in curated:
            return curated[s]

    cache = _load_cache()
    if raw in cache:
        s = cache[raw]
    elif s in cache:
        s = cache[s]

    return _polish(s)


_NET_AUTOGEN_RX = re.compile(r"^net[_\d]", re.IGNORECASE)

_NET_TOKENS = {
    "processor": "processador",
    "oscillator": "oscilador",
    "electrolytic": "eletrolítico",
    "capacitor": "capacitor",
    "capacitors": "capacitores",
    "tantalum": "tântalo",
    "ceramic": "cerâmico",
    "flash": "Flash",
    "memory": "memória",
    "voltage": "tensão",
    "regulator": "regulador",
    "main": "principal",
    "relay": "relé",
    "injector": "injetor",
    "injectors": "injetores",
    "pressure": "pressão",
    "sensor": "sensor",
    "sensors": "sensores",
    "pulse": "pulso",
    "manager": "driver",
    "protection": "proteção",
    "diode": "diodo",
    "diodes": "diodos",
    "fuel": "combustível",
    "pump": "bomba",
    "throttle": "borboleta",
    "pedal": "pedal",
    "control": "controle",
    "module": "módulo",
    "ignition": "ignição",
    "coil": "bobina",
    "oxygen": "sonda lambda",
    "knock": "detonação",
    "engine": "motor",
    "speed": "rotação",
    "circuit": "circuito",
    "intake": "admissão",
    "canister": "cânister",
    "purge": "purga",
    "solenoid": "solenoide",
    "radiator": "radiador",
    "fan": "eletroventilador",
    "cooling": "arrefecimento",
    "system": "sistema",
    "ground": "massa",
    "gnd": "GND",
    "batt": "bateria",
    "battery": "bateria",
    "noise": "ruído",
    "filtering": "filtragem",
    "data": "dados",
    "input": "entrada",
    "output": "saída",
    "out": "saída",
    "and": "e",
    "for": "para",
    "of": "de",
    "the": "",
    "mcu": "MCU",
    "ic": "CI",
    "step": "etapa",
    "damper": "amortecedor",
    "optocoupler": "optoacoplador",
    "actuators": "atuadores",
    "associated": "associados",
    "components": "componentes",
    "network": "rede",
    "high": "alta",
    "low": "baixa",
    "injection": "injeção",
    "cylinder": "cilindro",
    "cylinders": "cilindros",
    "return": "retorno",
    "isolation": "isolamento",
    "driver": "driver",
}


def _net_from_tokens(net: str) -> str | None:
    parts = re.split(r"[_\-/]+", net)
    out: list[str] = []
    for p in parts:
        if not p:
            continue
        low = p.lower()
        if low in _NET_TOKENS:
            tok = _NET_TOKENS[low]
            if tok:
                out.append(tok)
        elif p.isupper() or re.match(r"^[A-Z]{1,6}\d", p) or re.match(r"^\d", p):
            out.append(p)
        else:
            out.append(p)
    label = re.sub(r"\s{2,}", " ", " ".join(out)).strip()
    if not label:
        return None
    return label[0].upper() + label[1:]


@lru_cache(maxsize=8192)
def net_label_pt(net: str | None) -> str | None:
    """Nome do circuito legível pra oficina (nets autogerados ficam ocultos)."""
    if not net:
        return None
    raw = net.strip()
    if not raw or _NET_AUTOGEN_RX.match(raw):
        return None
    curated = _load_curated()
    if raw in curated:
        return curated[raw]
    human = re.sub(r"[_\-/]+", " ", raw).strip()
    human = re.sub(r"\s{2,}", " ", human)
    if human in curated:
        return curated[human]
    # traduz a forma humanizada (mesmo pipeline dos textos)
    translated = to_pt_br(human)
    if translated and not should_skip_label_text(translated):
        # se ainda parece inglês cru, tenta tokens
        if re.search(r"\b(the|and|with|injector|cylinder|protection|voltage)\b", translated, re.I):
            tok = _net_from_tokens(raw)
            if tok:
                return tok
        return translated
    return _net_from_tokens(raw)


def translate_label_fields(label: dict) -> dict:
    out = dict(label)
    for key in ("text", "title", "description"):
        if key in out and out[key]:
            raw = str(out[key]).strip()
            if should_skip_label_text(raw):
                out[key] = None
                continue
            translated = to_pt_br(raw)
            if should_skip_label_text(translated):
                out[key] = None
            else:
                out[key] = translated
    out["net_label"] = net_label_pt(out.get("net"))
    return out
