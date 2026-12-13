export type Couche = 'foyers' | 'prix' | 'vie' | 'salaires' | 'isf'
export type Niveau = 'departements' | 'regions' | 'communes'

export interface Etat {
  couche: Couche
  niveau: Niveau
  /** Tranche (foyers) ou indicateur (niveau de vie) affiché sur la carte. */
  mesure: number
  annee: number
  /** Année de départ en mode évolution, null pour une seule année. */
  depuis: number | null
  territoire: string | null
  compare: string | null
}

export const ANNEES: Record<Couche, (niveau: Niveau) => number[]> = {
  foyers: () => [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024],
  prix: () => [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024],
  vie: (n) => (n === 'communes' ? [2021, 2023] : [2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2023]),
  salaires: () => [2023, 2024],
  isf: () => [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025],
}

export const NB_MESURES: Record<Couche, number> = { foyers: 8, prix: 2, vie: 4, salaires: 1, isf: 1 }

/** Deux années d'une même couche sont comparables si aucune rupture de série ne les sépare. */
export function comparables(couche: Couche, a: number, b: number): boolean {
  if (couche === 'isf') return a < 2018 === b < 2018
  if (couche === 'vie') return a < 2023 === b < 2023
  return true
}

/** Années de départ possibles pour une évolution qui finit à `annee`. */
export function departsPossibles(couche: Couche, niveau: Niveau, annee: number): number[] {
  if (couche === 'isf') return []
  return ANNEES[couche](niveau).filter((a) => a < annee && comparables(couche, a, annee))
}

/** Ramène un état quelconque (lien partagé, changement de couche) à un état affichable. */
export function normaliser(e: Etat): Etat {
  const n = { ...e }
  if (n.couche === 'isf') n.niveau = 'communes'
  const annees = ANNEES[n.couche](n.niveau)
  if (!annees.includes(n.annee)) {
    n.annee = annees.reduce((m, a) => (Math.abs(a - n.annee) < Math.abs(m - n.annee) ? a : m))
  }
  if (n.mesure < 0 || n.mesure >= NB_MESURES[n.couche]) n.mesure = 0
  // les déciles de niveau de vie ne sont pas cartographiés à la commune
  if (n.couche === 'vie' && n.niveau === 'communes' && (n.mesure === 1 || n.mesure === 2)) n.mesure = 0
  if (n.depuis !== null) {
    const possibles = departsPossibles(n.couche, n.niveau, n.annee)
    if (!possibles.includes(n.depuis)) n.depuis = possibles[0] ?? null
  }
  if (n.compare === n.territoire) n.compare = null
  if (n.territoire === null) n.compare = null
  return n
}

export const DEFAUT: Etat = {
  couche: 'foyers',
  niveau: 'departements',
  mesure: 7,
  annee: 2024,
  depuis: null,
  territoire: null,
  compare: null,
}

const CODE = /^[0-9AB]{2,5}$/

export function versHash(e: Etat): string {
  const p = new URLSearchParams({ c: e.couche, n: e.niveau, m: String(e.mesure), a: String(e.annee) })
  if (e.depuis !== null) p.set('d', String(e.depuis))
  if (e.territoire) p.set('t', e.territoire)
  if (e.compare) p.set('v', e.compare)
  return '#' + p.toString()
}

export function depuisHash(hash: string): Etat {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const un = <T extends string>(cle: string, permis: readonly T[], defaut: T): T =>
    permis.find((x) => x === p.get(cle)) ?? defaut
  const nombre = (cle: string): number | null => {
    const v = p.get(cle)
    return v !== null && /^\d{1,4}$/.test(v) ? Number(v) : null
  }
  const code = (cle: string): string | null => {
    const v = p.get(cle)
    return v && CODE.test(v) ? v : null
  }
  return normaliser({
    couche: un('c', ['foyers', 'prix', 'vie', 'salaires', 'isf'] as const, DEFAUT.couche),
    niveau: un('n', ['departements', 'regions', 'communes'] as const, DEFAUT.niveau),
    mesure: nombre('m') ?? DEFAUT.mesure,
    annee: nombre('a') ?? DEFAUT.annee,
    depuis: nombre('d'),
    territoire: code('t'),
    compare: code('v'),
  })
}
