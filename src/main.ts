import '@fontsource-variable/archivo/standard.css'
import './style.css'
import { Carte, type Cercle, type Classe } from './carte'
import { auChangementDeTheme, divergent, rampe } from './couleurs'
import { echelleEvolution, classe, Donnees, enPoints, fmt, formater, haussePrix, part, REVENU, TRANCHES, type Valeur, VIE } from './donnees'
import { ANNEES, type Couche, departsPossibles, depuisHash, type Etat, type Niveau, normaliser, versHash } from './etat'
import { afficherFiche, h } from './fiche'
import { coutDeLaVie, patrimoine } from './graphes'
import { dessinerStrates } from './strates'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const COUCHES: [Couche, string][] = [['foyers', 'Tranches de revenu'], ['prix', 'Revenus et prix'], ['vie', 'Niveau de vie'], ['salaires', 'Salaires'], ['isf', 'ISF et IFI']]
const NIVEAUX: [Niveau, string][] = [['regions', 'Régions'], ['departements', 'Départements'], ['communes', 'Communes']]
const UNITE: Record<Niveau, string> = { regions: 'régions', departements: 'départements', communes: 'communes' }

const d = new Donnees()
let etat: Etat = depuisHash(location.hash)
let carte: Carte | null = null
let enComparaison = false
let tour = 0

/* ---------- commandes ---------- */

function segments<T extends string>(id: string, choix: [T, string][], surChoix: (v: T) => void): (actif: T, bloques?: T[]) => void {
  const boite = $(id)
  const radios = choix.map(([valeur, texte]) => {
    const radio = h('input', { type: 'radio', name: id, value: valeur }) as HTMLInputElement
    radio.addEventListener('change', () => surChoix(valeur))
    boite.append(h('label', {}, radio, h('span', {}, texte)))
    return radio
  })
  return (actif, bloques = []) =>
    radios.forEach((r) => {
      r.checked = r.value === actif
      r.disabled = bloques.includes(r.value as T)
    })
}

const majCouches = segments('couches', COUCHES, (couche) => {
  const niveau = couche === 'isf' ? 'communes' : etat.couche === 'isf' ? 'departements' : etat.niveau
  const garde = couche !== 'isf' && etat.couche !== 'isf'
  changer({ couche, niveau, mesure: couche === 'foyers' ? 7 : 0, depuis: couche === 'prix' ? 2015 : null, ...(garde ? {} : { territoire: null, compare: null }) })
})
const majNiveaux = segments('niveaux', NIVEAUX, (niveau) => {
  // d'un département on remonte à sa région ; sinon la sélection n'a plus de sens
  const region = niveau === 'regions' && etat.niveau === 'departements' && etat.territoire ? d.meta.region_de[etat.territoire] : undefined
  enComparaison = false
  changer({ niveau, territoire: region ?? null, compare: null })
})

$('annee').addEventListener('input', (ev) => {
  const annee = ANNEES[etat.couche](etat.niveau)[Number((ev.target as HTMLInputElement).value)]!
  changer({ annee })
})
$('evolution').addEventListener('change', (ev) => {
  const possibles = departsPossibles(etat.couche, etat.niveau, etat.annee)
  changer({ depuis: (ev.target as HTMLInputElement).checked ? (possibles[0] ?? null) : null })
})
$('depuis').addEventListener('change', (ev) => changer({ depuis: Number((ev.target as HTMLSelectElement).value) }))
$('vue-france').addEventListener('click', () => carte?.vue('france'))
$('vue-paris').addEventListener('click', () => carte?.vue('paris'))
$('tableau').addEventListener('toggle', () => majTableau())

function selectionner(code: string): void {
  if (enComparaison && etat.territoire && code !== etat.territoire) {
    enComparaison = false
    changer({ compare: code })
  } else if (!enComparaison) changer({ territoire: code, compare: null })
}

/* ---------- recherche ---------- */

const champ = $<HTMLInputElement>('recherche')
const liste = $('resultats')
let proposes: { code: string; niveau: Niveau; nom: string; detail: string }[] = []
let pointe = -1

const simplifier = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim()

