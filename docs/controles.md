# Contrôles des données

Fichier généré par `pipeline/controler.py`, qui échoue au moindre écart inexpliqué.

## National = départements + non-résidents

La somme des tranches de chaque département est égale au total publié, pour les 101 départements et chaque année. Les foyers non résidents ne sont pas sur la carte.

| Revenus | Total national publié | Somme des départements | Écart | Non-résidents publiés | |
| --- | --- | --- | --- | --- | --- |
| 2015 | 37 683 595 | 37 458 506 | 225 089 | pas de fichier B31 | ✓ |
| 2016 | 37 889 181 | 37 657 605 | 231 576 | pas de fichier B31 | ✓ |
| 2017 | 38 332 977 | 38 088 740 | 244 237 | 244 237 (fichier B31) | ✓ |
| 2018 | 38 549 926 | 38 294 946 | 254 980 | pas de fichier B31 | ✓ |
| 2019 | 39 331 689 | 39 070 677 | 261 012 | pas de fichier B31 | ✓ |
| 2020 | 39 887 586 | 39 623 359 | 264 227 | 264 227 (fichier B31) | ✓ |
| 2021 | 40 257 180 | 39 986 086 | 271 094 | 271 094 (fichier B31) | ✓ |
| 2022 | 40 748 793 | 40 473 924 | 274 869 | 274 869 (fichier B31) | ✓ |
| 2023 | 41 213 279 | 40 924 568 | 288 711 | 288 711 (fichier B31) | ✓ |
| 2024 | 41 635 259 | 41 337 236 | 298 023 | 298 023 (fichier B31) | ✓ |

## Régions recalculées = régions publiées

| Revenus | Comparaison | |
| --- | --- | --- |
| 2015 | 14 fichiers, 8 tranches identiques | ✓ |
| 2016 | 14 fichiers, 8 tranches identiques ; sans ligne Total : pays-de-loire | ✓ |
| 2017 | 14 fichiers, 8 tranches identiques | ✓ |
| 2018 | aucun fichier régional publié ; régions recalculées depuis les départements | – |
| 2019 | 14 fichiers, 8 tranches identiques | ✓ |
| 2020 | 14 fichiers, 8 tranches identiques | ✓ |
| 2021 | 14 fichiers, 8 tranches identiques | ✓ |
| 2022 | 14 fichiers, 8 tranches identiques | ✓ |
| 2023 | 14 fichiers, 8 tranches identiques | ✓ |
| 2024 | 14 fichiers, 8 tranches identiques | ✓ |

## Communes

L'écart entre communes et départements vient des communes dont le total lui-même est couvert par le secret (n.c.). Monaco (06900) est compté dans les Alpes-Maritimes par la DGFiP, environ 0,6 % du département ; Saint-Barthélemy et Saint-Martin le sont dans la Guadeloupe. Ces trois territoires entrent dans les totaux départementaux mais n'ont pas de contour sur la carte communale.

| Revenus | Communes | Détaillées par tranche | Total n.c. | Foyers manquants | Écart maximal dans un département | |
| --- | --- | --- | --- | --- | --- | --- |
| 2015 | 36 603 | 5 804 | 100 | 763 | 0.06 % | ✓ |
| 2016 | 35 554 | 5 688 | 105 | 855 | 0.07 % | ✓ |
| 2017 | 35 426 | 5 755 | 98 | 745 | 0.06 % | ✓ |
| 2018 | 35 267 | 5 816 | 98 | 750 | 0.06 % | ✓ |
| 2019 | 35 006 | 5 923 | 91 | 725 | 0.05 % | ✓ |
| 2020 | 35 006 | 5 978 | 98 | 842 | 0.05 % | ✓ |
| 2021 | 34 996 | 6 088 | 97 | 819 | 0.06 % | ✓ |
| 2022 | 34 983 | 6 166 | 89 | 733 | 0.04 % | ✓ |
| 2023 | 34 977 | 6 219 | 84 | 688 | 0.04 % | ✓ |
| 2024 | 34 944 | 6 263 | 86 | 737 | 0.04 % | ✓ |

## Revenus moyens

Revenu fiscal de référence total, en millions d'euros. Les revenus moyens des départements et des régions servis par le site sont recalculés depuis les fichiers publiés. Dans un département sans commune en n.c., la somme des communes retrouve le revenu du département à 5 000 € près ; ailleurs, le manque vient des communes masquées, parfois parce qu'un seul foyer y concentre l'essentiel des revenus.

