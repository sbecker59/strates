"""Contrôles des données : audit des fichiers, totaux, revenus moyens, prix, relecture de cellules.

Relit les classeurs publiés et les compare aux fichiers servis par le site.
Écrit docs/audit-ircom.md et docs/controles.md ; sort en erreur au moindre écart inexpliqué.
"""

from __future__ import annotations

import csv
import json
import sys

import ircom
import xlrd
from communes import cog, table_de_passage
from ircom import TOTAL, TRANCHES
from sources import ANNEES, OUT, RAW, ROOT

REGIONS = {
    "auvergne-rhone-alpes": "84", "bourgogne-franche-comte": "27", "bretagne": "53", "centre-val-de-loire": "24",
    "corse": "94", "grand-est": "44", "hauts-de-france": "32", "ile-de-france": "11", "normandie": "28",
    "nouvelle-aquitaine": "75", "occitanie": "76", "paca": "93", "pays-de-la-loire": "52", "pays-de-loire": "52",
}  # fmt: skip
OUTRE_MER = ("01", "02", "03", "04", "06")
TEMOINS = ("59", "75", "974")  # petit foyer d'erreurs possibles : blocs 2017, arrondissements, outre-mer

erreurs: list[str] = []


def verifier(condition: bool, message: str) -> str:
    if not condition:
        erreurs.append(message)
    return "✓" if condition else "✗"


def fmt(n: int | float) -> str:
    return f"{n:,}".replace(",", " ")


def cellule_brute(code: str, annee: int, rang: int) -> tuple[int, str]:
    """Lecture directe, sans le parseur : somme des lignes de synthèse dont le libellé est le bon."""
    libelle = ["0 à 10 000", "10 001 à 12 000", "12 001 à 15 000", "15 001 à 20 000", "20 001 à 30 000",
               "30 001 à 50 000", "50 001 à 100 000", "+ de 100 000"][rang]  # fmt: skip
    path = ircom.fichiers(annee).departements[code]
    feuille = xlrd.open_workbook(path).sheet_by_index(0)
    somme, cellules = 0, []
    for i in range(feuille.nrows):
        r = feuille.row_values(i)
        if str(r[4]).strip() == libelle and not str(r[2]).strip():
            somme += int(r[5])
            cellules.append(f"F{i + 1}")
    return somme, f"{path.name} {'+'.join(cellules)}"


def indices_annuels() -> dict[tuple[str, int], float]:
    path = next((RAW / "insee" / "prix" / "x").glob("*_data.csv"))
    with path.open(encoding="utf-8-sig") as f:
        return {
            (r["GEO"], int(r["TIME_PERIOD"])): float(r["OBS_VALUE"])
            for r in csv.DictReader(f, delimiter=";")
            if r["FREQ"] == "A" and r["IND_TYPE"] == "IX" and r["IDX_TYPE"] == "CPI" and r["TPH_CPI"] == "_T"
            and r["COICOP_2018"] == "00" and r["SEASONAL_ADJUST"] == "N" and r["OBS_VALUE"]
        }


