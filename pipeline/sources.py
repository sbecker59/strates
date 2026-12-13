"""Adresses des fichiers publics utilisés et rangement dans data/raw."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "public" / "data"
ANNEES = list(range(2015, 2025))

_GOUV = "https://static.data.gouv.fr/resources"
_IRCOM_A = f"{_GOUV}/limpot-sur-le-revenu-par-collectivite-territoriale-ircom"
_IRCOM_B = f"{_GOUV}/l-impot-sur-le-revenu-par-collectivite-territoriale"
_INSEE = "https://www.insee.fr/fr/statistiques/fichier"
_MELODI = "https://api.insee.fr/melodi/file"
_CONTOURS = "https://contours-administratifs.s3.rbx.io.cloud.ovh.net/2025/geojson"
_IFI = f"{_GOUV}/impot-de-solidarite-sur-la-fortune-impot-sur-la-fortune-immobiliere"
_IFI_CT = f"{_IFI}-par-collectivite-territoriale"
_IMPOTS = "https://www.impots.gouv.fr/portail/files/media/stats"

# chemin relatif à data/raw -> adresse. Les .zip sont extraits dans leur dossier.
FICHIERS: dict[str, str] = {
    "ircom/2015/src.zip": f"{_IRCOM_A}/20220106-100451/ircom-2016-revenus-2015.zip",
    "ircom/2016/src.zip": f"{_IRCOM_B}/20211227-171800/ircom-2017-revenus-2016.zip",
    "ircom/2017/src.zip": f"{_IRCOM_B}/20211227-171846/ircom-2018-revenus-2017.zip",
    "ircom/2018/src.zip": f"{_IRCOM_B}/20211227-171921/ircom-2019-revenus-2018.zip",
    "ircom/2019/src.zip": f"{_IRCOM_B}/20211227-172005/ircom-2020-revenus-2019.zip",
    "ircom/2020/src.zip": f"{_IRCOM_A}/20220621-110528/ircom-2021-revenus-2020.zip",
    "ircom/2021/src.zip": f"{_IRCOM_A}/20230608-145433/ircom-2022-revenus-2021.zip",
    "ircom/2022/src.zip": f"{_IRCOM_A}/20240610-082154/ircom-2023-revenus-2022.zip",
    "ircom/2023/src.zip": f"{_IRCOM_A}/20250919-135242/ircom-2024-revenus-2023.zip",
    "ircom/2024/src.zip": f"{_IRCOM_A}/20260526-131537/ircom-2025-revenus-2024.zip",
    "contours/communes-100m.geojson.gz": f"{_CONTOURS}/communes-100m.geojson.gz",
    "contours/departements-100m.geojson.gz": f"{_CONTOURS}/departements-100m.geojson.gz",
    "contours/departements-1000m.geojson.gz": f"{_CONTOURS}/departements-1000m.geojson.gz",
    "contours/regions-1000m.geojson.gz": f"{_CONTOURS}/regions-1000m.geojson.gz",
    "insee/v_mvt_commune_2025.csv": f"{_INSEE}/8377162/v_mvt_commune_2025.csv",
    "insee/v_commune_2025.csv": f"{_INSEE}/8377162/v_commune_2025.csv",
    "insee/filo2012/src.zip": f"{_INSEE}/1895078/revenu-pauvrete-menage-2012.zip",
    "insee/filo2013/src.zip": f"{_INSEE}/2388572/filo-revenu-pauvrete-menage-2013.zip",
    "insee/filo2014/src.zip": f"{_INSEE}/3126151/indic-struct-distrib-revenu-2014-SUPRA.zip",
    "insee/filo2015/src.zip": f"{_INSEE}/3560121/filo-revenu-pauvrete-menage-2015.zip",
    "insee/filo2016/src.zip": f"{_INSEE}/4190006/indic-struct-distrib-revenu-2016-SUPRA.zip",
    "insee/filo2017/src.zip": f"{_INSEE}/4507225/base-filosofi-2017_CSV.zip",
    "insee/filo2018/src.zip": f"{_INSEE}/5009236/base-cc-filosofi-2018_CSV_geo2021.zip",
    "insee/filo2019/src.zip": f"{_INSEE}/6036907/indic-struct-distrib-revenu-2019-SUPRA_csv.zip",
    "insee/filo2020/src.zip": f"{_INSEE}/6692392/base-cc-filosofi-2020_CSV.zip",
    "insee/filo2021/src.zip": f"{_INSEE}/7756729/base-cc-filosofi-2021-geo2025_csv.zip",
    "insee/filo2023/src.zip": f"{_MELODI}/DS_FILOSOFI_CC/DS_FILOSOFI_CC_2023_CSV_FR",
    "insee/salaires/src.zip": f"{_MELODI}/DS_BTS_SAL_EQTP_SEX_AGE/DS_BTS_SAL_EQTP_SEX_AGE_2024_CSV_FR",
    "insee/prix/src.zip": f"{_MELODI}/DS_IPC_PRINC/DS_IPC_PRINC_CSV_FR",
    "insee/patrimoine/series_FHM.xlsx": f"{_INSEE}/8736844/hvp_series_longues_FHM.xlsx",
    "ifi/isf2015.xls": f"{_IMPOTS}/isf2015_fd_8010.xls",
    "ifi/isf2016.xlsx": f"{_IMPOTS}/isfcom2016.xlsx",
    "ifi/isf2017.xlsx": f"{_IMPOTS}/isfcom2017.xlsx",
    "ifi/ifi2018.xlsx": f"{_IMPOTS}/ificom2018.xlsx",
    "ifi/ifi2019.xls": f"{_IFI}/20201218-102100/ificom-2019.xls",
    "ifi/ifi2020.xlsx": f"{_IFI}/20210623-091433/ificom2020.xlsx",
    "ifi/ifi2021.xlsx": f"{_IFI}/20220621-104658/ificom-2021.xlsx",
    "ifi/ifi2022.xlsx": f"{_IFI_CT}/20230425-174501/ificom-2022.xlsx",
    "ifi/ifi2023.xlsx": f"{_IFI_CT}/20240503-124218/ificom2023.xlsx",
    "ifi/ifi2024.xlsx": f"{_IFI_CT}/20250415-081200/ificom2024.xlsx",
    "ifi/ifi2025.xlsx": f"{_IFI_CT}/20260414-080108/ificom2025.xlsx",
}
