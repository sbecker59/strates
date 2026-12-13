import * as Plot from '@observablehq/plot'
import { fmt, type Valeur } from './donnees'

export interface Serie {
  nom: string
  role: 'choix' | 'compare' | 'france' | 'prix'
  points: { annee: number; valeur: Valeur }[]
}

const COULEUR = { choix: 'var(--choix)', compare: 'var(--compare)', france: 'var(--encre-2)', prix: 'var(--encre)' }
const base = { style: { background: 'none', fontFamily: 'inherit', fontSize: '12px', overflow: 'visible' } } as const

/** Redessine à la largeur réelle du conteneur. */
function adaptatif(dessin: (largeur: number) => Element): HTMLElement {
  const boite = document.createElement('div')
  boite.className = 'graphe'
  let largeur = 0
  new ResizeObserver(([e]) => {
    const l = Math.round(e!.contentRect.width)
    if (l > 0 && l !== largeur) {
      largeur = l
      boite.replaceChildren(dessin(l))
    }
  }).observe(boite)
  return boite
}

/** Répartition par tranche : une barre par territoire, repère pour la France. */
export function barres(
  tranches: string[],
  series: { nom: string; role: 'choix' | 'compare'; parts: Valeur[] }[],
  france: Valeur[],
  resume: string,
): HTMLElement {
  const donnees = series.flatMap((s) =>
    s.parts.map((v, i) => ({ tranche: tranches[i]!, nom: s.nom, role: s.role, v, rang: series.length > 1 ? (s.role === 'choix' ? 0 : 1) : 0 })),
  )
  const connues = donnees.filter((d) => d.v != null)
  const reperes = france.map((v, i) => ({ tranche: tranches[i]!, v: v as number }))
  const ep = series.length > 1 ? 9 : 14
  const ecart = (d: { rang: number }) => (series.length > 1 ? (d.rang === 0 ? -5 : 5) : 0)
  const max = Math.max(...connues.map((d) => d.v!), ...reperes.map((d) => d.v))
  return adaptatif((width) =>
    Plot.plot({
      ...base,
      width,
      height: 8 * 34 + 8,
      marginLeft: 124,
      marginRight: 52,
      marginTop: 4,
      marginBottom: 4,
      ariaLabel: resume,
      x: { axis: null, domain: [0, max] },
      y: { domain: tranches.toReversed(), label: null, tickSize: 0, padding: 0 },
      marks: [
        ...[0, 1].map((r) =>
          Plot.barX(
            connues.filter((d) => d.rang === r),
            {
              x: 'v',
              y: 'tranche',
              fill: (d) => COULEUR[d.role as 'choix' | 'compare'],
              insetTop: 17 - ep / 2 + ecart({ rang: r }),
              insetBottom: 17 - ep / 2 - ecart({ rang: r }),
              rx2: 3,
            },
          ),
        ),
        Plot.tickX(reperes, { x: 'v', y: 'tranche', stroke: 'var(--encre)', strokeWidth: 2, insetTop: 6, insetBottom: 6 }),
        ...[0, 1].map((r) =>
          Plot.text(
            donnees.filter((d) => d.rang === r),
            {
              x: (d) => Math.max(d.v ?? 0, reperes.find((f) => f.tranche === d.tranche)!.v),
              y: 'tranche',
              text: (d) => (d.v == null ? 'n.c.' : fmt.pourcent(d.v)),
              textAnchor: 'start',
              dx: 7,
              dy: ecart({ rang: r }) * 1.2,
              fill: 'var(--encre)',
            },
          ),
        ),
      ],
    }),
  )
}

/** Évolution d'un indicateur ; la ligne se coupe à la rupture de série. */
export function courbes(series: Serie[], format: (v: number) => string, rupture: number | null, resume: string, formatAxe = format): HTMLElement {
  const points = series.flatMap((s) =>
    s.points
      .filter((p) => p.valeur != null)
      .map((p) => ({
        annee: p.annee,
        v: p.valeur as number,
        nom: s.nom,
        role: s.role,
        groupe: `${s.role}${rupture !== null && p.annee >= rupture ? 'b' : 'a'}`,
      })),
  )
  const annees = [...new Set(series.flatMap((s) => s.points.map((p) => p.annee)))].sort()
  // point final de chaque ligne, et tous les points d'une série trop courte pour tracer une ligne
  const marques = series.flatMap((s) => {
    const p = points.filter((x) => x.role === s.role)
    return p.length < 4 ? p : p.slice(-1)
  })
  return adaptatif((width) =>
    Plot.plot({
      ...base,
      width,
      height: 190,
      marginLeft: Math.max(44, ...points.map((p) => 14 + 6.4 * format(p.v).length)),
      marginRight: 16,
      marginTop: 16,
      ariaLabel: resume,
      x: {
        label: null,
        tickSize: 0,
        ticks: width < 420 ? annees.filter((_, i) => i === annees.length - 1 || (i % 3 === 0 && i < annees.length - 2)) : annees,
        tickFormat: (d: number) => String(d),
        domain: [annees[0]!, annees.at(-1)!],
      },
      y: { label: null, nice: true, ticks: 4, tickSize: 0, tickFormat: formatAxe, grid: true },
      marks: [
        ...(rupture !== null ? [Plot.ruleX([rupture - 0.5], { stroke: 'var(--encre-2)', strokeWidth: 1 })] : []),
        Plot.line(points.filter((p) => p.role !== 'prix'), { x: 'annee', y: 'v', z: 'groupe', stroke: (d) => COULEUR[d.role as Serie['role']], strokeWidth: 2 }),
        Plot.line(points.filter((p) => p.role === 'prix'), { x: 'annee', y: 'v', stroke: COULEUR.prix, strokeWidth: 2, strokeDasharray: '5 4' }),
        Plot.dot(marques, { x: 'annee', y: 'v', r: 4.5, fill: (d) => COULEUR[d.role as Serie['role']], stroke: 'var(--surface)', strokeWidth: 2 }),
        Plot.tip(points, Plot.pointer({ x: 'annee', y: 'v', title: (d) => `${d.nom}, ${d.annee}\n${format(d.v)}`, fill: 'var(--surface)' })),
      ],
    }),
  )
}