type Entree = (typeof proposes)[number] & { cle: string }
const index = new Map<string, Entree[]>()
function entrees(niveau: Niveau): Entree[] {
  const cle = etat.couche === 'isf' ? 'isf' : niveau
  let e = index.get(cle)
  if (!e) {
    const codes = cle === 'isf' ? Object.keys(d.isf) : d.codes(niveau)
    e = codes.map((code) => {
      const nom = cle === 'isf' ? d.isf[code]!.nom : d.nom(code, niveau)
      const dep = cle === 'isf' ? d.isf[code]!.dep : d.communes.get(code)?.dep
      return { code, niveau, nom, cle: simplifier(nom), detail: niveau === 'communes' ? (d.meta.departements[dep ?? ''] ?? '') : niveau === 'departements' ? code : 'région' }
    })
    if (e.length) index.set(cle, e)
  }
  return e
}

function pointer(i: number): void {
  pointe = i
  ;[...liste.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)))
  if (i >= 0) {
    champ.setAttribute('aria-activedescendant', `resultat-${i}`)
    liste.children[i]?.scrollIntoView({ block: 'nearest' })
  } else champ.removeAttribute('aria-activedescendant')
}
function fermerListe(): void {
  liste.hidden = true
  champ.setAttribute('aria-expanded', 'false')
  pointer(-1)
}
function retenir(i: number): void {
  const p = proposes[i]
  if (!p) return
  champ.value = ''
  fermerListe()
  if (p.niveau !== etat.niveau) {
    enComparaison = false
    changer({ niveau: p.niveau, territoire: p.code, compare: null })
  } else selectionner(p.code)
  const c = d.communes.get(p.code) ?? d.isf[p.code]
  if (p.niveau === 'communes' && c) carte?.allerA(c.centre, 9)
}
async function chercher(): Promise<void> {
  const q = simplifier(champ.value)
  if (q.length < 2) return fermerListe()
  // les communes ne se chargent qu'à la première recherche
  if (etat.couche !== 'isf') await d.chargerCommunes()
  if (simplifier(champ.value) !== q) return
  const niveaux: Niveau[] = etat.couche === 'isf' || enComparaison ? [etat.niveau] : ['regions', 'departements', 'communes']
  const tous = niveaux.flatMap(entrees).filter((x) => x.cle.includes(q) || x.code.toLowerCase() === q)
  const rang = (x: Entree) => (x.code.toLowerCase() === q || x.cle === q ? 0 : x.cle.startsWith(q) ? 1 : x.cle.includes(` ${q}`) ? 2 : 3)
  proposes = tous.sort((a, b) => rang(a) - rang(b) || a.nom.length - b.nom.length).slice(0, 10)
  liste.replaceChildren(
    ...(proposes.length
      ? proposes.map((p, i) => {
          const li = h('li', { role: 'option', id: `resultat-${i}`, 'aria-selected': 'false' }, p.nom, h('small', {}, p.detail))
          li.addEventListener('pointerdown', (ev) => {
            ev.preventDefault()
            retenir(i)
          })
          return li
        })
      : [h('li', { class: 'aucun' }, 'Aucun territoire trouvé')]),
  )
  liste.hidden = false
  champ.setAttribute('aria-expanded', 'true')
  pointer(proposes.length ? 0 : -1)
}
champ.addEventListener('input', () => chercher().catch(signaler))
champ.addEventListener('blur', fermerListe)
champ.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') fermerListe()
  if (liste.hidden || !proposes.length) return
  const n = proposes.length
  if (ev.key === 'ArrowDown') pointer((pointe + 1) % n)
  else if (ev.key === 'ArrowUp') pointer((pointe - 1 + n) % n)
  else if (ev.key === 'Enter') retenir(pointe)
  else return
  ev.preventDefault()
})

/* ---------- rendu ---------- */

function signaler(err: unknown): void {
  console.error(err)
  $('etat-carte').textContent = 'Les données n’ont pas pu être chargées. Vérifiez la connexion puis réessayez.'
}