def main() -> None:
    servi = json.loads((OUT / "foyers.json").read_text())
    actuels, passage = cog(), table_de_passage()
    audit, totaux, regions, communes, revenus_doc = [], [], [], [], []
    revenus = json.loads((OUT / "revenus.json").read_text())

    for i, annee in enumerate(ANNEES):
        f = ircom.fichiers(annee)
        nat = ircom.lire_synthese(f.national)
        deps = {c: ircom.lire_synthese(p) for c, p in f.departements.items()}
        regs = {c: ircom.lire_synthese(p) for c, p in f.regions.items()}

        # Somme des tranches = total publié, dans chaque département
        faux = [c for c, t in deps.items() if sum(t.foyers.values()) != t.total or not t.total_publie]
        verifier(not faux, f"{annee} : total départemental différent de la somme des tranches ({faux})")
        # ce que sert le site = ce qui est publié
        faux = [c for c, t in deps.items() if servi["departements"][c][i] != [t.foyers[x] for x in TRANCHES]]
        verifier(not faux, f"{annee} : départements servis différents des fichiers ({faux})")

        # communes du classeur complet
        par_code: dict[str, dict[str, int | None]] = {}
        montants_com: dict[str, float | None] = {}
        for code, _nom, tranche, n, montant in ircom.lire_communes(f.communes):
            par_code.setdefault(code, {})[tranche] = n
            if tranche == TOTAL:
                montants_com[code] = montant
        somme_com = sum(v.get(TOTAL) or 0 for v in par_code.values())
        monaco = (par_code.get("06900") or {}).get(TOTAL) or 0
        nc = sum(v.get(TOTAL) is None for v in par_code.values())
        detail = [v for v in par_code.values() if len(v) > 1]

        somme_dep = sum(t.total for t in deps.values())
        ecart = nat.total - somme_dep
        if f.non_residents:
            nr = ircom.lire_synthese(f.non_residents)
            par_tranche = all(
                nat.foyers[x] == sum(t.foyers[x] for t in deps.values()) + nr.foyers[x] for x in TRANCHES
            )
            ok = verifier(ecart == nr.total and par_tranche, f"{annee} : national ≠ départements + non-résidents")
            note = f"{fmt(nr.total)} (fichier B31)"
        else:
            # pas de fichier séparé : l'écart doit rester celui d'une population de non-résidents
            ok = verifier(0.005 < ecart / nat.total < 0.008, f"{annee} : écart national inattendu {ecart}")
            note = "pas de fichier B31"
        totaux.append(f"| {annee} | {fmt(nat.total)} | {fmt(somme_dep)} | {fmt(ecart)} | {note} | {ok} |")

        if regs:
            faux = [
                n for n, t in regs.items()
                if n != "dom" and servi["regions"][REGIONS[n]][i] != [t.foyers[x] for x in TRANCHES]
            ]
            dom = [sum(servi["regions"][r][i][k] for r in OUTRE_MER) for k in range(8)]
            if dom != [regs["dom"].foyers[x] for x in TRANCHES]:
                faux.append("dom")
            ok = verifier(not faux, f"{annee} : régions différentes ({faux})")
            sans = [n for n, t in regs.items() if not t.total_publie]
            regions.append(f"| {annee} | {len(regs)} fichiers, 8 tranches identiques{' ; sans ligne Total : ' + ', '.join(sans) if sans else ''} | {ok} |")
        else:
            regions.append(f"| {annee} | aucun fichier régional publié ; régions recalculées depuis les départements | – |")

        # Revenus : montants des tranches = total, départements + non-résidents = national, moyennes servies exactes
        faux = [c for c, t in deps.items() if None not in t.montants.values() and abs(sum(t.montants.values()) - t.montant) > 1]
        verifier(not faux, f"{annee} : montants des tranches différents du total ({faux})")
        tranches_nc_dep = [c for c, t in deps.items() if None in t.montants.values()]
        faux = [c for c, t in deps.items() if revenus["departements"][c][i] != round(1000 * t.montant / t.total)]
        faux += [
            n for n, t in regs.items()
            if n != "dom" and abs(revenus["regions"][REGIONS[n]][i] - 1000 * t.montant / t.total) > 0.51
        ]
        verifier(not faux, f"{annee} : revenus moyens servis différents des fichiers ({faux})")
        m_dep = sum(t.montant for t in deps.values())
        ecart_m = nat.montant - m_dep
        if f.non_residents:
            ok = abs(ecart_m - nr.montant) < 5
        else:
            ok = 0 < ecart_m / nat.montant < 0.02
        # communes : somme des revenus connus, jamais plus que le département
        m_par_dep: dict[str, float] = {}
        for c, m in montants_com.items():
            dep = c[:3] if c.startswith("97") else c[:2]
            m_par_dep[dep] = m_par_dep.get(dep, 0) + (m or 0)
        pire_m = max((deps[d].montant - m) / deps[d].montant for d, m in m_par_dep.items())
        # un écart n'est admis que si une commune du département a un montant n.c.
        avec_nc = {c[:3] if c.startswith("97") else c[:2] for c, m in montants_com.items() if m is None}
        inexpliques = [
            d for d, m in m_par_dep.items()
            if m > deps[d].montant + 5 or (d not in avec_nc and deps[d].montant - m > 5)
        ]
        ok = ok and not inexpliques and pire_m < 0.05
        ok = verifier(ok, f"{annee} : revenus nationaux ou communaux incohérents {ecart_m} {pire_m} {inexpliques}")
        revenus_doc.append(
            f"| {annee} | {fmt(round(nat.montant / 1000))} | {fmt(round(m_dep / 1000))} | {fmt(round(ecart_m / 1000))} "
            f"| {fmt(revenus['france'][i])} | {100 * pire_m:.2f} % | {len(tranches_nc_dep)} | {ok} |"
        )

        # communes : jamais plus que le département, et l'écart vient des totaux n.c.
        par_dep: dict[str, int] = {}
        for c, v in par_code.items():
            dep = c[:3] if c.startswith("97") else c[:2]
            par_dep[dep] = par_dep.get(dep, 0) + (v.get(TOTAL) or 0)
        # 97123 et 97127 sont rattachées à la Guadeloupe dans les fichiers
        trop = [d for d, n in par_dep.items() if n > deps[d].total]
        pire = max((deps[d].total - n) / deps[d].total for d, n in par_dep.items())
        orphelines = [c for c in par_code if c not in actuels and c not in passage and c not in ("06900", "97123", "97127")]
        sommes = [v for v in detail if None not in v.values() and len(v) == 9 and sum(v[x] for x in TRANCHES) != v[TOTAL]]
        ok = verifier(not trop and not orphelines and not sommes and pire < 0.005, f"{annee} : communes {trop} {orphelines} {len(sommes)} {pire}")
        communes.append(
            f"| {annee} | {fmt(len(par_code))} | {fmt(len(detail))} | {nc} | {fmt(somme_dep - somme_com)} "
            f"| {100 * pire:.2f} % | {ok} |"
        )
        blocs = [c for c, t in deps.items() if t.blocs > 1]
        remarques = []
        if blocs:
            remarques.append(f"départements {', '.join(blocs)} en plusieurs lignes par tranche (une par direction), à additionner")
        if not regs:
            remarques.append("pas de dossier régional")
        if any(not t.total_publie for t in regs.values()):
            remarques.append("ligne Total absente en Pays de la Loire")
        if monaco:
            remarques.append("Monaco publié avec les Alpes-Maritimes (06900)")
        if f.non_residents is None:
            remarques.append("non-résidents sans fichier de synthèse")
        tranches_nc = sum(x is None for v in detail for k, x in v.items() if k != TOTAL)
        audit.append(
            f"| {annee} | {len(deps)} | {len(regs)} | 8, identiques | {fmt(len(par_code))} | {fmt(len(detail))} | {fmt(tranches_nc)} | {' ; '.join(remarques) or '–'} |"
        )
        print(annee, "contrôlé")

    # Trois départements relus cellule par cellule
    main_ = []
    noms = json.loads((OUT / "meta.json").read_text())["departements"]
    for code in TEMOINS:
        for annee in (2015, 2017, 2024):
            for rang in (0, 4, 7):
                brut, ou = cellule_brute(code, annee, rang)
                site = servi["departements"][code][ANNEES.index(annee)][rang]
                ok = verifier(brut == site, f"Relecture {code} {annee} tranche {rang} : {brut} ≠ {site}")
                main_.append(f"| {noms[code]} | {annee} | {TRANCHES[rang]} | {ou} | {fmt(brut)} | {fmt(site)} | {ok} |")

    # Prix : la moyenne des douze mois servie par le site = la moyenne annuelle publiée par l'Insee
    prix, publies = json.loads((OUT / "prix.json").read_text()), indices_annuels()
    prix_doc = []
    for geo, serie in prix["ensemble"].items():
        compares = [(a, v, publies[geo, a]) for a, v in zip(prix["annees"], serie) if v is not None and (geo, a) in publies]
        ok = verifier(len(compares) >= 8 and all(abs(v - p) < 0.006 for _, v, p in compares), f"Prix {geo} : moyenne annuelle différente")
        prix_doc.append(f"| {'France' if geo == 'F' else noms[geo]} | {len(compares)} | {max(abs(v - p) for _, v, p in compares):.3f} | {ok} |")

    docs = ROOT / "docs"
    docs.mkdir(exist_ok=True)
    (docs / "audit-ircom.md").write_text("\n".join([
        "# Audit des fichiers IRCOM",
        "",
        "Fichier généré par `pipeline/controler.py`.",
        "",
        "**Années retenues : revenus 2015 à 2024.** Les revenus 2015 existent et suivent la même structure. "
        "Les huit tranches sont identiques sur toute la période, pour la France, les régions, les départements et les communes. Le fichier national découpe en plus la dernière tranche, au-delà de 100 000 €.",
        "",
        "| Revenus | Départements | Fichiers régionaux | Tranches | Communes | dont détaillées par tranche | Tranches n.c. | Écarts de structure |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        *audit, "",
    ]))
    (docs / "controles.md").write_text("\n".join([
        "# Contrôles des données",
        "",
        "Fichier généré par `pipeline/controler.py`, qui échoue au moindre écart inexpliqué.",
        "",
        "## National = départements + non-résidents",
        "",
        "La somme des tranches de chaque département est égale au total publié, pour les 101 départements et chaque année. Les foyers non résidents ne sont pas sur la carte.",
        "",
        "| Revenus | Total national publié | Somme des départements | Écart | Non-résidents publiés | |",
        "| --- | --- | --- | --- | --- | --- |",
        *totaux, "",
        "## Régions recalculées = régions publiées", "",
        "| Revenus | Comparaison | |", "| --- | --- | --- |", *regions, "",
        "## Communes", "",
        "L'écart entre communes et départements vient des communes dont le total lui-même est couvert par le secret (n.c.). "
        "Monaco (06900) est compté dans les Alpes-Maritimes par la DGFiP, environ 0,6 % du département ; Saint-Barthélemy et Saint-Martin le sont dans la Guadeloupe. Ces trois territoires entrent dans les totaux départementaux mais n'ont pas de contour sur la carte communale.", "",
        "| Revenus | Communes | Détaillées par tranche | Total n.c. | Foyers manquants | Écart maximal dans un département | |",
        "| --- | --- | --- | --- | --- | --- | --- |", *communes, "",
        "## Revenus moyens", "",
        "Revenu fiscal de référence total, en millions d'euros. Les revenus moyens des départements et des régions servis par le site sont recalculés depuis les fichiers publiés. Dans un département sans commune en n.c., la somme des communes retrouve le revenu du département à 5 000 € près ; ailleurs, le manque vient des communes masquées, parfois parce qu'un seul foyer y concentre l'essentiel des revenus.", "",
        "| Revenus | National publié | Somme des départements | Écart (non-résidents) | Revenu moyen par foyer, € | Revenus communaux manquants, pire département | Départements avec un montant de tranche n.c. | |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |", *revenus_doc, "",
        "## Indices de prix", "",
        "Moyenne des douze indices mensuels, comparée à la moyenne annuelle publiée par l'Insee quand elle existe.", "",
        "| Territoire | Années comparées | Écart maximal | |", "| --- | --- | --- | --- |", *prix_doc, "",
        "## Relecture cellule par cellule", "",
        "Valeurs lues directement dans les classeurs, sans passer par le parseur du pipeline.", "",
        "| Département | Revenus | Tranche | Cellules sources | Fichier | Site | |",
        "| --- | --- | --- | --- | --- | --- | --- |", *main_, "",
    ]))
    if erreurs:
        sys.exit("ÉCHEC\n" + "\n".join(erreurs))
    print("Tous les contrôles passent.")


if __name__ == "__main__":
    main()
