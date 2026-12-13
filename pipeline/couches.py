"""Couches complémentaires : Filosofi, salaires, ISF/IFI, patrimoine national."""

from __future__ import annotations

import csv
import re
from pathlib import Path

import duckdb
import openpyxl
import xlrd
from communes import cog, table_de_passage
from ircom import nombre
from sources import RAW

INSEE = RAW / "insee"
MESURES = ("mediane", "d1", "d9", "pauvrete")


def feuille(path: Path, nom: str | None = None) -> list[list]:
    """Lignes d'une feuille xls, xlsx ou csv (séparateur « ; »)."""
    if path.suffix.lower() == ".csv":
        with path.open(encoding="utf-8-sig") as f:
            return list(csv.reader(f, delimiter=";"))
    if path.suffix == ".xls":
        book = xlrd.open_workbook(path)
        sheet = book.sheet_by_name(nom) if nom else book.sheet_by_index(0)
        return [sheet.row_values(i) for i in range(sheet.nrows)]
    book = openpyxl.load_workbook(path, data_only=True)
    sheet = book[nom] if nom else book.worksheets[0]
    return [list(r) for r in sheet.iter_rows(values_only=True)]


def colonnes(lignes: list[list], voulues: dict[str, str]) -> dict[str, dict[str, float | None]]:
    """{code: {mesure: valeur}} d'un tableau Insee dont une ligne d'en-tête porte les codes de variables."""
    codes = set(voulues.values())
    i = next(i for i, r in enumerate(lignes) if codes <= {str(c).strip() for c in r})
    entete = [str(c).strip() for c in lignes[i]]
    position = {mesure: entete.index(col) for mesure, col in voulues.items()}
    sortie = {}
    for r in lignes[i + 1 :]:
        code = re.sub(r"\.0$", "", str(r[0]).strip())
        if code:
            sortie[code] = {m: nombre(r[p]) for m, p in position.items()}
    return sortie


def _filosofi_tableaux(annee: int, niveau: str) -> dict[str, dict[str, float | None]]:
    a = str(annee)[2:]
    base = INSEE / f"filo{annee}" / "x"
    cc = {"mediane": f"MED{a}", "d1": f"D1{a}", "d9": f"D9{a}", "pauvrete": f"TP60{a}"}
    if annee in (2012, 2013, 2015):
        nom = "REG2016" if niveau == "REG" and annee < 2015 else niveau
        return colonnes(feuille(next(base.rglob("*.xls")), nom), cc)
    if annee in (2014, 2016, 2019):
        def trouve(motif: str) -> Path:
            return next(
                p for p in base.rglob("*") if re.fullmatch(rf"FILO\d*_{motif}_{niveau}\.(xls|csv)", p.name)
            )

        onglet = None if annee == 2019 else "ENSEMBLE"
        revenus = colonnes(
            feuille(trouve("DISP"), onglet), {"mediane": f"Q2{a}", "d1": f"D1{a}", "d9": f"D9{a}"}
        )
        pauvrete = colonnes(feuille(trouve("DISP_Pauvres"), onglet), {"pauvrete": f"TP60{a}"})
        return {c: {**v, **pauvrete.get(c, {"pauvrete": None})} for c, v in revenus.items()}
    path = next(p for p in base.rglob("*") if re.fullmatch(rf"cc_filosofi_{annee}_{niveau}(-geo2021)?\.csv", p.name, re.I))
    return colonnes(feuille(path), cc)


def _melodi(path: Path) -> str:
    return f"read_csv('{path}', all_varchar=true, delim=';')"


def _filosofi_melodi(annee: int, objets: str) -> dict[str, dict[str, float | None]]:
    path = next((INSEE / f"filo{annee}" / "x").glob("*_data.csv"))
    noms = {"MED_SL": "mediane", "D1_SL": "d1", "D9_SL": "d9", "PR_MD60": "pauvrete"}
    sortie: dict[str, dict[str, float | None]] = {}
    for code, mesure, valeur in duckdb.sql(
        f"""SELECT GEO, FILOSOFI_MEASURE, TRY_CAST(OBS_VALUE AS DOUBLE) FROM {_melodi(path)}
            WHERE GEO_OBJECT IN ({objets}) AND FILOSOFI_MEASURE IN ('MED_SL','D1_SL','D9_SL','PR_MD60')"""
    ).fetchall():
        sortie.setdefault(code, {})[noms[mesure]] = valeur
    return sortie


