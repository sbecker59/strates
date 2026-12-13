"""Produit tous les fichiers servis par le site, dans public/data."""

from __future__ import annotations

import json
import shutil
import sys

import couches
import duckdb
import geo
import ircom
from communes import cog, table_de_passage
from ircom import TOTAL, TRANCHES
from sources import ANNEES, OUT

HORS_CARTE = {"06900": "Monaco", "97123": "Saint-Barthélemy", "97127": "Saint-Martin"}


def ecrire(nom: str, contenu: object) -> None:
    path = OUT / nom
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(contenu, ensure_ascii=False, separators=(",", ":")))


def charger(db: duckdb.DuckDBPyConnection) -> dict[str, list[str]]:
    """Charge les synthèses départementales et les communes ; renvoie les anciennes communes absorbées."""
    db.execute("CREATE TABLE dep (annee INT, code TEXT, tranche INT, foyers BIGINT)")
    db.execute("CREATE TABLE com (annee INT, origine TEXT, code TEXT, tranche INT, foyers BIGINT, montant DOUBLE)")
    db.execute("CREATE TABLE rfr (annee INT, code TEXT, foyers BIGINT, montant DOUBLE)")
    actuels, passage = cog(), table_de_passage()
    absorbees: dict[str, dict[str, str]] = {}
    for annee in ANNEES:
        f = ircom.fichiers(annee)
        lignes = []
        for code, path in f.departements.items():
            t = ircom.lire_synthese(path)
            db.execute("INSERT INTO rfr VALUES (?, ?, ?, ?)", [annee, code, t.total, t.montant])
            lignes += [(annee, code, i, t.foyers[x]) for i, x in enumerate(TRANCHES)]
        db.executemany("INSERT INTO dep VALUES (?, ?, ?, ?)", lignes)
        lignes = []
        for origine, nom, tranche, foyers, montant in ircom.lire_communes(f.communes):
            if origine in HORS_CARTE:
                continue
            code = origine if origine in actuels else passage.get(origine)
            if code is None:
                sys.exit(f"Commune non rattachée : {annee} {origine} {nom}")
            if code != origine:
                absorbees.setdefault(code, {})[origine] = nom
            rang = len(TRANCHES) if tranche == TOTAL else TRANCHES.index(tranche)
            lignes.append((annee, origine, code, rang, foyers, montant))
        # insertion groupée : 80 000 lignes par an
        colonnes = list(zip(*lignes))
        db.execute(
            "INSERT INTO com SELECT unnest($1), unnest($2), unnest($3), unnest($4), unnest($5), unnest($6)",
            [list(c) for c in colonnes],
        )
        print(annee, f"{len(lignes):>7} lignes communales")
    return {c: sorted(v.values()) for c, v in absorbees.items()}


def niveaux_generaux(db: duckdb.DuckDBPyConnection, region_de: dict[str, str]) -> dict:
    db.execute("CREATE TABLE region_de AS SELECT unnest($1) AS code, unnest($2) AS region", [list(region_de), list(region_de.values())])
    def lire(sql: str) -> dict[str, list]:
        sortie: dict[str, list] = {}
        for code, _annee, foyers in db.execute(sql).fetchall():
            sortie.setdefault(code, []).append(foyers)
        return sortie

    agregat = "SELECT {c} AS c, annee, tranche, sum(foyers)::BIGINT AS n FROM dep JOIN region_de USING (code) GROUP BY ALL"
    par = "SELECT c, annee, list(n ORDER BY tranche) FROM (" + agregat + ") GROUP BY ALL ORDER BY c, annee"
    resultat = {
        "departements": lire(par.format(c="code")),
        "regions": lire(par.format(c="region")),
        "france": lire(par.format(c="'F'"))["F"],
    }
    for niveau in ("departements", "regions"):
        assert all(len(v) == len(ANNEES) for v in resultat[niveau].values()), niveau
    return resultat