function nomMesure(e: Etat): string {
  if (e.couche === 'foyers') {
    const bornes = ['jusqu’à 10 000 €', 'de 10 001 à 12 000 €', 'de 12 001 à 15 000 €', 'de 15 001 à 20 000 €', 'de 20 001 à 30 000 €', 'de 30 001 à 50 000 €', 'de 50 001 à 100 000 €', 'de plus de 100 000 €']
    return `Part des foyers au revenu ${bornes[e.mesure]!.replace(/ (?=\d{3}|€)/g, '\u00a0')}`
  }
  if (e.couche === 'prix') return REVENU[e.mesure]!
  if (e.couche === 'vie') return VIE[e.mesure]!
  if (e.couche === 'salaires') return 'Salaire net mensuel moyen'
  return e.annee < 2018 ? 'Redevables de l’impôt de solidarité sur la fortune' : 'Redevables de l’impôt sur la fortune immobilière'
}

function majTextes(): void {
  const titre = nomMesure(etat)
  $('titre-carte').textContent = etat.depuis === null ? `${titre}, ${etat.annee}` : `${titre} : évolution ${etat.depuis}-${etat.annee}`
  const sous: Record<Couche, string> = {
    foyers: 'Revenu fiscal de référence annuel du foyer, en euros courants. Source : DGFiP, IRCOM.',
    prix: 'Revenu fiscal de référence, avant impôt. Sources : DGFiP, IRCOM ; Insee, indice des prix à la consommation.',
    vie: 'Revenu disponible annuel par unité de consommation, après impôts et prestations. Source : Insee, Filosofi.',
    salaires: 'Secteur privé, en équivalent temps plein, au lieu de résidence. Source : Insee, Base Tous salariés.',
    isf: 'Villes de plus de 20 000 habitants comptant plus de 50 redevables. Source : DGFiP.',
  }
  $('sous-titre-carte').textContent = sous[etat.couche]
  document.title = `${titre}, ${etat.annee} · Strates`

  let note = ''
  // hausse des prix en France sur la période choisie, pour relativiser toute évolution en euros courants
  const inflation = etat.depuis !== null && etat.couche !== 'isf' ? haussePrix(d.prix, 'F', etat.depuis, etat.annee) : 0
  const periode = `de ${fmt.pourcent(inflation)} entre ${etat.depuis} et ${etat.annee}`
  if (etat.couche === 'foyers' && etat.depuis !== null) note = `Tranches en euros courants. Les prix ont augmenté ${periode} : ${fmt.euros(50000)} de ${etat.depuis} équivalent à ${fmt.euros(Math.round(500 * (1 + inflation / 100)) * 100)} de ${etat.annee}.`
  else if (etat.couche === 'prix' && etat.mesure === 0) note = etat.depuis !== null ? `En bleu, le revenu moyen a augmenté plus vite que les prix (${fmt.hausse(inflation)} en France) ; en rouge, moins vite. Les prix sont suivis pour la France et l’outre-mer, pas par département de métropole.` : 'Chaque année est convertie en euros de 2024 avec l’indice des prix de la France, ou celui du département d’outre-mer.'
  else if (etat.couche === 'prix') note = etat.depuis !== null ? `Inflation comprise : les prix ont augmenté ${periode} en France.` : 'Inflation comprise : les années ne se comparent pas directement.'
  else if (etat.couche === 'foyers' && etat.niveau === 'communes') note = 'La DGFiP ne détaille les tranches que pour environ 6 000 communes, les plus peuplées.'
  else if (etat.couche === 'vie') note = etat.niveau === 'communes' ? '2021 et 2023 ne se comparent pas : l’Insee a changé de méthode.' : '2023 ne se compare pas aux années précédentes (changement de méthode). Pas de millésime 2022.'
  else if (etat.couche === 'salaires') note = 'Série limitée à 2023 et 2024 : la méthode a changé en 2023.'
  else if (etat.couche === 'isf') note = 'ISF jusqu’en 2017, IFI depuis 2018 : deux impôts différents, non comparables.'
  if (etat.depuis !== null && (etat.couche === 'salaires' || (etat.couche === 'vie' && etat.mesure < 3))) note = `En euros courants. Les prix ont augmenté ${periode}. ${note}`
  $('note-temps').textContent = note
}

