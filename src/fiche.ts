import { type Detail, type Donnees, enPoints, fmt, formater, part, TRANCHES, type Valeur, VIE, type Ville } from './donnees'
import type { Etat } from './etat'
import { barres, courbes, type Serie } from './graphes'

type Enfant = Node | string | null | false
export function h(nom: string, props: Record<string, string> = {}, ...enfants: Enfant[]): HTMLElement {
  const el = document.createElement(nom)
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v)
  el.append(...enfants.filter((e): e is Node | string => e !== null && e !== false))
  return el
}

export interface ActionsFiche {
  fermer: () => void
  comparer: () => void
  retirerComparaison: () => void
  enComparaison: boolean
}

function tableau(entetes: string[], lignes: string[][], legende: string): HTMLElement {
  return h('div', { class: 'defile' },
    h('table', {},
      h('caption', { class: 'invisible' }, legende),
      h('thead', {}, h('tr', {}, ...entetes.map((e) => h('th', { scope: 'col' }, e)))),
      h('tbody', {}, ...lignes.map((l) => h('tr', {}, ...l.map((c, i) => (i === 0 ? h('th', { scope: 'row' }, c) : h('td', {}, c))))))))
}

function situer(d: Donnees, e: Etat, code: string): string {
  const { meta } = d
  if (e.niveau === 'regions') return 'Région'
  if (e.niveau === 'departements') return `Département ${code}, ${meta.regions[meta.region_de[code] ?? ''] ?? ''}`
  const dep = d.communes.get(code)?.dep ?? d.isf[code]?.dep ?? ''
  return `Commune ${code}, ${meta.departements[dep] ?? ''}`
}

function legende(series: { nom: string; role: string }[], repere = false): HTMLElement {
  return h('ul', { class: 'legende-graphe' },
    ...series.map((s) => h('li', { class: `cle-${s.role}` }, s.nom)),
    repere && h('li', { class: 'cle-repere' }, 'France'))
}

function accueil(): HTMLElement {
  return h('div', { class: 'vide' },
    h('h2', {}, 'Choisissez un territoire'),
    h('p', {}, 'Cliquez sur la carte ou utilisez la recherche pour ouvrir sa fiche : répartition par tranche, évolution et comparaison avec un autre territoire.'))
}

async function ficheFoyers(d: Donnees, e: Etat, codes: string[]): Promise<HTMLElement[]> {
  const sortie: HTMLElement[] = []
  const france = d.foyersFrance(e.annee)
  const brut = codes.map((c) => d.foyers(c, e.niveau, e.annee))
  const noms = codes.map((c) => d.nom(c, e.niveau))
  const detail = brut.map((b) => (Array.isArray(b) ? (b as Detail) : null))

  const premier = brut[0]
  const total = Array.isArray(premier) ? premier[8] : premier
  sortie.push(h('p', { class: 'chiffre' },
    h('strong', {}, total == null ? 'n.c.' : fmt.entier(total)),
    ` foyers fiscaux, revenus ${e.annee}`))

  const com = d.communes.get(codes[0]!)
  if (e.niveau === 'communes' && com?.absorbees.length) {
    const n = com.absorbees.length
    const liste = com.absorbees.slice(0, 6).join(', ') + (n > 6 ? ` et ${n - 6} autres` : '')
    sortie.push(h('p', { class: 'note' }, `Commune issue d’une fusion : les années antérieures additionnent les anciennes communes (avec ${liste}).`))
  }
  codes.forEach((_, i) => {
    if (detail[i]) return
    sortie.push(h('p', { class: 'note' },
      brut[i] === undefined
        ? `${noms[i]} : aucune donnée publiée pour ${e.annee}.`
        : `${noms[i]} : la DGFiP ne publie pas le détail par tranche de cette commune${brut[i] === null ? ', et son total est couvert par le secret statistique' : ', trop peu peuplée'}.`))
  })

  const series = codes
    .map((_, i) => ({ nom: noms[i]!, role: i === 0 ? ('choix' as const) : ('compare' as const), detail: detail[i] }))
    .filter((s) => s.detail)
    .map((s) => ({ ...s, parts: TRANCHES.map((_, k) => part(s.detail!, k)) }))
  if (series.length) {
    sortie.push(
      h('h3', {}, `Répartition par tranche en ${e.annee}`),
      legende(series, true),
      barres(TRANCHES, series, TRANCHES.map((_, k) => part(france, k)), `Part des foyers par tranche de revenu, ${series.map((s) => s.nom).join(' et ')}, comparée à la France`),
      h('details', {},
        h('summary', {}, 'Nombre de foyers et pourcentages'),
        tableau(
          ['Tranche', ...series.flatMap((s) => [`${s.nom}, foyers`, '%']), 'France, %'],
          TRANCHES.map((t, k) => [
            t,
            ...series.flatMap((s) => [s.detail![k] == null ? 'n.c.' : fmt.entier(s.detail![k]!), s.parts[k] == null ? 'n.c.' : fmt.pourcent(s.parts[k]!)]),
            fmt.pourcent(part(france, k)!),
          ]).toReversed(),
          `Foyers par tranche, ${e.annee}`)))
    if (series.some((s) => s.parts.includes(null))) {
      sortie.push(h('p', { class: 'note' }, 'n.c. : valeur non communiquée, protégée par le secret statistique. Ce n’est pas un zéro.'))
    }
  }
  return sortie
}