def communes_par_annee(db: duckdb.DuckDBPyConnection) -> dict[str, dict[int, object]]:
    """Valeur compacte par commune et par an.

    [t1…t8, total] : détail publié (None = n.c.) ; entier : total seul ; None : total n.c.
    Commune fusionnée : somme des anciennes communes, None dès qu'un terme manque.
    """
    lignes = db.execute(
        """
        WITH origines AS (
          SELECT annee, code, origine, bool_or(tranche < 8) AS detail FROM com GROUP BY ALL
        ), communes AS (
          SELECT annee, code, count(*) AS n, bool_and(detail) AS detail FROM origines GROUP BY ALL
        ), valeurs AS (
          SELECT annee, code, tranche, count(foyers) AS connus, sum(foyers)::BIGINT AS foyers FROM com GROUP BY ALL
        )
        SELECT code, annee, detail, tranche, CASE WHEN connus = n THEN foyers END
        FROM valeurs JOIN communes USING (annee, code) ORDER BY code, annee, tranche
        """
    ).fetchall()
    sortie: dict[str, dict[int, object]] = {}
    for code, annee, detail, tranche, foyers in lignes:
        par_an = sortie.setdefault(code, {})
        if detail:
            par_an.setdefault(annee, [None] * 9)[tranche] = foyers
        elif tranche == 8:
            par_an[annee] = foyers
    return sortie


def revenus_moyens(db: duckdb.DuckDBPyConnection) -> tuple[dict, dict[str, list[int | None]]]:
    """Revenu fiscal de référence moyen par foyer et par an, en euros courants.

    Commune fusionnée : total des revenus / total des foyers, None dès qu'un terme est n.c.
    """
    def lire(code: str) -> dict[str, list[int]]:
        return dict(db.execute(
            f"""SELECT c, list(m ORDER BY annee) FROM (
                  SELECT {code} AS c, annee, round(1000 * sum(montant) / sum(foyers))::INT AS m
                  FROM rfr JOIN region_de USING (code) GROUP BY ALL) GROUP BY c ORDER BY c"""
        ).fetchall())

    hauts = {"departements": lire("code"), "regions": lire("region"), "france": lire("'F'")["F"]}
    for niveau in ("departements", "regions"):
        assert all(len(v) == len(ANNEES) for v in hauts[niveau].values()), niveau
    communes: dict[str, list[int | None]] = {}
    for code, annee, moyenne in db.execute(
        """SELECT code, annee, CASE WHEN count(foyers) = count(*) AND count(montant) = count(*) AND sum(foyers) > 0
                  THEN round(1000 * sum(montant) / sum(foyers))::INT END
           FROM com WHERE tranche = 8 GROUP BY ALL ORDER BY code, annee"""
    ).fetchall():
        communes.setdefault(code, [None] * len(ANNEES))[ANNEES.index(annee)] = moyenne
    return hauts, communes


# quantiles des bornes : classes extrêmes plus étroites, pour distinguer les territoires hors norme
QUANTILES = (0.1, 0.3, 0.55, 0.8, 0.95)


def paliers(valeurs: list[float], pas: float) -> list[float]:
    """Bornes de classes par quantiles, arrondies à un pas lisible et sans doublon."""
    v = sorted(x for x in valeurs if x is not None)
    bornes = []
    for q in QUANTILES:
        b = round(round(v[int(len(v) * q)] / pas) * pas, 4)
        if not bornes or b > bornes[-1]:
            bornes.append(b)
    return bornes


def paliers_tranches(series: list[list[int | None]], totaux: list[int]) -> list[list[float]]:
    sortie = []
    for i in range(len(TRANCHES)):
        parts = [100 * s[i] / t for s, t in zip(series, totaux) if s[i] is not None and t]
        etendue = sorted(parts)[int(len(parts) * 0.95)] - sorted(parts)[int(len(parts) * 0.05)]
        sortie.append(paliers(parts, 0.5 if etendue > 6 else 0.2 if etendue > 2.5 else 0.1))
    return sortie