function majTemps(): void {
  const annees = ANNEES[etat.couche](etat.niveau)
  const curseur = $<HTMLInputElement>('annee')
  curseur.max = String(annees.length - 1)
  curseur.value = String(annees.indexOf(etat.annee))
  curseur.setAttribute('aria-valuetext', String(etat.annee))
  $('libelle-annee').textContent = etat.couche === 'foyers' || etat.couche === 'prix' ? `Revenus ${etat.annee}` : String(etat.annee)
  $('reperes-annees').replaceChildren(...annees.map((a) => h('span', a === etat.annee ? { class: 'actif' } : {}, String(a))))
  const possibles = departsPossibles(etat.couche, etat.niveau, etat.annee)
  const coche = $<HTMLInputElement>('evolution')
  coche.checked = etat.depuis !== null
  coche.disabled = possibles.length === 0
  const choix = $<HTMLSelectElement>('depuis')
  choix.disabled = etat.depuis === null
  choix.replaceChildren(...possibles.map((a) => h('option', { value: String(a) }, String(a))))
  if (etat.depuis !== null) choix.value = String(etat.depuis)
}

function majStrates(): void {
  const boite = $('strates')
  const aide = $('aide-carotte')
  const section = boite.closest('section')!
  $('carte').closest('main')!.classList.toggle('sans-carotte', etat.couche === 'salaires' || etat.couche === 'isf')
  section.hidden = etat.couche === 'salaires' || etat.couche === 'isf'
  if (etat.couche === 'foyers') {
    const f = etat.territoire ? d.foyers(etat.territoire, etat.niveau, etat.annee) : undefined
    const local = Array.isArray(f) && !f.includes(null)
    const source = local ? f : d.foyersFrance(etat.annee)
    $('titre-carotte').textContent = `${local ? d.nom(etat.territoire!, etat.niveau) : 'France'}, ${etat.annee}`
    aide.textContent = 'L’épaisseur de chaque couche est sa part des foyers. Choisissez-en une pour la voir sur la carte.'
    dessinerStrates(boite, TRANCHES.map((nom, i) => ({ nom, part: part(source, i) ?? null })), etat.mesure, (mesure) => changer({ mesure }))
  } else if (etat.couche === 'prix') {
    $('titre-carotte').textContent = 'Indicateur'
    const [de, a] = [etat.depuis ?? 2015, etat.annee]
    const revenu = 100 * (d.revenusFrance[a - 2015]! / d.revenusFrance[de - 2015]! - 1)
    aide.textContent = de === a ? 'Le revenu moyen par foyer, comparé à la hausse des prix.' : `France, ${de}-${a} : revenu moyen ${fmt.hausse(revenu)}, prix ${fmt.hausse(haussePrix(d.prix, 'F', de, a))}.`
    dessinerStrates(boite, ['En euros courants, inflation comprise', 'En euros de 2024, inflation retirée'].map((nom) => ({ nom, part: null })), 1 - etat.mesure, (k) => changer({ mesure: 1 - k }))
  } else if (etat.couche === 'vie') {
    $('titre-carotte').textContent = 'Indicateur'
    aide.textContent = etat.niveau === 'communes' ? 'Les déciles ne sont pas diffusés à la commune en 2023.' : 'Le niveau de vie tient compte de la taille du ménage.'
    const visibles = etat.niveau === 'communes' ? [0, 3] : [0, 1, 2, 3]
    dessinerStrates(boite, visibles.map((i) => ({ nom: VIE[i]!, part: null })).toReversed(), visibles.length - 1 - visibles.indexOf(etat.mesure), (k) => changer({ mesure: visibles[visibles.length - 1 - k]! }))
  }
}

function legende(couleurs: string[], textes: string[], cles: [string, string][]): void {
  $('legende').replaceChildren(
    h('ol', { class: 'echelle' }, ...couleurs.map((c, i) => {
      const li = h('li', {}, textes[i]!)
      li.style.setProperty('--c', c)
      return li
    })),
    ...(cles.length ? [h('ul', { class: 'cles' }, ...cles.map(([k, t]) => h('li', { class: k }, t)))] : []))
}

