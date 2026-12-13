"""Fonds de carte : outre-mer rapproché de la métropole, puis tuiles communales."""

from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path

from sources import OUT, RAW, ROOT

CONTOURS = RAW / "contours"
TRAVAIL = ROOT / "data" / "travail"

# département : (emprise lon/lat d'origine, centre lon/lat du cartouche, hauteur en degrés Mercator)
CARTOUCHES = {
    "971": ((-61.82, 15.82, -60.99, 16.53), (-8.3, 50.1), 1.9),
    "972": ((-61.24, 14.38, -60.80, 14.89), (-8.3, 48.25), 1.9),
    "973": ((-54.61, 2.11, -51.61, 5.76), (-8.3, 46.25), 2.1),
    "974": ((55.21, -21.39, 55.84, -20.87), (-8.3, 44.2), 1.9),
    "976": ((45.01, -13.01, 45.31, -12.63), (-8.3, 42.2), 1.9),
}


def _y(lat: float) -> float:
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


def _lat(y: float) -> float:
    return math.degrees(2 * math.atan(math.exp(math.radians(y))) - math.pi / 2)


def deplacer(departement: str, lon: float, lat: float) -> tuple[float, float]:
    """Translation et changement d'échelle en Mercator : la forme est conservée."""
    if departement not in CARTOUCHES:
        return lon, lat
    (o, s, e, n), (clon, clat), hauteur = CARTOUCHES[departement]
    k = min(hauteur / (_y(n) - _y(s)), 2.3 / (e - o))
    return (
        clon + (lon - (o + e) / 2) * k,
        _lat(_y(clat) + (_y(lat) - (_y(s) + _y(n)) / 2) * k),
    )


def _coords(c, dep: str, precision: int):
    if isinstance(c[0], (int, float)):
        x, y = deplacer(dep, c[0], c[1])
        return [round(x, precision), round(y, precision)]
    return [_coords(p, dep, precision) for p in c]


def lire(nom: str) -> list[dict]:
    return json.loads((CONTOURS / nom).read_text())["features"]


def _feature(f: dict, dep: str, props: dict, precision: int = 4) -> dict:
    g = f["geometry"]
    return {
        "type": "Feature",
        "properties": props,
        "geometry": {"type": g["type"], "coordinates": _coords(g["coordinates"], dep, precision)},
    }


def _ecrire(path: Path, features: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":"))
    )


def fonds_generaux(departements: set[str]) -> dict[str, dict[str, str]]:
    """Écrit departements.geojson et regions.geojson ; renvoie {niveau: {code: nom}}."""
    fins = {f["properties"]["code"]: f for f in lire("departements-100m.geojson")}
    deps = []
    for f in lire("departements-1000m.geojson"):
        p = f["properties"]
        if p["code"] not in departements:
            continue
        source = fins[p["code"]] if p["code"] in CARTOUCHES else f
        deps.append(_feature(source, p["code"], {"code": p["code"], "nom": p["nom"], "region": p["region"]}))
    _ecrire(OUT / "geo" / "departements.geojson", deps)

    noms_regions = {f["properties"]["code"]: f["properties"]["nom"] for f in lire("regions-1000m.geojson")}
    outre_mer = {f["properties"]["region"]: f for f in deps if f["properties"]["code"] in CARTOUCHES}
    regions = []
    for f in lire("regions-1000m.geojson"):
        code = f["properties"]["code"]
        props = {"code": code, "nom": noms_regions[code]}
        if code in outre_mer:
            regions.append({**outre_mer[code], "properties": props})
        elif any(d["properties"]["region"] == code for d in deps):
            regions.append(_feature(f, "", props))
    _ecrire(OUT / "geo" / "regions.geojson", regions)
    return {
        "departements": {f["properties"]["code"]: f["properties"]["nom"] for f in deps},
        "regions": {f["properties"]["code"]: f["properties"]["nom"] for f in regions},
        "region_de": {f["properties"]["code"]: f["properties"]["region"] for f in deps},
    }


def centre(geometry: dict) -> tuple[float, float]:
    """Centroïde du plus grand polygone."""
    polys = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    meilleur, aire_max = (0.0, 0.0), -1.0
    for poly in polys:
        a = cx = cy = 0.0
        for (x0, y0), (x1, y1) in zip(poly[0], poly[0][1:]):
            t = x0 * y1 - x1 * y0
            a, cx, cy = a + t, cx + (x0 + x1) * t, cy + (y0 + y1) * t
        if abs(a) > aire_max and a:
            aire_max, meilleur = abs(a), (cx / (3 * a), cy / (3 * a))
    return round(meilleur[0], 4), round(meilleur[1], 4)


def communes(departements: set[str]) -> dict[str, dict]:
    """Prépare les communes (arrondissements pour Paris, Lyon, Marseille) et leurs tuiles PMTiles."""
    infos, features = {}, []
    for f in lire("communes-100m.geojson"):
        p = f["properties"]
        dep = p["departement"]
        if dep not in departements:
            continue
        g = _feature(f, dep, {"code": p["code"], "nom": p["nom"]}, 5)
        infos[p["code"]] = {"nom": p["nom"], "dep": dep, "centre": centre(g["geometry"]), "ville": bool(p.get("plm"))}
        if not p.get("plm"):
            features.append(g)
    _ecrire(TRAVAIL / "communes.geojson", features)
    limites = [
        _feature(f, f["properties"]["code"], {"code": f["properties"]["code"]}, 5)
        for f in lire("departements-100m.geojson")
        if f["properties"]["code"] in departements
    ]
    _ecrire(TRAVAIL / "limites.geojson", limites)
    sortie = OUT / "geo" / "communes.pmtiles"
    subprocess.run(
        [
            "tippecanoe", "-o", str(sortie), "--force", "--quiet",
            "--minimum-zoom=4", "--maximum-zoom=10",
            "--no-feature-limit", "--no-tile-size-limit", "--no-tiny-polygon-reduction",
            "--detect-shared-borders", "--simplification=6", "--simplify-only-low-zooms", "--buffer=2",
            "--attribution=", "--name=communes",
            "-L", f"communes:{TRAVAIL / 'communes.geojson'}",
            "-L", f"limites:{TRAVAIL / 'limites.geojson'}",
        ],
        check=True,
    )
    return infos