/** Prix par poste et revenu moyen, base 100 la première année : deux lignes fortes, le reste en retrait. */
export function coutDeLaVie(annees: number[], lignes: { nom: string; role: 'revenu' | 'ensemble' | 'poste'; valeurs: number[] }[]): HTMLElement {
  const points = lignes.flatMap((l) => l.valeurs.map((v, i) => ({ nom: l.nom, role: l.role, annee: annees[i]!, v })))
  const couleur = { revenu: 'var(--choix)', ensemble: 'var(--encre)', poste: 'var(--encre-2)' }
  const fort = (d: { role: string }) => d.role !== 'poste'
  return adaptatif((width) =>
    Plot.plot({
      ...base,
      width,
      height: 400,
      marginLeft: 34,
      marginRight: 188,
      marginTop: 12,
      ariaLabel: `Prix par poste et revenu moyen par foyer, base 100 en ${annees[0]}, jusqu’en ${annees.at(-1)}`,
      x: { label: null, ticks: width < 620 ? [annees[0]!, annees.at(-1)!] : annees, tickSize: 0, tickFormat: (d: number) => String(d) },
      y: { label: null, ticks: 5, tickSize: 0, grid: true },
      marks: [
        Plot.line(points.filter((d) => !fort(d)), { x: 'annee', y: 'v', z: 'nom', stroke: couleur.poste, strokeWidth: 1.5 }),
        Plot.line(points.filter(fort), { x: 'annee', y: 'v', z: 'nom', stroke: (d) => couleur[d.role as keyof typeof couleur], strokeWidth: 3 }),
        Plot.dot(points.filter((p) => p.annee === annees.at(-1)), { x: 'annee', y: 'v', r: 4, fill: (d) => couleur[d.role as keyof typeof couleur], stroke: 'var(--surface)', strokeWidth: 2 }),
        ...[true, false].map((gras) =>
          Plot.text(points.filter((p) => p.annee === annees.at(-1) && fort(p) === gras), {
            x: 'annee', y: 'v', dx: 12, textAnchor: 'start', fill: 'var(--encre)', fontWeight: gras ? 700 : 400,
            text: (d) => `${d.nom} : ${fmt.hausse(d.v - 100)}`,
          }),
        ),
        Plot.tip(points, Plot.pointer({ x: 'annee', y: 'v', title: (d) => `${d.nom}, ${d.annee}\n${fmt.hausse(d.v - 100)} depuis ${annees[0]}`, fill: 'var(--surface)' })),
      ],
    }),
  )
}

/** Patrimoine : une ligne par position dans la distribution, quatre enquêtes. */
export function patrimoine(annees: number[], lignes: { nom: string; valeurs: number[] }[]): HTMLElement {
  const points = lignes.flatMap((l) => l.valeurs.map((v, i) => ({ nom: l.nom, annee: annees[i]!, v })))
  return adaptatif((width) =>
    Plot.plot({
      ...base,
      width,
      height: 380,
      marginLeft: 12,
      marginRight: 180,
      marginTop: 12,
      ariaLabel: `Patrimoine des ménages selon leur position dans la distribution, de ${annees[0]} à ${annees.at(-1)}`,
      x: { label: null, ticks: annees, tickSize: 0, tickFormat: (d: number) => String(d) },
      y: { axis: null, domain: [0, Math.max(...points.map((p) => p.v)) * 1.04] },
      marks: [
        Plot.ruleY([0], { stroke: 'var(--trait)' }),
        Plot.line(points, { x: 'annee', y: 'v', z: 'nom', stroke: 'var(--choix)', strokeWidth: (d) => (d.nom === 'Médiane' ? 3 : 1.75) }),
        Plot.dot(points, { x: 'annee', y: 'v', r: 4, fill: 'var(--choix)', stroke: 'var(--surface)', strokeWidth: 2 }),
        Plot.text(points.filter((p) => p.annee === annees.at(-1)), {
          x: 'annee', y: 'v', dx: 12, textAnchor: 'start', fill: 'var(--encre)',
          text: (d) => `${d.nom} : ${fmt.euros(d.v)}`,
        }),
        Plot.tip(points, Plot.pointer({ x: 'annee', y: 'v', title: (d) => `${d.nom}, ${d.annee}\n${fmt.euros(d.v)}`, fill: 'var(--surface)' })),
      ],
    }),
  )
}