def _ligne(v: dict[str, float | None]) -> list[float | int | None]:
    """[médiane, D1, D9] arrondis à l'euro, pauvreté à 0,1 point."""
    r = [None if v.get(m) is None else round(v[m]) for m in MESURES[:3]]
    p = v.get("pauvrete")
    return [*r, None if p is None else round(p, 1)]


def filosofi() -> dict:
    annees = [*range(2012, 2022), 2023]
    sortie: dict = {"annees": annees, "mesures": MESURES, "departements": {}, "regions": {}, "france": {}}
    for annee in annees:
        for cle, niveau in (("departements", "DEP"), ("regions", "REG")):
            donnees = (
                _filosofi_melodi(annee, f"'{niveau}'") if annee >= 2021 else _filosofi_tableaux(annee, niveau)
            )
            for code, v in donnees.items():
                if any(x is not None for x in v.values()):
                    sortie[cle].setdefault(code.zfill(2), {})[annee] = _ligne(v)
        if annee >= 2021:
            sortie["france"][annee] = _ligne(_filosofi_melodi(annee, "'FRANCE'")["FM"])
    return sortie


def filosofi_communes() -> dict:
    """{code: [médiane 2021, pauvreté 2021, médiane 2023, pauvreté 2023]} ; None = non diffusé."""
    a, b = (_filosofi_melodi(y, "'COM','ARM'") for y in (2021, 2023))
    sortie = {}
    for code in sorted(a.keys() | b.keys()):
        x, y = _ligne(a.get(code, {})), _ligne(b.get(code, {}))
        valeurs = [x[0], x[3], y[0], y[3]]
        if any(v is not None for v in valeurs):
            sortie[code] = valeurs
    return {"annees": [2021, 2023], "valeurs": sortie}


def salaires() -> tuple[dict, dict]:
    """Salaire net mensuel moyen en équivalent temps plein, secteur privé."""
    path = next((INSEE / "salaires" / "x").glob("*_data.csv"))
    haut: dict = {"annees": [2023, 2024], "departements": {}, "regions": {}, "france": {}}
    communes: dict[str, list] = {}
    cles = {"DEP": "departements", "REG": "regions", "FRANCE": "france"}
    for code, objet, annee, valeur in duckdb.sql(
        f"""SELECT GEO, GEO_OBJECT, TIME_PERIOD::INT, TRY_CAST(OBS_VALUE AS DOUBLE) FROM {_melodi(path)}
            WHERE SEX = '_T' AND AGE = '_T' AND GEO_OBJECT IN ('COM','ARM','DEP','REG','FRANCE')"""
    ).fetchall():
        v = None if valeur is None else round(valeur)
        if v is None:
            continue
        if objet in ("COM", "ARM"):
            communes.setdefault(code, [None, None])[annee - 2023] = v
        elif objet == "FRANCE":
            if code == "F":
                haut["france"][annee] = v
        else:
            haut[cles[objet]].setdefault(code, {})[annee] = v
    return haut, {"annees": [2023, 2024], "valeurs": dict(sorted(communes.items()))}


# postes suivis à côté de l'indice d'ensemble : (variable, code)
POSTES = {
    "Énergie": ("PRODUCT_GROUP", "4007"),
    "Alimentation": ("PRODUCT_GROUP", "4000"),
    "Services": ("PRODUCT_GROUP", "4009"),
    "Loyers": ("COICOP_2018", "04.1"),
    "Produits manufacturés": ("PRODUCT_GROUP", "4003"),
}
# Mayotte n'a d'indice annuel que depuis 2023 : le site lui applique celui de la France
INDICES_OUTRE_MER = ("971", "972", "973", "974")