def main() -> None:
    shutil.rmtree(OUT, ignore_errors=True)
    db = duckdb.connect()
    absorbees = charger(db)
    codes_dep = {r[0] for r in db.execute("SELECT DISTINCT code FROM dep").fetchall()}
    noms = geo.fonds_generaux(codes_dep)
    generaux = niveaux_generaux(db, noms["region_de"])
    ecrire("foyers.json", {"annees": ANNEES, **generaux})

    communes = communes_par_annee(db)
    infos = geo.communes(codes_dep)
    for annee in ANNEES:
        ecrire(f"communes/{annee}.json", {c: v[annee] for c, v in communes.items() if annee in v})
    par_dep: dict[str, dict] = {}
    for code, v in communes.items():
        par_dep.setdefault(infos[code]["dep"], {})[code] = v
    for dep, contenu in par_dep.items():
        ecrire(f"communes/series/{dep}.json", contenu)
    ecrire(
        "communes/index.json",
        [
            [c, i["nom"], i["dep"], *i["centre"], *([absorbees[c]] if c in absorbees else [])]
            for c, i in sorted(infos.items())
            if not i["ville"]
        ],
    )

    revenus, revenus_com = revenus_moyens(db)
    prix = couches.prix()
    ecrire("revenus.json", {"annees": ANNEES, **revenus})
    ecrire("communes/revenus.json", {"annees": ANNEES, "valeurs": revenus_com})
    ecrire("prix.json", prix)

    filosofi, filosofi_com = couches.filosofi(), couches.filosofi_communes()
    sal, sal_com = couches.salaires()
    isf = couches.isf_ifi()
    for code, ville in isf["villes"].items():
        ville["dep"], ville["centre"] = infos[code]["dep"], infos[code]["centre"]
    ecrire("niveau-de-vie.json", filosofi)
    ecrire("communes/niveau-de-vie.json", filosofi_com)
    ecrire("salaires.json", sal)
    ecrire("communes/salaires.json", sal_com)
    ecrire("isf-ifi.json", isf)
    ecrire("patrimoine.json", couches.patrimoine())

    def foyers_paliers(niveau: str) -> list[list[float]]:
        s = [a for v in generaux[niveau].values() for a in v]
        return paliers_tranches(s, [sum(x) for x in s])

    detail = [a for v in communes.values() for a in v.values() if isinstance(a, list) and a[8]]
    valeurs_com = list(filosofi_com["valeurs"].values())
    def nv(niveau: str, i: int, pas: float) -> list[float]:
        return paliers([a[i] for v in filosofi[niveau].values() for a in v.values()], pas)

    def moyen(series: dict[str, list[int | None]], dep_de, pas: int) -> list[list[float]]:
        """Bornes en euros constants, puis en euros courants."""
        reel, courant = [], []
        for code, v in series.items():
            indice = prix["ensemble"].get(dep_de(code), prix["ensemble"]["F"])
            for annee, x in zip(ANNEES, v):
                if x is not None:
                    courant.append(x)
                    reel.append(x * indice[prix["annees"].index(ANNEES[-1])] / indice[prix["annees"].index(annee)])
        return [paliers(reel, pas), paliers(courant, pas)]

    dep_unique = {r: d for d, r in noms["region_de"].items()}  # une région d'outre-mer = un département

    ecrire(
        "meta.json",
        {
            "annees": ANNEES,
            "tranches": TRANCHES,
            "departements": noms["departements"],
            "regions": noms["regions"],
            "region_de": noms["region_de"],
            "cartouches": {d: {"centre": c[1], "nom": noms["departements"][d]} for d, c in geo.CARTOUCHES.items()},
            "paliers": {
                "foyers": {
                    "departements": foyers_paliers("departements"),
                    "regions": foyers_paliers("regions"),
                    "communes": paliers_tranches(detail, [a[8] for a in detail]),
                },
                "prix": {
                    "departements": moyen(revenus["departements"], lambda c: c, 500),
                    "regions": moyen(revenus["regions"], lambda c: dep_unique[c], 500),
                    "communes": moyen(revenus_com, lambda c: infos[c]["dep"], 1000),
                },
                "vie": {
                    **{n: [nv(n, i, p) for i, p in ((0, 500), (1, 200), (2, 1000), (3, 0.5))] for n in ("departements", "regions")},
                    "communes": [
                        paliers([v[j] for v in valeurs_com for j in (0, 2)], 500),
                        [], [],
                        paliers([v[j] for v in valeurs_com for j in (1, 3)], 1),
                    ],
                },
                "salaires": {
                    **{n: [paliers([x for v in sal[n].values() for x in v.values()], 20)] for n in ("departements", "regions")},
                    "communes": [paliers([x for v in sal_com["valeurs"].values() for x in v], 50)],
                },
            },
        },
    )
    print("Site :", len(communes), "communes,", len(isf["villes"]), "villes ISF/IFI ; hors carte ISF/IFI :", isf["hors_carte"])


if __name__ == "__main__":
    main()
