"""Lecture des classeurs IRCOM (DGFiP), revenus 2015 et suivants.

Aucune valeur n'est corrigée : une cellule « n.c. » (secret statistique)
devient None, jamais zéro.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

import openpyxl
import xlrd
from sources import RAW

TOTAL = "total"
TRANCHES = (
    "0-10000",
    "10001-12000",
    "12001-15000",
    "15001-20000",
    "20001-30000",
    "30001-50000",
    "50001-100000",
    "100001+",
)


@dataclass
class Tableau:
    """Foyers par tranche d'un territoire, tels que publiés."""

    foyers: dict[str, int | None] = field(default_factory=dict)
    total: int | None = None
    total_publie: bool = False
    montants: dict[str, float | None] = field(default_factory=dict)  # revenu fiscal de référence, en milliers d'euros
    montant: float | None = None
    blocs: int = 1  # plusieurs directions des finances publiques dans un même département


def normalise_tranche(label: object) -> str | None:
    """Ramène « + de 100 000 », « Plus de 100 000 dont: »… à un identifiant unique."""
    text = re.sub(r"\s+", " ", str(label or "").replace("\xa0", " ")).strip().lower()
    if text == TOTAL:
        return TOTAL
    compact = re.sub(r"(?<=\d) (?=\d{3}\b)", "", text)
    if m := re.fullmatch(r"(\d+) (?:à|a) (\d+)(?: ?€| euros)?", compact):
        return f"{m[1]}-{m[2]}"
    if m := re.match(r"(?:\+ de|plus de) (\d+)", compact):
        return f"{int(m[1]) + 1}+"
    return None


def nombre(cell: object) -> float | None:
    if isinstance(cell, (int, float)):
        return float(cell)
    text = re.sub(r"[\s\xa0]", "", str(cell or "")).replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def entier(cell: object) -> int | None:
    valeur = nombre(cell)
    return None if valeur is None else round(valeur)


def lire_synthese(path: Path) -> Tableau:
    """Tableau de synthèse d'un classeur national, régional ou départemental.

    En 2017, les départements à plusieurs directions (13, 59, 75, 92) ont une
    ligne par direction et par tranche : les blocs sont additionnés.
    """
    sheet = xlrd.open_workbook(path).sheet_by_index(0)
    t = Tableau()
    vus: dict[str, int] = {}
    for i in range(sheet.nrows):
        cells = sheet.row_values(i)
        for at, cell in enumerate(cells[:6]):
            tranche = normalise_tranche(cell)
            if not tranche:
                continue
            est_commune = at > 2 and str(cells[at - 2]).strip() != ""
            if est_commune or tranche not in (*TRANCHES, TOTAL):
                break
            valeur = entier(cells[at + 1])
            if valeur is None:
                raise ValueError(f"Valeur absente : {path.name}, {tranche}")
            montant = nombre(cells[at + 2])
            vus[tranche] = vus.get(tranche, 0) + 1
            if tranche == TOTAL:
                t.total = (t.total or 0) + valeur
                t.total_publie = True
                if montant is None:
                    raise ValueError(f"Montant total absent : {path.name}")
                t.montant = (t.montant or 0) + montant
            else:
                t.foyers[tranche] = (t.foyers.get(tranche) or 0) + valeur
                deja = t.montants.get(tranche, 0.0)
                t.montants[tranche] = None if montant is None or deja is None else deja + montant
            break
    if set(t.foyers) != set(TRANCHES):
        raise ValueError(f"Tranches inattendues dans {path} : {sorted(t.foyers)}")
    t.blocs = vus[TRANCHES[0]]
    if t.total is None:  # Pays de la Loire 2016 : ligne Total oubliée dans le fichier
        t.total = sum(v or 0 for v in t.foyers.values())
        t.montant = None if None in t.montants.values() else sum(t.montants.values())
    return t


@dataclass
class Fichiers:
    national: Path
    regions: dict[str, Path]
    non_residents: Path | None
    departements: dict[str, Path]
    communes: Path


def fichiers(annee: int) -> Fichiers:
    base = RAW / "ircom" / str(annee) / "x"
    regions, departements = {}, {}
    national = non_residents = None
    for path in sorted(base.rglob("*.xls")):
        stem = path.stem.lower()
        if stem == "national":
            national = path
        elif re.fullmatch(r"\d[\dab]\d", stem):
            code = stem.upper()
            departements[code if code.startswith("97") else code[:2]] = path
        elif stem in ("b31", "rb31"):
            non_residents = path
        elif stem != "db31":
            regions[stem] = path
    if national is None:
        raise FileNotFoundError(f"national.xls manquant pour {annee}")
    return Fichiers(national, regions, non_residents, departements, next(base.rglob("*complet*.xlsx")))


def code_insee(departement: str, commune: str) -> str | None:
    """« 130 » + « 001 » → 13001 ; « 971 » + « 101 » → 97101. None pour les non-résidents."""
    d, c = departement.strip(), commune.strip()
    if d.startswith("B"):
        return None
    return d[:2] + c.zfill(3)


def lire_communes(path: Path) -> Iterator[tuple[str, str, str, int | None, float | None]]:
    """(code INSEE, libellé, tranche, foyers, revenu fiscal de référence en milliers d'euros) pour toutes les communes de France."""
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    for sheet in book:
        for cells in sheet.iter_rows(values_only=True):
            for at in range(3, min(7, len(cells) - 2)):
                if tranche := normalise_tranche(cells[at]):
                    if code := code_insee(str(cells[at - 3]), str(cells[at - 2])):
                        yield code, str(cells[at - 1]).strip(), tranche, entier(cells[at + 1]), nombre(cells[at + 2])
                    break
