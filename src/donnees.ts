import { ANNEES, type Etat, type Niveau } from './etat'

/** [foyers des 8 tranches, total] ; null = n.c. (secret statistique). */
export type Detail = (number | null)[]
/** Détail par tranche, ou total seul, ou null quand même le total est n.c. */
export type Foyers = Detail | number | null
/** null = n.c. ; undefined = la source ne publie rien pour ce territoire. */
export type Valeur = number | null | undefined

type ParCode<T> = Record<string, T>
type Haut<T> = { annees: number[]; departements: ParCode<Record<string, T>>; regions: ParCode<Record<string, T>>; france: Record<string, T> }

export interface Meta {
  departements: ParCode<string>
  regions: ParCode<string>
  region_de: ParCode<string>
  cartouches: ParCode<{ centre: [number, number]; nom: string }>
  paliers: Record<'foyers' | 'prix' | 'vie' | 'salaires', Record<Niveau, number[][]>>
}
export interface Commune {
  code: string
  nom: string
  dep: string
  centre: [number, number]
  /** Anciennes communes absorbées depuis 2015. */
  absorbees: string[]
}
export interface Ville {
  nom: string
  dep: string
  centre: [number, number]
  /** année → [redevables, patrimoine moyen, impôt moyen] */
  valeurs: Record<string, [number, number, number]>
}
/** Indices annuels des prix à la consommation. Clés d'`ensemble` : F (France), 971 à 974. */
export interface Prix {
  annees: number[]
  ensemble: Record<string, (number | null)[]>
  postes: Record<string, number[]>
}
export interface Patrimoine {
  annees: number[]
  brut: Record<string, number[]>
  net: Record<string, number[]>
  moyenne: { brut: number[]; net: number[] }
}

export const TRANCHES = [
  'Jusqu’à 10 000 €',
  '10 001 à 12 000 €',
  '12 001 à 15 000 €',
  '15 001 à 20 000 €',
  '20 001 à 30 000 €',
  '30 001 à 50 000 €',
  '50 001 à 100 000 €',
  'Plus de 100 000 €',
].map((s) => s.replace(/ (?=\d{3}|€)/g, '\u00a0'))

export const VIE = ['Niveau de vie médian', '1er décile (les 10 % les plus modestes)', '9e décile (les 10 % les plus aisés)', 'Taux de pauvreté']

export const REVENU = ['Revenu moyen par foyer, en euros de 2024', 'Revenu moyen par foyer, en euros courants'].map((s) => s.replace(/ (?=2024)/, '\u00a0'))
/** Année dont les euros servent de référence. */
export const ANNEE_REFERENCE = 2024

/** Hausse des prix entre deux années, en %. */
export function haussePrix(prix: Prix, cle: string, de: number, a: number): number {
  const serie = prix.ensemble[cle]!
  return 100 * (serie[prix.annees.indexOf(a)]! / serie[prix.annees.indexOf(de)]! - 1)
}

/** Convertit un montant d'une année en euros de l'année de référence. */
export function enEurosConstants(montant: number, prix: Prix, cle: string, annee: number): number {
  return montant * (1 + haussePrix(prix, cle, annee, ANNEE_REFERENCE) / 100)
}