async function ficheSerie(d: Donnees, e: Etat, codes: string[], titre: string): Promise<HTMLElement[]> {
  const valeurs = await Promise.all(codes.map((c) => d.serie(e, c)))
  const series: Serie[] = codes.map((c, i) => ({ nom: d.nom(c, e.niveau), role: i === 0 ? 'choix' : 'compare', points: valeurs[i]! }))
  const annees = valeurs[0]?.map((p) => p.annee) ?? []
  const france = annees.map((annee) => ({ annee, valeur: d.valeurFrance(e, annee) }))
  if (france.some((p) => p.valeur != null)) series.push({ nom: e.couche === 'vie' ? 'France métropolitaine' : 'France', role: 'france', points: france })
  if (!series.some((s) => s.role !== 'france' && s.points.some((p) => p.valeur != null))) return []
  const rupture = e.couche === 'vie' ? 2023 : null
  const format = enPoints(e) ? (v: number) => `${fmt.borne(v)} %` : fmt.euros
  return [
    h('h3', {}, titre),
    legende(series),
    courbes(series, format, rupture, titre),
    h('details', {},
      h('summary', {}, 'Valeurs par année'),
      tableau(['Année', ...series.map((s) => s.nom)], annees.map((a, i) => [String(a), ...series.map((s) => formater(e, s.points[i]?.valeur))]), titre)),
  ]
}

function ficheVille(d: Donnees, e: Etat, codes: string[]): HTMLElement[] {
  const villes = codes.map((c) => d.isf[c]).filter((v): v is Ville => !!v)
  const impot = e.annee < 2018 ? 'ISF' : 'IFI'
  const sortie: HTMLElement[] = []
  const v = villes[0]?.valeurs[e.annee]
  sortie.push(v
    ? h('p', { class: 'chiffre' }, h('strong', {}, fmt.entier(v[0])), ` redevables de l’${impot} en ${e.annee}`)
    : h('p', { class: 'note' }, `Aucune valeur publiée en ${e.annee} : la ville passe sous le seuil de 20 000 habitants ou de 50 redevables.`))
  for (const [k, nom, f] of [[0, 'Redevables', fmt.entier], [1, 'Patrimoine taxable moyen', fmt.euros], [2, 'Impôt moyen', fmt.euros]] as const) {
    const annees = Array.from({ length: 11 }, (_, i) => 2015 + i)
    const series: Serie[] = villes.map((x, i) => ({
      nom: x.nom, role: i === 0 ? 'choix' : 'compare',
      points: annees.map((annee) => ({ annee, valeur: x.valeurs[annee]?.[k] as Valeur })),
    }))
    sortie.push(h('h3', {}, nom), villes.length > 1 ? legende(series) : h('span'), courbes(series, f, 2018, `${nom}, ISF de 2015 à 2017 puis IFI`))
  }
  sortie.push(h('p', { class: 'note' }, 'La ligne verticale marque le passage de l’ISF, assis sur tout le patrimoine, à l’IFI, limité à l’immobilier. Les deux périodes ne se comparent pas.'))
  return sortie
}

let rendu = 0

/** Affiche la fiche ; un rendu plus récent annule les précédents. */
export async function afficherFiche(el: HTMLElement, d: Donnees, e: Etat, a: ActionsFiche): Promise<void> {
  const moi = ++rendu
  if (!e.territoire) {
    el.replaceChildren(accueil())
    return
  }
  const codes = [e.territoire, ...(e.compare ? [e.compare] : [])]
  let corps: HTMLElement[]
  if (e.couche === 'foyers') {
    corps = [...(await ficheFoyers(d, e, codes)), ...(await ficheSerie(d, e, codes, `Part des foyers, tranche «\u00a0${TRANCHES[e.mesure]}\u00a0»`))]
  } else if (e.couche === 'isf') corps = ficheVille(d, e, codes)
  else {
    const titre = e.couche === 'vie' ? VIE[e.mesure]! : 'Salaire net mensuel moyen'
    const v = d.valeur(e, codes[0]!, e.annee)
    corps = [
      h('p', { class: 'chiffre' }, h('strong', {}, formater(e, v)), ` ${titre.toLowerCase()}, ${e.annee}`),
      ...(await ficheSerie(d, e, codes, titre)),
    ]
    if (e.couche === 'vie') corps.push(h('p', { class: 'note' }, 'La ligne verticale marque une rupture de série : 2023 ne se compare pas aux années précédentes.'))
  }
  if (moi !== rendu) return

  const bouton = (texte: string, action: () => void, classe = '') => {
    const b = h('button', { type: 'button', class: classe }, texte)
    b.addEventListener('click', action)
    return b
  }
  const ouverts = [...el.querySelectorAll('details')].map((x) => x.open)
  el.replaceChildren(
    h('div', { class: 'entete-fiche' },
      h('div', {}, h('h2', {}, d.nom(e.territoire, e.niveau)), h('p', {}, situer(d, e, e.territoire))),
      bouton('Fermer', a.fermer, 'discret')),
    h('div', { class: 'comparaison' },
      e.compare
        ? h('p', {}, 'Comparé à ', h('strong', { class: 'cle-compare' }, d.nom(e.compare, e.niveau)))
        : a.enComparaison
          ? h('p', { role: 'status' }, 'Cliquez un second territoire, ou cherchez-le par son nom.')
          : null,
      e.compare ? bouton('Retirer', a.retirerComparaison) : bouton(a.enComparaison ? 'Annuler' : 'Comparer avec un autre territoire', a.comparer)),
    ...corps)
  // les tableaux ouverts par le lecteur le restent quand l'année change
  el.querySelectorAll('details').forEach((x, i) => (x.open = ouverts[i] ?? false))
}