| Revenus | National publié | Somme des départements | Écart (non-résidents) | Revenu moyen par foyer, € | Revenus communaux manquants, pire département | Départements avec un montant de tranche n.c. | |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2015 | 985 934 | 981 486 | 4 448 | 26 202 | 0.44 % | 0 | ✓ |
| 2016 | 1 001 926 | 997 670 | 4 257 | 26 493 | 1.15 % | 0 | ✓ |
| 2017 | 1 027 804 | 1 023 364 | 4 439 | 26 868 | 1.43 % | 0 | ✓ |
| 2018 | 1 070 901 | 1 065 534 | 5 366 | 27 824 | 1.30 % | 0 | ✓ |
| 2019 | 1 085 532 | 1 079 948 | 5 584 | 27 641 | 0.22 % | 0 | ✓ |
| 2020 | 1 104 768 | 1 099 516 | 5 252 | 27 749 | 1.83 % | 0 | ✓ |
| 2021 | 1 174 719 | 1 168 706 | 6 013 | 29 228 | 1.01 % | 0 | ✓ |
| 2022 | 1 233 443 | 1 227 261 | 6 182 | 30 322 | 0.66 % | 0 | ✓ |
| 2023 | 1 296 695 | 1 290 265 | 6 431 | 31 528 | 0.91 % | 0 | ✓ |
| 2024 | 1 375 059 | 1 367 900 | 7 159 | 33 091 | 1.03 % | 0 | ✓ |

## Indices de prix

Moyenne des douze indices mensuels, comparée à la moyenne annuelle publiée par l'Insee quand elle existe.

| Territoire | Années comparées | Écart maximal | |
| --- | --- | --- | --- |
| France | 13 | 0.005 | ✓ |
| Guadeloupe | 8 | 0.005 | ✓ |
| Martinique | 8 | 0.003 | ✓ |
| Guyane | 8 | 0.004 | ✓ |
| La Réunion | 8 | 0.004 | ✓ |

## Relecture cellule par cellule

Valeurs lues directement dans les classeurs, sans passer par le parseur du pipeline.

| Département | Revenus | Tranche | Cellules sources | Fichier | Site | |
| --- | --- | --- | --- | --- | --- | --- |
| Nord | 2015 | 0-10000 | 590.xls F8 | 374 165 | 374 165 | ✓ |
| Nord | 2015 | 20001-30000 | 590.xls F12 | 247 961 | 247 961 | ✓ |
| Nord | 2015 | 100001+ | 590.xls F15 | 20 828 | 20 828 | ✓ |
| Nord | 2017 | 0-10000 | 590.xls F8+F9 | 373 438 | 373 438 | ✓ |
| Nord | 2017 | 20001-30000 | 590.xls F16+F22 | 250 718 | 250 718 | ✓ |
| Nord | 2017 | 100001+ | 590.xls F27+F28 | 22 516 | 22 516 | ✓ |
| Nord | 2024 | 0-10000 | 590.xls F8 | 337 627 | 337 627 | ✓ |
| Nord | 2024 | 20001-30000 | 590.xls F12 | 310 588 | 310 588 | ✓ |
| Nord | 2024 | 100001+ | 590.xls F15 | 39 117 | 39 117 | ✓ |
| Paris | 2015 | 0-10000 | 750.xls F8 | 315 556 | 315 556 | ✓ |
| Paris | 2015 | 20001-30000 | 750.xls F12 | 254 298 | 254 298 | ✓ |
| Paris | 2015 | 100001+ | 750.xls F15 | 103 438 | 103 438 | ✓ |
| Paris | 2017 | 0-10000 | 750.xls F8+F9+F10+F11+F12 | 310 438 | 310 438 | ✓ |
| Paris | 2017 | 20001-30000 | 750.xls F33+F34+F35+F36+F37 | 254 782 | 254 782 | ✓ |
| Paris | 2017 | 100001+ | 750.xls F48+F49+F50+F51+F52 | 110 582 | 110 582 | ✓ |
| Paris | 2024 | 0-10000 | 750.xls F8 | 326 245 | 326 245 | ✓ |
| Paris | 2024 | 20001-30000 | 750.xls F12 | 239 472 | 239 472 | ✓ |
| Paris | 2024 | 100001+ | 750.xls F15 | 158 813 | 158 813 | ✓ |
| La Réunion | 2015 | 0-10000 | 974.xls F8 | 241 300 | 241 300 | ✓ |
| La Réunion | 2015 | 20001-30000 | 974.xls F12 | 52 633 | 52 633 | ✓ |
| La Réunion | 2015 | 100001+ | 974.xls F15 | 7 273 | 7 273 | ✓ |
| La Réunion | 2017 | 0-10000 | 974.xls F8 | 248 061 | 248 061 | ✓ |
| La Réunion | 2017 | 20001-30000 | 974.xls F12 | 54 740 | 54 740 | ✓ |
| La Réunion | 2017 | 100001+ | 974.xls F15 | 7 891 | 7 891 | ✓ |
| La Réunion | 2024 | 0-10000 | 974.xls F8 | 233 482 | 233 482 | ✓ |
| La Réunion | 2024 | 20001-30000 | 974.xls F12 | 76 057 | 76 057 | ✓ |
| La Réunion | 2024 | 100001+ | 974.xls F15 | 12 571 | 12 571 | ✓ |
