import { fmt } from './donnees'

const NS = 'http://www.w3.org/2000/svg'
const LIGNE = 38
const LARGEUR_CAROTTE = 74
const LARGEUR_LIENS = 26

export interface Strate {
  nom: string
  /** Part des foyers en %, null si n.c. */
  part: number | null
}

function svg<K extends keyof SVGElementTagNameMap>(nom: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, nom)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  return el
}

/**
 * Carotte de revenus : l'épaisseur de chaque couche est la part des foyers,
 * la tranche la plus haute au sommet. Les boutons radio pilotent la carte.
 */
export function dessinerStrates(
  conteneur: HTMLElement,
  strates: Strate[],
  active: number,
  surChoix: (i: number) => void,
): void {
  const focus = conteneur.contains(document.activeElement)
  const n = strates.length
  const hauteur = n * LIGNE
  const total = strates.reduce((s, x) => s + (x.part ?? 0), 0)
  const complet = total > 0 && strates.every((x) => x.part !== null)
  conteneur.className = complet ? 'strates avec-carotte' : 'strates'
  conteneur.replaceChildren()

  if (complet) {
    const dessin = svg('svg', { width: LARGEUR_CAROTTE + LARGEUR_LIENS, height: hauteur, 'aria-hidden': 'true' })
    const jeu = 2
    const utile = hauteur - jeu * (n - 1)
    let y = 0
    strates.toReversed().forEach((s, rang) => {
      const i = n - 1 - rang
      const h = (utile * s.part!) / total
      const groupe = svg('g', { class: i === active ? 'couche active' : 'couche', 'data-rang': rang % 2 })
      groupe.append(
        svg('rect', { class: 'bloc', x: 0, y, width: LARGEUR_CAROTTE, height: Math.max(h, 1), rx: Math.min(2, h / 2) }),
        svg('path', {
          class: 'lien',
          d: `M${LARGEUR_CAROTTE + 2},${y + h / 2} C${LARGEUR_CAROTTE + 14},${y + h / 2} ${LARGEUR_CAROTTE + 12},${rang * LIGNE + LIGNE / 2} ${LARGEUR_CAROTTE + LARGEUR_LIENS},${rang * LIGNE + LIGNE / 2}`,
        }),
      )
      groupe.addEventListener('click', () => surChoix(i))
      dessin.append(groupe)
      y += h + jeu
    })
    conteneur.append(dessin)
  }

  const liste = document.createElement('div')
  liste.className = 'choix'
  liste.setAttribute('role', 'radiogroup')
  liste.setAttribute('aria-labelledby', 'titre-carotte')
  strates.toReversed().forEach((s, rang) => {
    const i = n - 1 - rang
    const label = document.createElement('label')
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'mesure'
    radio.value = String(i)
    radio.checked = i === active
    radio.addEventListener('change', () => surChoix(i))
    const nom = document.createElement('span')
    nom.textContent = s.nom
    label.append(radio, nom)
    if (complet) {
      const valeur = document.createElement('b')
      valeur.textContent = fmt.pourcent(s.part!)
      label.append(valeur)
    }
    liste.append(label)
  })
  conteneur.append(liste)
  // l'élément actif est recréé à chaque rendu : on lui rend le focus clavier
  if (focus) liste.querySelector<HTMLInputElement>('input:checked')?.focus()
}