def prix() -> dict:
    """Indices annuels des prix à la consommation (moyenne des douze mois), base 100 en 2025.

    L'Insee ne publie pas d'indice par région ou département de métropole.
    """
    path = next((INSEE / "prix" / "x").glob("*_data.csv"))
    annees = list(range(2012, 2025))

    def serie(geo: str, variable: str, code: str) -> list[float | None]:
        mois = duckdb.sql(
            f"""SELECT left(TIME_PERIOD, 4)::INT, TRY_CAST(OBS_VALUE AS DOUBLE) FROM {_melodi(path)}
                WHERE IDX_TYPE = 'CPI' AND IND_TYPE = 'IX' AND TPH_CPI = '_T' AND SEASONAL_ADJUST = 'N'
                  AND FREQ = 'M' AND GEO = '{geo}' AND {variable} = '{code}' ORDER BY TIME_PERIOD"""
        ).fetchall()
        valeurs = [v for _, v in mois]
        # outre-mer, 2020 et 2021 : certains mois n'ont pas été relevés, on interpole entre les mois voisins
        connus = [k for k, v in enumerate(valeurs) if v is not None]
        for avant, apres in zip(connus, connus[1:]):
            for k in range(avant + 1, apres):
                valeurs[k] = valeurs[avant] + (valeurs[apres] - valeurs[avant]) * (k - avant) / (apres - avant)
        sortie = []
        for a in annees:
            v = [x for (an, _), x in zip(mois, valeurs) if an == a]
            sortie.append(round(sum(v) / 12, 3) if len(v) == 12 and None not in v else None)
        return sortie

    ensemble = {g: serie(g, "COICOP_2018", "00") for g in ("F", *INDICES_OUTRE_MER)}
    assert None not in ensemble["F"]
    assert all(None not in v[annees.index(2015) :] for v in ensemble.values())
    return {"annees": annees, "ensemble": ensemble, "postes": {k: serie("F", *v) for k, v in POSTES.items()}}


def isf_ifi() -> dict:
    """Villes publiées : {code: {année: [redevables, patrimoine moyen €, impôt moyen €]}}."""
    noms, passage = cog(), table_de_passage()
    villes: dict[str, dict[int, list]] = {}
    hors_carte: dict[str, list[int]] = {}
    for path in sorted((RAW / "ifi").iterdir()):
        annee = int(path.stem[3:])
        onglet = "définitif" if annee <= 2018 else None
        cumul: dict[str, list[tuple]] = {}
        for r in feuille(path, onglet):
            if len(r) < 7 or not isinstance(r[4], (int, float)):
                continue
            code = re.sub(r"\.0$|\s", "", str(r[2])).zfill(5)
            n, patrimoine, impot = float(r[4]), float(r[5]), float(r[6])
            if annee == 2020:  # seul millésime publié en millions et milliers d'euros
                patrimoine, impot = patrimoine * 1e6, impot * 1e3
            code = passage.get(code, code)
            if code not in noms:
                hors_carte.setdefault(str(r[3]).strip(), []).append(annee)
                continue
            cumul.setdefault(code, []).append((n, patrimoine, impot))
        for code, lignes in cumul.items():
            n = sum(x[0] for x in lignes)
            villes.setdefault(code, {})[annee] = [
                round(n),
                round(sum(x[0] * x[1] for x in lignes) / n),
                round(sum(x[0] * x[2] for x in lignes) / n),
            ]
    return {
        "annees": list(range(2015, 2026)),
        "rupture": 2018,
        "villes": {c: {"nom": noms[c], "valeurs": v} for c, v in sorted(villes.items())},
        "hors_carte": hors_carte,
    }


def patrimoine() -> dict:
    """Déciles du patrimoine des ménages, en euros constants 2024 (France hors Mayotte)."""
    path = INSEE / "patrimoine" / "series_FHM.xlsx"

    def constants(onglet: str) -> dict[str, list[int]]:
        lignes = feuille(path, onglet)
        i = next(i for i, r in enumerate(lignes) if any("constants 2024" in str(c) for c in r if c))
        sortie = {}
        for r in lignes[i + 1 :]:
            v = [c for c in r if c is not None]
            if len(v) != 5:
                break
            sortie[str(v[0]).strip()] = [int(x) for x in v[1:]]
        return sortie

    moyennes = constants("D_PATMOY_FHM")
    def moyenne(mot: str) -> list[int]:
        return next(v for k, v in moyennes.items() if f"patrimoine {mot}" in k)

    return {
        "annees": [2015, 2018, 2021, 2024],
        "brut": constants("D_PATBRUT"),
        "net": constants("D_PATNET"),
        "moyenne": {"brut": moyenne("brut"), "net": moyenne("net")},
    }