function textesClasses(bornes: number[], unite: string, signe = false): string[] {
  const f = (v: number) => (signe && v > 0 ? '+' : '') + fmt.borne(v).replace('-', '−')
  return Array.from({ length: bornes.length + 1 }, (_, i) =>
    i === 0 ? `moins de ${f(bornes[0]!)}${unite}` : i === bornes.length ? `${f(bornes.at(-1)!)}${unite} et plus` : `${f(bornes[i - 1]!)} à ${f(bornes[i]!)}${unite}`)
}

function majCarte(): void {
  if (!carte) return
  if (etat.couche === 'isf') {
    const bornes = [2e6, 2.2e6, 2.5e6, 3e6]
    const couleurs = rampe(5)
    const cercles: Cercle[] = Object.entries(d.isf).flatMap(([code, v]) => {
      const x = v.valeurs[etat.annee]
      return x ? [{ code, centre: v.centre, rayon: 3 + Math.sqrt(x[0]) / 5.5, couleur: couleurs[classe(x[1], bornes)]! }] : []
    })
    carte.dessinerVilles(cercles)
    carte.choisir(etat.territoire, etat.compare)
    const f = (v: number) => fmt.borne(v / 1e6)
    legende(couleurs, [`moins de ${f(2e6)} M€`, `${f(2e6)} à ${f(2.2e6)} M€`, `${f(2.2e6)} à ${f(2.5e6)} M€`, `${f(2.5e6)} à ${f(3e6)} M€`, `${f(3e6)} M€ et plus`], [['cercle', 'taille : nombre de redevables'], ['couleur', 'couleur : patrimoine taxable moyen']])
    return
  }
  const codes = d.codes(etat.niveau)
  const evolution = etat.depuis !== null
  const valeurs = new Map<string, Valeur>(codes.map((c) => [c, evolution ? d.evolution(etat, c) : d.valeur(etat, c, etat.annee)]))
  const connues = [...valeurs.values()].filter((v): v is number => typeof v === 'number')
  const ev = evolution ? echelleEvolution(connues, etat.couche === 'prix' && etat.mesure === 0, etat.couche === 'prix' && etat.niveau === 'communes' ? 0.15 : 0.05) : null
  const bornes = ev ? ev.bornes : d.meta.paliers[etat.couche][etat.niveau][etat.mesure]!
  const couleurs = ev?.sens === 'mixte' ? divergent()
    : ev?.sens === 'baisse' ? rampe(bornes.length + 1, 'rouges').toReversed() // la plus forte baisse en foncé
    : rampe(bornes.length + 1)
  const classes = new Map<string, Classe>()
  let nc = false
  let gris = false
  for (const [c, v] of valeurs) {
    nc ||= v === null
    gris ||= v === undefined
    classes.set(c, v === null ? 'nc' : v === undefined ? 'gris' : classe(v, bornes))
  }
  carte.peindre(etat.niveau, couleurs, classes)
  carte.choisir(etat.territoire, etat.compare)
  const unite = evolution ? (enPoints(etat) ? ' pt' : ' %') : enPoints(etat) ? ' %' : ' €'
  const cles: [string, string][] = []
  if (gris) cles.push(['gris', etat.couche === 'foyers' ? 'détail non publié' : 'non publié'])
  if (nc) cles.push(['nc', 'n.c. (secret statistique)'])
  legende(couleurs, textesClasses(bornes, unite.replace(' ', ' '), evolution), cles)
}

