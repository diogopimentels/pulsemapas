"""Map Brasil Mapas categorias → montadoras (logos from ECU World)."""

from __future__ import annotations

# slug → display name, logo filename (under /montadoras/), and matching categorias
MONTADORAS: dict[str, dict] = {
    "audi": {
        "name": "Audi",
        "logo": "audi.png",
        "categorias": ["AUDI"],
    },
    "bmw": {
        "name": "BMW",
        "logo": "bmw.png",
        "categorias": ["BMW"],
    },
    "caterpillar": {
        "name": "Caterpillar",
        "logo": "caterpillar.png",
        "categorias": ["CATERPILLAR"],
    },
    "chery": {
        "name": "Chery",
        "logo": "chery.png",
        "categorias": ["CHERY"],
    },
    "chevrolet": {
        "name": "Chevrolet",
        "logo": "chevrolet.png",
        "categorias": ["CHEVROLET"],
    },
    "daf": {
        "name": "DAF",
        "logo": "daf.png",
        "categorias": ["CAMINHAO DAF"],
    },
    "fiat": {
        "name": "Fiat",
        "logo": "fiat.png",
        "categorias": ["FIAT"],
    },
    "ford": {
        "name": "Ford",
        "logo": "ford.png",
        "categorias": ["FORD"],
    },
    "hyundai": {
        "name": "Hyundai",
        "logo": "hyundai.png",
        "categorias": ["HYUNDAY"],  # typo in source catalog
    },
    "iveco": {
        "name": "Iveco",
        "logo": "iveco.png",
        "categorias": ["CAMINHAO IVECO"],
    },
    "kia": {
        "name": "Kia",
        "logo": "kia.png",
        "categorias": ["KIA"],
    },
    "man": {
        "name": "MAN",
        "logo": "man.png",
        "categorias": ["CAMINHAO MAN"],
    },
    "mercedes": {
        "name": "Mercedes-Benz",
        "logo": "mercedes.png",
        "categorias": ["CAMINHAO MERCEDES"],
    },
    "nissan": {
        "name": "Nissan",
        "logo": "nissan.png",
        "categorias": ["NISSAN"],
    },
    "peugeot": {
        "name": "Peugeot",
        "logo": "peugeot.png",
        "categorias": ["PEUGEOT"],
    },
    "renault": {
        "name": "Renault",
        "logo": "renault.png",
        "categorias": ["RENAULT"],
    },
    "scania": {
        "name": "Scania",
        "logo": "scania.png",
        "categorias": ["CAMINHAO SCANIA"],
    },
    "toyota": {
        "name": "Toyota",
        "logo": "toyota.png",
        "categorias": ["TOYOTA"],
    },
    "volvo": {
        "name": "Volvo",
        "logo": "volvo.png",
        "categorias": ["CAMINHAO VOLVO", "VOLVO TRW"],
    },
    "vw": {
        "name": "Volkswagen",
        "logo": "vw.png",
        "categorias": ["VW"],
    },
    "cummins": {
        "name": "Cummins",
        "logo": None,
        "categorias": ["CAMINHAO ECU CUMMINS"],
    },
    "vaz": {
        "name": "VAZ / Lada",
        "logo": None,
        "categorias": ["VAZ"],
    },
}

# ECU makers / misc (not vehicle brands) — still selectable after login
CENTRAIS: dict[str, dict] = {
    "bosch-diesel": {
        "name": "Bosch Diesel",
        "logo": None,
        "categorias": ["CENTRAL BOSCH DIESEL"],
        "kind": "central",
    },
    "bosch-otto": {
        "name": "Bosch Otto",
        "logo": None,
        "categorias": ["CENTRAL BOSCH OTTO"],
        "kind": "central",
    },
    "marelli": {
        "name": "Magneti Marelli",
        "logo": None,
        "categorias": ["CENTRAL MARELLI"],
        "kind": "central",
    },
    "siemens": {
        "name": "Siemens",
        "logo": None,
        "categorias": ["CENTRAL SIEMENS", "CENTRAL SIMOS"],
        "kind": "central",
    },
    "continental": {
        "name": "Continental",
        "logo": None,
        "categorias": ["CENTRAL CONTINENTAL"],
        "kind": "central",
    },
    "motorola": {
        "name": "Motorola CM850",
        "logo": None,
        "categorias": ["MOTOROLA CM850"],
        "kind": "central",
    },
    "material-extra": {
        "name": "Material Extra",
        "logo": None,
        "categorias": ["MATERIAL EXTRA"],
        "kind": "extra",
    },
    "guia-reparo": {
        "name": "Guia de Reparo",
        "logo": None,
        "categorias": ["GUIA DE REPARO"],
        "kind": "extra",
    },
    "linha-leve": {
        "name": "Linha Leve",
        "logo": None,
        "categorias": ["ECUS : Linha Leve"],
        "kind": "extra",
    },
    "teste": {
        "name": "Teste",
        "logo": None,
        "categorias": ["TESTE"],
        "kind": "extra",
    },
}

ALL_GROUPS = {**MONTADORAS, **CENTRAIS}

# categoria → slug (first match wins if overlapping; keep disjoint)
CATEGORIA_TO_SLUG: dict[str, str] = {}
for slug, meta in ALL_GROUPS.items():
    for cat in meta["categorias"]:
        CATEGORIA_TO_SLUG[cat] = slug


def categorias_for_slug(slug: str) -> list[str]:
    meta = ALL_GROUPS.get(slug)
    if not meta:
        return []
    return list(meta["categorias"])
