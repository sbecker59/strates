import 'maplibre-gl/dist/maplibre-gl.css'
import {
  addProtocol,
  type ExpressionSpecification,
  type GeoJSONSource,
  Map as CarteGL,
  type MapGeoJSONFeature,
  type MapLayerMouseEvent,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Protocol } from 'pmtiles'
import { jeton } from './couleurs'
import type { Meta } from './donnees'
import type { Niveau } from './etat'

setWorkerUrl(workerUrl)
addProtocol('pmtiles', new Protocol().tile)

type Cadre = [[number, number], [number, number]]
const FRANCE: Cadre = [[-10, 41.1], [9.8, 51.4]]
const PARIS: Cadre = [[2.05, 48.68], [2.65, 49.03]]

export interface Bulle {
  code: string
  x: number
  y: number
}
export interface Cercle {
  code: string
  centre: [number, number]
  rayon: number
  couleur: string
}

/** Classe d'un territoire : indice de couleur, 'gris' (rien de publié) ou 'nc' (hachures). */
export type Classe = number | 'gris' | 'nc'

const SOURCES: Record<Niveau, { source: string; sourceLayer?: string }> = {
  departements: { source: 'departements' },
  regions: { source: 'regions' },
  communes: { source: 'communes', sourceLayer: 'communes' },
}

function hachures(trait: string, fond: string): ImageData {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')!
  g.fillStyle = fond
  g.fillRect(0, 0, 16, 16)
  g.strokeStyle = trait
  g.lineWidth = 2
  for (const d of [-16, -8, 0, 8, 16]) {
    g.beginPath()
    g.moveTo(d - 2, 18)
    g.lineTo(d + 18, -2)
    g.stroke()
  }
  return g.getImageData(0, 0, 16, 16)
}

export class Carte {
  private gl: CarteGL
  private niveau: Niveau = 'departements'
  private actifs: Record<Niveau, Set<string>> = { departements: new Set(), regions: new Set(), communes: new Set() }
  private survole: string | null = null
  private choisis: [string | null, string | null] = [null, null]

  private constructor(gl: CarteGL) {
    this.gl = gl
  }