const cache = new Map<string, Promise<unknown>>()
function json<T>(nom: string): Promise<T> {
  let p = cache.get(nom) as Promise<T> | undefined
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${nom}`).then((r) => {
      if (!r.ok) throw new Error(`${nom} : ${r.status}`)
      return r.json() as Promise<T>
    })
    // un échec réseau ne doit pas rester en cache
    p.catch(() => cache.delete(nom))
    cache.set(nom, p)
  }
  return p
}

/** Ajoute le total aux huit tranches d'un département ou d'une région. */
export function avecTotal(tranches: number[]): Detail {
  return [...tranches, tranches.reduce((a, b) => a + b, 0)]
}

/** Part (en %) des foyers dans une tranche. Un « n.c. » reste null : il n'est jamais lu comme zéro. */
export function part(foyers: Foyers | undefined, tranche: number): Valeur {
  if (foyers === null) return null
  if (foyers === undefined || typeof foyers === 'number') return undefined
  const n = foyers[tranche]
  const total = foyers[8]
  return n == null || !total ? null : (100 * n) / total
}

export class Donnees {
  meta!: Meta
  france!: Detail[]
  prix!: Prix
  revenusFrance: number[] = []
  isf: ParCode<Ville> = {}
  communes = new Map<string, Commune>()
  private hauts!: Record<'departements' | 'regions', ParCode<Detail[]>>
  private annees!: number[]
  private parAnnee = new Map<number, ParCode<Foyers>>()
  private revenus?: { departements: ParCode<number[]>; regions: ParCode<number[]>; france: number[] }
  private revenusCom?: ParCode<(number | null)[]>
  private vie?: Haut<(number | null)[]>
  private salaires?: Haut<number>
  private vieCom?: ParCode<(number | null)[]>
  private salairesCom?: ParCode<(number | null)[]>

  async initialiser(): Promise<void> {
    const [meta, f, prix] = await Promise.all([
      json<Meta>('meta.json'),
      json<{ annees: number[]; departements: ParCode<number[][]>; regions: ParCode<number[][]>; france: number[][] }>('foyers.json'),
      json<Prix>('prix.json'),
    ])
    const totaliser = (o: ParCode<number[][]>) =>
      Object.fromEntries(Object.entries(o).map(([c, v]) => [c, v.map(avecTotal)]))
    this.meta = meta
    this.prix = prix
    this.annees = f.annees
    this.france = f.france.map(avecTotal)
    this.hauts = { departements: totaliser(f.departements), regions: totaliser(f.regions) }
  }

  async chargerCommunes(): Promise<void> {
    if (this.communes.size) return
    const lignes = await json<[string, string, string, number, number, string[]?][]>('communes/index.json')
    for (const [code, nom, dep, x, y, absorbees] of lignes) {
      this.communes.set(code, { code, nom, dep, centre: [x, y], absorbees: absorbees ?? [] })
    }
  }

  /** Charge tout ce qu'il faut pour afficher l'état. */
  async preparer(e: Etat): Promise<void> {
    const t: Promise<unknown>[] = []
    const com = e.niveau === 'communes'
    if (com) t.push(this.chargerCommunes())
    if (e.couche === 'foyers' && com) {
      for (const a of [e.annee, e.depuis]) {
        if (a !== null && !this.parAnnee.has(a)) {
          t.push(json<ParCode<Foyers>>(`communes/${a}.json`).then((d) => this.parAnnee.set(a, d)))
        }
      }
    }
    if (e.couche === 'prix') {
      t.push(this.chargerRevenus())
      if (com) t.push(json<{ valeurs: ParCode<(number | null)[]> }>('communes/revenus.json').then((d) => (this.revenusCom = d.valeurs)))
    }
    if (e.couche === 'vie') {
      t.push(json<Haut<(number | null)[]>>('niveau-de-vie.json').then((d) => (this.vie = d)))
      if (com) t.push(json<{ valeurs: ParCode<(number | null)[]> }>('communes/niveau-de-vie.json').then((d) => (this.vieCom = d.valeurs)))
    }
    if (e.couche === 'salaires') {
      t.push(json<Haut<number>>('salaires.json').then((d) => (this.salaires = d)))
      if (com) t.push(json<{ valeurs: ParCode<(number | null)[]> }>('communes/salaires.json').then((d) => (this.salairesCom = d.valeurs)))
    }
    if (e.couche === 'isf') t.push(json<{ villes: ParCode<Ville> }>('isf-ifi.json').then((d) => (this.isf = d.villes)))
    await Promise.all(t)
  }

  async chargerRevenus(): Promise<void> {
    this.revenus = await json('revenus.json')
    this.revenusFrance = this.revenus!.france
  }

  /** Indice de prix à appliquer : celui du département d'outre-mer s'il existe, sinon celui de la France. */
  cleIndice(code: string, niveau: Niveau): string {
    const dep = niveau === 'departements' ? code
      : niveau === 'communes' ? this.communes.get(code)?.dep
      : Object.keys(this.prix.ensemble).find((d) => this.meta.region_de[d] === code)
    return dep && dep in this.prix.ensemble ? dep : 'F'
  }

  /** Revenu fiscal de référence moyen par foyer, en euros courants. */
  revenu(code: string, niveau: Niveau, annee: number): Valeur {
    return (niveau === 'communes' ? this.revenusCom : this.revenus?.[niveau])?.[code]?.[this.annees.indexOf(annee)]
  }

  patrimoine(): Promise<Patrimoine> {
    return json('patrimoine.json')
  }

  nom(code: string, niveau: Niveau): string {
    if (niveau === 'communes') return this.communes.get(code)?.nom ?? this.isf[code]?.nom ?? code
    return this.meta[niveau][code] ?? code
  }

  existe(code: string, niveau: Niveau): boolean {
    return niveau === 'communes' ? this.communes.has(code) || code in this.isf : code in this.meta[niveau]
  }

  codes(niveau: Niveau): string[] {
    return niveau === 'communes' ? [...this.communes.keys()] : Object.keys(this.meta[niveau])
  }

  foyers(code: string, niveau: Niveau, annee: number): Foyers | undefined {
    if (niveau === 'communes') return this.parAnnee.get(annee)?.[code]
    return this.hauts[niveau][code]?.[this.annees.indexOf(annee)]
  }

  foyersFrance(annee: number): Detail {
    return this.france[this.annees.indexOf(annee)]!
  }

  /** Dix années de foyers d'un territoire. */
  async serieFoyers(code: string, niveau: Niveau): Promise<(Foyers | undefined)[]> {
    if (niveau !== 'communes') return this.hauts[niveau][code] ?? []
    const dep = this.communes.get(code)?.dep
    if (!dep) return []
    const serie = (await json<ParCode<Record<string, Foyers>>>(`communes/series/${dep}.json`))[code]
    return this.annees.map((a) => serie?.[a])
  }

  /** Valeur cartographiée d'un territoire une année donnée (hors ISF/IFI). */
  valeur(e: Etat, code: string, annee: number): Valeur {
    if (e.couche === 'foyers') return part(this.foyers(code, e.niveau, annee), e.mesure)
    if (e.couche === 'isf') return undefined
    if (e.couche === 'prix') {
      const v = this.revenu(code, e.niveau, annee)
      return v == null || e.mesure === 1 ? v : enEurosConstants(v, this.prix, this.cleIndice(code, e.niveau), annee)
    }
    if (e.niveau === 'communes') {
      if (e.couche === 'vie') return this.vieCom?.[code]?.[(annee === 2021 ? 0 : 2) + (e.mesure === 3 ? 1 : 0)] ?? null
      return this.salairesCom?.[code]?.[annee - 2023] ?? null
    }
    if (e.couche === 'vie') return this.vie?.[e.niveau][code]?.[annee]?.[e.mesure]
    return this.salaires?.[e.niveau][code]?.[annee]
  }

  valeurFrance(e: Etat, annee: number): Valeur {
    if (e.couche === 'foyers') return part(this.foyersFrance(annee), e.mesure)
    if (e.couche === 'prix') {
      const v = this.revenus?.france[this.annees.indexOf(annee)]
      return v === undefined || e.mesure === 1 ? v : enEurosConstants(v, this.prix, 'F', annee)
    }
    if (e.couche === 'vie') return this.vie?.france[annee]?.[e.mesure]
    if (e.couche === 'salaires') return this.salaires?.france[annee]
    return undefined
  }

  /** Série complète de l'indicateur affiché, pour la fiche. */
  async serie(e: Etat, code: string): Promise<{ annee: number; valeur: Valeur }[]> {
    if (e.couche === 'foyers') {
      const s = await this.serieFoyers(code, e.niveau)
      return this.annees.map((annee, i) => ({ annee, valeur: part(s[i], e.mesure) }))
    }
    return ANNEES[e.couche](e.niveau).map((annee) => ({ annee, valeur: this.valeur(e, code, annee) }))
  }

  /** Écart entre deux années : points de % pour les parts, % pour les montants. */
  evolution(e: Etat, code: string): Valeur {
    const b = this.valeur(e, code, e.annee)
    const a = this.valeur(e, code, e.depuis!)
    if (a == null || b == null) return a === null || b === null ? null : undefined
    return enPoints(e) ? b - a : (100 * (b - a)) / a
  }
}

/** Indicateurs déjà exprimés en % : leur évolution se lit en points. */
export function enPoints(e: Etat): boolean {
  return e.couche === 'foyers' || (e.couche === 'vie' && e.mesure === 3)
}

/** Classe (0…n) d'une valeur parmi des bornes croissantes. */
export function classe(v: number, bornes: number[]): number {
  let k = 0
  while (k < bornes.length && v >= bornes[k]!) k++
  return k
}

export interface EchelleEvolution {
  bornes: number[]
  /** Presque tous les territoires évoluent dans le même sens : une seule teinte suffit. */
  sens: 'hausse' | 'baisse' | 'mixte'
}

const PAS = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10]

/**
 * Classes d'évolution : quantiles si tout va dans le même sens, sinon bornes symétriques autour de zéro.
 * `centree` impose zéro au milieu, quand le signe est l'information principale (revenus face aux prix) ;
 * `queue` est la part des territoires laissée de chaque côté dans les classes extrêmes.
 */
export function echelleEvolution(valeurs: number[], centree = false, queue = 0.05): EchelleEvolution {
  const v = valeurs.toSorted((a, b) => a - b)
  const q = (p: number) => v[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0
  const arrondir = (x: number, pas: number) => Number((Math.round(x / pas) * pas).toFixed(2))
  const sens = centree ? 'mixte' : q(0.02) >= 0 ? 'hausse' : q(0.98) <= 0 ? 'baisse' : 'mixte'
  if (sens !== 'mixte') {
    const pas = PAS.findLast((p) => p <= (q(0.95) - q(0.1)) / 8) ?? PAS[0]!
    const bornes = [0.1, 0.3, 0.55, 0.8, 0.95].map((p) => arrondir(q(p), pas)).filter((b) => b !== 0)
    return { sens, bornes: [...new Set(bornes)] }
  }
  const u = Math.max(Math.abs(q(queue)), Math.abs(q(1 - queue))) / 5
  const pas = PAS.find((p) => p >= u) ?? 10
  return { sens, bornes: [-5, -3, -1, 1, 3, 5].map((k) => Number((k * pas).toFixed(2))) }
}

const entier = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
/** L'espace fine insécable d'Intl disparaît presque dans Archivo : on la remplace. */
const espacer = (s: string) => s.replace(/\u202f/g, '\u00a0')
const un = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const libre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const signe = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' })

export const fmt = {
  entier: (v: number) => espacer(entier.format(v)),
  pourcent: (v: number) => espacer(`${un.format(v)} %`),
  euros: (v: number) => espacer(`${entier.format(v)} €`),
  borne: (v: number) => espacer(libre.format(v)),
  indice: (v: number) => espacer(un.format(v)),
  hausse: (v: number) => espacer(`${signe.format(v)} %`),
  ecart: (v: number, points: boolean) => `${signe.format(v)} ${points ? 'pt' : '%'}`,
}

export function formater(e: Etat, v: Valeur): string {
  if (v === undefined) return 'non publié'
  if (v === null) return 'n.c.'
  return enPoints(e) ? fmt.pourcent(v) : fmt.euros(v)
}