function majTableau(): void {
  const boite = $('contenu-tableau')
  if (!$<HTMLDetailsElement>('tableau').open) return
  if (etat.couche === 'isf') {
    const lignes = Object.entries(d.isf).flatMap(([, v]) => (v.valeurs[etat.annee] ? [{ nom: v.nom, v: v.valeurs[etat.annee]! }] : [])).sort((a, b) => b.v[0] - a.v[0])
    boite.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['Ville', 'Redevables', 'Patrimoine moyen', 'Impôt moyen'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...lignes.map((l) => h('tr', {}, h('th', { scope: 'row' }, l.nom), h('td', {}, fmt.entier(l.v[0])), h('td', {}, fmt.euros(l.v[1])), h('td', {}, fmt.euros(l.v[2])))))))
    return
  }
  const evolution = etat.depuis !== null
  const lire = (c: string) => (evolution ? d.evolution(etat, c) : d.valeur(etat, c, etat.annee))
  let lignes = d.codes(etat.niveau).map((c) => ({ c, v: lire(c) })).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity))
  const total = lignes.length
  // 35 000 lignes bloqueraient la page : on montre les 200 premières communes
  if (etat.niveau === 'communes') lignes = lignes.filter((l) => l.v != null).slice(0, 200)
  const texte = (v: Valeur) => (evolution && v != null ? fmt.ecart(v, enPoints(etat)) : formater(etat, v))
  boite.replaceChildren(
    ...(lignes.length < total ? [h('p', { class: 'note' }, `Les ${lignes.length} valeurs les plus élevées sur ${fmt.entier(total)} communes. La recherche donne accès à toutes les autres.`)] : []),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, UNITE[etat.niveau].replace(/^./, (x) => x.toUpperCase())), h('th', { scope: 'col' }, $('titre-carte').textContent ?? ''))),
      h('tbody', {}, ...lignes.map((l) => h('tr', {}, h('th', { scope: 'row' }, d.nom(l.c, etat.niveau)), h('td', {}, texte(l.v)))))))
}

function bulle(b: { code: string; x: number; y: number } | null): void {
  const el = $('bulle')
  el.hidden = !b
  if (!b) return
  let lignes: string[]
  if (etat.couche === 'isf') {
    const v = d.isf[b.code]?.valeurs[etat.annee]
    lignes = v ? [`${fmt.entier(v[0])} redevables`, `${fmt.euros(v[1])} de patrimoine moyen`] : []
  } else {
    const v = d.valeur(etat, b.code, etat.annee)
    lignes = [v === undefined && etat.couche === 'foyers' ? 'détail par tranche non publié' : formater(etat, v)]
    if (etat.depuis !== null) {
      const ev = d.evolution(etat, b.code)
      if (ev != null) lignes = [`${fmt.ecart(ev, enPoints(etat))} depuis ${etat.depuis}`, `${formater(etat, v)} en ${etat.annee}`]
    } else if (etat.couche === 'foyers') {
      const f = d.foyers(b.code, etat.niveau, etat.annee)
      if (Array.isArray(f) && f[etat.mesure] != null) lignes.push(`${fmt.entier(f[etat.mesure]!)} foyers`)
      else if (typeof f === 'number') lignes.push(`${fmt.entier(f)} foyers au total`)
    }
  }
  el.replaceChildren(h('strong', {}, d.nom(b.code, etat.niveau)), ...lignes.map((l) => h('span', {}, l)))
  const cadre = el.parentElement!
  const gauche = b.x + 16 + el.offsetWidth > cadre.clientWidth ? b.x - 16 - el.offsetWidth : b.x + 16
  el.style.transform = `translate(${Math.max(4, gauche)}px, ${Math.min(b.y + 12, cadre.clientHeight - el.offsetHeight - 4)}px)`
}

async function rendre(): Promise<void> {
  const moi = ++tour
  const attente = setTimeout(() => ($('etat-carte').textContent = 'Chargement…'), 200)
  try {
    await d.preparer(etat)
  } finally {
    clearTimeout(attente)
  }
  if (moi !== tour) return
  $('etat-carte').textContent = ''
  // un lien partagé peut viser un code inconnu
  for (const cle of ['territoire', 'compare'] as const) {
    if (etat[cle] && !(etat.couche === 'isf' ? etat[cle]! in d.isf : d.existe(etat[cle]!, etat.niveau))) etat = normaliser({ ...etat, [cle]: null })
  }
  majCouches(etat.couche)
  majNiveaux(etat.niveau, etat.couche === 'isf' ? ['regions', 'departements', 'communes'] : [])
  majTextes()
  majTemps()
  majStrates()
  majCarte()
  majTableau()
  bulle(null)
  await afficherFiche($('fiche'), d, etat, {
    enComparaison,
    fermer: () => {
      enComparaison = false
      changer({ territoire: null, compare: null })
      champ.focus()
    },
    comparer: () => {
      enComparaison = !enComparaison
      changer({})
      if (enComparaison) champ.focus()
    },
    retirerComparaison: () => changer({ compare: null }),
  })
}

