/** Rampes : bleu séquentiel et bleu/rouge divergent, du guide de dataviz (validées daltonisme). */
const CLAIR = {
  rampe: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#1b64be', '#0e3d7e'],
  rouges: ['#fbdcd9', '#f5b9b5', '#ec8f8b', '#dc5f5e', '#b3282b', '#7c1719'],
  divergent: ['#b3282b', '#ec6a68', '#f5b9b5', '#e6e6e6', '#b6d5f8', '#519ced', '#1757ac'],
}
const SOMBRE = {
  rampe: ['#0e3d7e', '#1757ac', '#257de0', '#519ced', '#84b9f3', '#cce3fd'],
  rouges: ['#5c1a1c', '#8a2a2c', '#b93f41', '#db6260', '#ec9490', '#fbdcd9'],
  divergent: ['#f08a86', '#c94548', '#6e2c2d', '#383838', '#1d4a80', '#338ced', '#9dc8f7'],
}

const sombre = matchMedia('(prefers-color-scheme: dark)')
export const estSombre = (): boolean => sombre.matches
export const auChangementDeTheme = (f: () => void): void => sombre.addEventListener('change', f)

const palette = () => (sombre.matches ? SOMBRE : CLAIR)

/** n couleurs réparties sur la rampe, du plus faible au plus fort. */
export function rampe(n: number, teinte: 'rampe' | 'rouges' = 'rampe'): string[] {
  const r = palette()[teinte]
  return Array.from({ length: n }, (_, i) => r[n === 1 ? 3 : Math.round((i * (r.length - 1)) / (n - 1))]!)
}
export const divergent = (): string[] => palette().divergent

/** Couleur résolue d'une variable CSS (MapLibre ne lit ni var() ni light-dark()). */
export function jeton(nom: string): string {
  const s = document.createElement('span')
  s.style.color = `var(${nom})`
  document.body.append(s)
  const c = getComputedStyle(s).color
  s.remove()
  return c
}