  static creer(
    conteneur: HTMLElement,
    meta: Meta,
    surSurvol: (b: Bulle | null) => void,
    surClic: (code: string) => void,
  ): Promise<Carte> {
    const url = (nom: string) => new URL(`${import.meta.env.BASE_URL}data/geo/${nom}`, location.href).href
    const gl = new CarteGL({
      container: conteneur,
      bounds: FRANCE,
      fitBoundsOptions: { padding: 12 },
      maxBounds: [[-24, 35], [24, 57]],
      maxZoom: 12,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      // sur téléphone, un doigt fait défiler la page et deux doigts déplacent la carte
      cooperativeGestures: matchMedia('(pointer: coarse)').matches,
      attributionControl: { compact: true, customAttribution: 'Contours IGN, © contributeurs OpenStreetMap' },
      locale: {
        'NavigationControl.ZoomIn': 'Zoomer',
        'NavigationControl.ZoomOut': 'Dézoomer',
        'AttributionControl.ToggleAttribution': 'Afficher les sources',
        'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte',
        'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + molette pour zoomer',
        'CooperativeGesturesHandler.MacHelpText': '⌘ + molette pour zoomer',
        'Map.Title': 'Carte de France',
      },
      style: {
        version: 8,
        sources: {
          departements: { type: 'geojson', data: url('departements.geojson'), promoteId: 'code' },
          regions: { type: 'geojson', data: url('regions.geojson'), promoteId: 'code' },
          communes: { type: 'vector', url: `pmtiles://${url('communes.pmtiles')}`, promoteId: { communes: 'code' } },
          villes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'code' },
        },
        layers: [{ id: 'fond', type: 'background', paint: {} }],
      },
    })
    gl.touchZoomRotate.disableRotation()
    gl.keyboard.disableRotation()
    gl.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    const carte = new Carte(gl)
    for (const [code, { centre, nom }] of Object.entries(meta.cartouches)) {
      const el = document.createElement('span')
      el.className = 'cartouche'
      el.append(Object.assign(document.createElement('span'), { textContent: nom }))
      el.dataset.code = code
      el.setAttribute('aria-hidden', 'true')
      new Marker({ element: el, anchor: 'top', offset: [0, 2] }).setLngLat([centre[0], centre[1] - 0.72]).addTo(gl)
    }
    return new Promise((ok, echec) => {
      gl.once('error', (e) => {
        if (!gl.isStyleLoaded()) echec(e.error)
      })
      gl.once('load', () => {
        carte.poserCalques()
        carte.ecouter(surSurvol, surClic)
        ok(carte)
      })
    })
  }

  private poserCalques(): void {
    const { gl } = this
    gl.addImage('hachures', hachures(jeton('--hachure'), jeton('--gris-carte')), { pixelRatio: 2 })
    for (const niveau of ['communes', 'departements', 'regions'] as const) {
      const { source, sourceLayer } = SOURCES[niveau]
      const base = { source, ...(sourceLayer ? { 'source-layer': sourceLayer } : {}) }
      gl.addLayer({ id: `nc-${niveau}`, type: 'fill', ...base, layout: { visibility: 'none' }, paint: { 'fill-pattern': 'hachures' } })
      gl.addLayer({ id: `aplat-${niveau}`, type: 'fill', ...base, layout: { visibility: 'none' }, paint: {} })
      gl.addLayer({ id: `trait-${niveau}`, type: 'line', ...base, layout: { visibility: 'none' }, paint: {} })
    }
    gl.addLayer({ id: 'limites', type: 'line', source: 'communes', 'source-layer': 'limites', layout: { visibility: 'none' }, paint: {} })
    for (const niveau of ['communes', 'departements', 'regions'] as const) {
      const { source, sourceLayer } = SOURCES[niveau]
      gl.addLayer({
        id: `choix-${niveau}`,
        type: 'line',
        source,
        ...(sourceLayer ? { 'source-layer': sourceLayer } : {}),
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {},
      })
    }
    gl.addLayer({ id: 'villes', type: 'circle', source: 'villes', layout: { visibility: 'none' }, paint: {} })
    this.habiller()
  }

  /** Applique les couleurs du thème (clair ou sombre). */
  habiller(): void {
    const { gl } = this
    const surface = jeton('--surface')
    const encre = jeton('--encre')
    const compare = jeton('--compare')
    gl.updateImage('hachures', hachures(jeton('--hachure'), jeton('--gris-carte')))
    gl.setPaintProperty('fond', 'background-color', surface)
    for (const niveau of ['communes', 'departements', 'regions'] as const) {
      const com = niveau === 'communes'
      gl.setPaintProperty(`trait-${niveau}`, 'line-color', surface)
      gl.setPaintProperty(`trait-${niveau}`, 'line-width', com ? ['interpolate', ['linear'], ['zoom'], 6, 0, 9, 0.6, 11, 1.2] : 1)
      const etat = ['coalesce', ['feature-state', 'choix'], 0] as unknown as ExpressionSpecification
      gl.setPaintProperty(`choix-${niveau}`, 'line-color', ['match', etat, 2, compare, encre])
      gl.setPaintProperty(`choix-${niveau}`, 'line-width', ['match', etat, 1, 3, 2, 3, 3, 1.5, 0])
    }
    gl.setPaintProperty('limites', 'line-color', jeton('--encre-2'))
    gl.setPaintProperty('limites', 'line-width', ['interpolate', ['linear'], ['zoom'], 5, 0.4, 9, 1.2])
    gl.setPaintProperty('limites', 'line-opacity', 0.55)
    gl.setPaintProperty('villes', 'circle-radius', [
      'interpolate', ['linear'], ['zoom'],
      4.5, ['get', 'rayon'],
      10, ['*', 2.6, ['get', 'rayon']],
    ])
    gl.setPaintProperty('villes', 'circle-color', ['get', 'couleur'])
    gl.setPaintProperty('villes', 'circle-opacity', 0.88)
    const choix = ['coalesce', ['feature-state', 'choix'], 0] as unknown as ExpressionSpecification
    gl.setPaintProperty('villes', 'circle-stroke-color', ['match', choix, 1, encre, 2, compare, 3, encre, surface])
    gl.setPaintProperty('villes', 'circle-stroke-width', ['match', choix, 1, 3, 2, 3, 3, 2, 1])
  }

  private ecouter(surSurvol: (b: Bulle | null) => void, surClic: (code: string) => void): void {
    const { gl } = this
    const calques = ['villes', 'aplat-communes', 'aplat-departements', 'aplat-regions']
    const code = (f: MapGeoJSONFeature | undefined) => (f ? String(f.properties.code) : null)
    const enCirconstance = () => (this.niveau === 'communes' && gl.getLayoutProperty('villes', 'visibility') === 'visible')
    for (const id of calques) {
      const valable = () => enCirconstance() === (id === 'villes')
      gl.on('mousemove', id, (ev: MapLayerMouseEvent) => {
        if (!valable()) return
        const c = code(ev.features?.[0])
        this.survoler(c)
        gl.getCanvas().style.cursor = c ? 'pointer' : ''
        surSurvol(c ? { code: c, x: ev.point.x, y: ev.point.y } : null)
      })
      gl.on('mouseleave', id, () => {
        if (!valable()) return
        this.survoler(null)
        gl.getCanvas().style.cursor = ''
        surSurvol(null)
      })
      gl.on('click', id, (ev) => {
        const c = valable() ? code(ev.features?.[0]) : null
        if (c) surClic(c)
      })
    }
  }

  private cible(code: string, niveau = this.niveau) {
    return this.enVilles ? { source: 'villes', id: code } : { ...SOURCES[niveau], id: code }
  }
  private enVilles = false

  private majChoix(code: string): void {
    const choix = code === this.choisis[0] ? 1 : code === this.choisis[1] ? 2 : code === this.survole ? 3 : 0
    this.gl.setFeatureState(this.cible(code), { choix })
  }

  private survoler(code: string | null): void {
    const avant = this.survole
    if (avant === code) return
    this.survole = code
    if (avant) this.majChoix(avant)
    if (code) this.majChoix(code)
  }

  choisir(territoire: string | null, compare: string | null): void {
    const avant = this.choisis
    this.choisis = [territoire, compare]
    for (const c of new Set([...avant, territoire, compare])) if (c) this.majChoix(c)
  }

  private montrer(niveau: Niveau, villes: boolean): void {
    const { gl } = this
    if (niveau !== this.niveau || villes !== this.enVilles) {
      const anciens = [...this.choisis, this.survole]
      this.choisis = [null, null]
      this.survole = null
      for (const c of anciens) if (c) this.majChoix(c)
    }
    this.niveau = niveau
    this.enVilles = villes
    const voir = (id: string, v: boolean) => gl.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none')
    for (const n of ['communes', 'departements', 'regions'] as const) {
      const actif = villes ? n === 'departements' : n === niveau
      voir(`nc-${n}`, actif && !villes)
      voir(`aplat-${n}`, actif)
      voir(`trait-${n}`, actif)
      voir(`choix-${n}`, actif && !villes)
    }
    voir('limites', !villes && niveau === 'communes')
    voir('villes', villes)
  }

  /** Colorie un niveau. Les territoires absents de `classes` restent hachurés. */
  peindre(niveau: Niveau, couleurs: string[], classes: Map<string, Classe>): void {
    const { gl } = this
    this.montrer(niveau, false)
    const gris = jeton('--gris-carte')
    const etat = ['coalesce', ['feature-state', 'k'], -2] as unknown as ExpressionSpecification
    gl.setPaintProperty(`aplat-${niveau}`, 'fill-color', [
      'match', etat, ...couleurs.flatMap((c, i) => [i, c]), gris,
    ] as unknown as ExpressionSpecification)
    // n.c. : l'aplat disparaît et laisse voir les hachures
    gl.setPaintProperty(`aplat-${niveau}`, 'fill-opacity', ['match', etat, -2, 0, 1])
    const { source, sourceLayer } = SOURCES[niveau]
    for (const [id, k] of classes) {
      gl.setFeatureState({ source, ...(sourceLayer ? { sourceLayer } : {}), id }, { k: k === 'nc' ? -2 : k === 'gris' ? -1 : k })
    }
    for (const id of this.actifs[niveau]) {
      if (!classes.has(id)) gl.setFeatureState({ source, ...(sourceLayer ? { sourceLayer } : {}), id }, { k: -2 })
    }
    this.actifs[niveau] = new Set(classes.keys())
  }

  /** Cercles proportionnels (ISF/IFI) sur un fond de départements neutre. */
  dessinerVilles(cercles: Cercle[]): void {
    const { gl } = this
    this.montrer('communes', true)
    gl.setPaintProperty('aplat-departements', 'fill-color', jeton('--gris-carte'))
    gl.setPaintProperty('aplat-departements', 'fill-opacity', 1)
    void (gl.getSource('villes') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      // les grands cercles d'abord, pour que les petits restent visibles et cliquables
      features: [...cercles]
        .sort((a, b) => b.rayon - a.rayon)
        .map((c) => ({
          type: 'Feature',
          properties: { code: c.code, rayon: c.rayon, couleur: c.couleur },
          geometry: { type: 'Point', coordinates: c.centre },
        })),
    })
  }

  private animer = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
  vue(nom: 'france' | 'paris'): void {
    this.gl.fitBounds(nom === 'france' ? FRANCE : PARIS, { padding: 12, animate: this.animer() })
  }
  allerA(centre: [number, number], zoom: number): void {
    this.gl.easeTo({ center: centre, zoom: Math.max(zoom, this.gl.getZoom()), animate: this.animer() })
  }
  redimensionner(): void {
    this.gl.resize()
  }
}
