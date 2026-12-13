"""Télécharge et extrait les sources. Un fichier déjà présent n'est pas repris."""

import gzip
import shutil
import urllib.request
import zipfile
from pathlib import Path

from sources import FICHIERS, RAW


def extraire(archive: Path, dossier: Path) -> None:
    """Extrait une archive et celles qu'elle contient (zipfile neutralise les chemins « .. »)."""
    with zipfile.ZipFile(archive) as z:
        z.extractall(dossier)
    for interne in list(dossier.rglob("*.zip")):
        if interne != archive:
            extraire(interne, interne.with_name(interne.stem + "_z"))
            interne.unlink()


def main() -> None:
    for relatif, url in FICHIERS.items():
        cible = RAW / relatif
        if cible.exists():
            continue
        print("→", relatif)
        cible.parent.mkdir(parents=True, exist_ok=True)
        partiel = cible.with_name(cible.name + ".part")
        requete = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(requete, timeout=180) as r, partiel.open("wb") as f:
            shutil.copyfileobj(r, f)
        if cible.suffix == ".zip":
            extraire(partiel, cible.parent / "x")
        elif cible.suffix == ".gz":
            with gzip.open(partiel) as g, cible.with_suffix("").open("wb") as f:
                shutil.copyfileobj(g, f)
        partiel.rename(cible)
    print("Sources prêtes dans", RAW)


if __name__ == "__main__":
    main()
