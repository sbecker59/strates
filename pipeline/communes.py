"""Fusions de communes : rattache chaque ancien code à la commune de 2025."""

import duckdb
from sources import RAW

MVT = RAW / "insee" / "v_mvt_commune_2025.csv"
COG = RAW / "insee" / "v_commune_2025.csv"
RETABLISSEMENT = "21"


def cog() -> dict[str, str]:
    """{code: nom} des communes et arrondissements municipaux au 1er janvier 2025."""
    return dict(
        duckdb.sql(
            f"SELECT COM, LIBELLE FROM read_csv('{COG}', all_varchar=true) WHERE TYPECOM IN ('COM', 'ARM')"
        ).fetchall()
    )


def table_de_passage() -> dict[str, str]:
    """{ancien code: code 2025}, pour les communes disparues depuis 2014 (IRCOM 2015 emploie encore un code de 2013).

    Les rétablissements (une commune nouvelle qui se sépare) sont ignorés :
    avant la séparation, aucune donnée propre n'existe pour la commune rétablie.
    """
    actuels = cog()
    suite: dict[str, str] = {}
    for avant, apres in duckdb.sql(
        f"""SELECT COM_AV, COM_AP FROM read_csv('{MVT}', all_varchar=true)
            WHERE TYPECOM_AV = 'COM' AND TYPECOM_AP = 'COM' AND COM_AV <> COM_AP
              AND DATE_EFF >= '2014-01-01' AND MOD <> '{RETABLISSEMENT}'
            ORDER BY DATE_EFF"""
    ).fetchall():
        suite[avant] = apres
    passage = {}
    for code in suite:
        if code in actuels:
            continue
        cible, vus = code, set()
        while cible not in actuels and cible in suite and cible not in vus:
            vus.add(cible)
            cible = suite[cible]
        if cible in actuels:
            passage[code] = cible
    return passage
