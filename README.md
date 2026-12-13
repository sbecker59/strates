# Strates

Carte interactive des revenus en France : combien de foyers fiscaux dans chaque tranche de revenu, par région, département et commune, de 2015 à 2024. Couches complémentaires : revenus comparés à l'inflation, niveau de vie, salaires, ISF et IFI, patrimoine national.

Site entièrement statique : Vite, TypeScript, MapLibre GL JS, Observable Plot et PMTiles.

## Lancer le site

Les données préparées sont dans `public/data`. Node 26 et pnpm suffisent.

    pnpm install
    pnpm dev

`pnpm test` lance les tests, `pnpm build` produit le site dans `dist/`.

## Refaire les données

Il faut [uv](https://docs.astral.sh/uv/). La commande télécharge environ 400 Mo de sources dans `data/raw`, construit `public/data`, puis lance les contrôles.

    pnpm donnees

| Script | Rôle |
| --- | --- |
| `pipeline/sources.py` | Adresses de tous les fichiers sources |
| `pipeline/telecharger.py` | Téléchargement et extraction |
| `pipeline/ircom.py` | Lecture des classeurs IRCOM |
| `pipeline/communes.py` | Fusions de communes |
| `pipeline/couches.py` | Filosofi, salaires, indices de prix, ISF/IFI, patrimoine |
| `pipeline/geo.py` | Fonds de carte, outre-mer, tuiles communales |
| `pipeline/construire.py` | Assemblage de `public/data` |
| `pipeline/controler.py` | Contrôles ; écrit `docs/audit-ircom.md` et `docs/controles.md` |

Pour ajouter une année : compléter `pipeline/sources.py` (adresse et `ANNEES`) et `ANNEES` dans `src/etat.ts`, puis `annees` dans `prix()` (`pipeline/couches.py`) et `ANNEE_REFERENCE` dans `src/donnees.ts`. Les textes qui citent « euros de 2024 » sont à relire.

## Publier

Le workflow `.github/workflows/pages.yml` publie le site à chaque envoi sur `main`. Dans les réglages du dépôt, choisir « GitHub Actions » comme source de GitHub Pages.

## Sources et licences

Le code est sous [licence MIT](LICENSE). Les données de `public/data` n'en font pas partie et gardent les conditions de leurs sources :

- `public/data/geo` : dérivé des [contours administratifs](https://www.data.gouv.fr/datasets/contours-administratifs) (IGN, contributeurs OpenStreetMap), sous licence [ODbL](https://opendatacommons.org/licenses/odbl/) ;
- IRCOM, ISF et IFI : DGFiP, Licence Ouverte ;
- Filosofi, salaires, indice des prix et patrimoine : Insee, réutilisation selon les conditions de l'Insee, avec mention de la source.

Le détail des sources est dans la page « Sources et méthode » du site (`methode.html`).