function changer(partiel: Partial<Etat>): void {
  etat = normaliser({ ...etat, ...partiel })
  history.replaceState(null, '', versHash(etat))
  rendre().catch(signaler)
}

/* ---------- patrimoine national ---------- */

async function encartPatrimoine(): Promise<void> {
  const p = await d.patrimoine()
  const rangs = ['Médiane', '7e décile', '9e décile', '95e centile']
  const noms: Record<string, string> = { '7e décile': '7e décile', Médiane: 'Médiane', '9e décile': '9e décile', '95e centile': '95e centile' }
  const dessiner = (type: 'brut' | 'net') => {
    const dernier = p.annees.length - 1
    $('texte-patrimoine').textContent =
      `En ${p.annees[dernier]}, la moitié des ménages possède moins de ${fmt.euros(p[type]['Médiane']![dernier]!)} de patrimoine ${type}, ` +
      `alors que la moyenne atteint ${fmt.euros(p.moyenne[type][dernier]!)}. Les 10 % les mieux dotés dépassent ${fmt.euros(p[type]['9e décile']![dernier]!)}, les 10 % les moins dotés restent sous ${fmt.euros(p[type]['1er décile']![dernier]!)}.`
    $('graphe-patrimoine').replaceChildren(patrimoine(p.annees, rangs.map((r) => ({ nom: noms[r]!, valeurs: p[type][r]! }))))
  }
  const maj = segments<'brut' | 'net'>('patrimoine-type', [['brut', 'Brut'], ['net', 'Net des emprunts']], dessiner)
  maj('brut')
  dessiner('brut')
}

/* ---------- coût de la vie ---------- */

async function encartPrix(): Promise<void> {
  await d.chargerRevenus()
  const annees = ANNEES.prix('departements')
  const { prix, revenusFrance } = d
  const i0 = prix.annees.indexOf(annees[0]!)
  const base100 = (s: number[]) => s.map((v) => (100 * v) / s[0]!)
  const ensemble = base100(prix.ensemble.F!.slice(i0) as number[])
  const revenu = base100(revenusFrance)
  const postes = Object.entries(prix.postes).map(([nom, s]) => ({ nom, role: 'poste' as const, valeurs: base100(s.slice(i0)) }))
  const hausse = (s: number[]) => fmt.pourcent(s.at(-1)! - 100)
  const de = (nom: string) => hausse(postes.find((p) => p.nom === nom)!.valeurs)
  $('texte-prix').textContent =
    `De ${annees[0]} à ${annees.at(-1)}, les prix ont augmenté de ${hausse(ensemble)} en moyenne et le revenu moyen par foyer de ${hausse(revenu)}. ` +
    `Mais l’énergie a pris ${de('Énergie')} et l’alimentation ${de('Alimentation')} : un foyer dont le budget va surtout à ces dépenses a subi une hausse plus forte que la moyenne.`
  $('graphe-prix').replaceChildren(coutDeLaVie(annees, [...postes, { nom: 'Ensemble des prix', role: 'ensemble', valeurs: ensemble }, { nom: 'Revenu moyen', role: 'revenu', valeurs: revenu }]))
}

/* ---------- démarrage ---------- */

async function demarrer(): Promise<void> {
  await d.initialiser()
  await rendre()
  encartPrix().catch(console.error)
  encartPatrimoine().catch(console.error)
  try {
    carte = await Carte.creer($('carte'), d.meta, bulle, selectionner)
  } catch (err) {
    // sans WebGL, la recherche, les fiches et le tableau restent utilisables
    console.error(err)
    $('etat-carte').textContent = 'La carte ne peut pas s’afficher sur ce navigateur (WebGL indisponible). La recherche, les fiches et le tableau restent utilisables.'
    $<HTMLDetailsElement>('tableau').open = true
    return
  }
  majCarte()
  const c = etat.territoire ? (d.communes.get(etat.territoire) ?? d.isf[etat.territoire]) : undefined
  if (c) carte.allerA(c.centre, 9)
  auChangementDeTheme(() => {
    carte?.habiller()
    majCarte()
  })
}

addEventListener('hashchange', () => {
  etat = depuisHash(location.hash)
  rendre().catch(signaler)
})
demarrer().catch(signaler)
