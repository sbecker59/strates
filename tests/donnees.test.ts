import { describe, expect, it } from 'vitest'
import { avecTotal, classe, echelleEvolution, fmt, part } from '../src/donnees'
import { comparables, DEFAUT, departsPossibles, depuisHash, normaliser, versHash } from '../src/etat'

describe('part des foyers', () => {
  it('calcule la part sur le total', () => {
    expect(part(avecTotal([1, 1, 2, 0, 0, 0, 0, 4]), 7)).toBe(50)
    expect(part(avecTotal([1, 1, 2, 0, 0, 0, 0, 4]), 3)).toBe(0)
  })
  it('ne lit jamais un n.c. comme un zéro', () => {
    expect(part([10, null, 5, 5, 5, 5, 5, 5, 50], 1)).toBeNull()
    expect(part([10, 5, 5, 5, 5, 5, 5, 5, null], 1)).toBeNull()
    expect(part(null, 1)).toBeNull()
  })
  it('distingue un détail non publié d’un n.c.', () => {
    expect(part(480, 1)).toBeUndefined()
    expect(part(undefined, 1)).toBeUndefined()
  })
})

describe('classes', () => {
  it('range une valeur égale à une borne dans la classe supérieure', () => {
    expect([0.5, 1, 1.5, 2, 9].map((v) => classe(v, [1, 2]))).toEqual([0, 1, 1, 2, 2])
  })
  it('garde zéro dans la classe neutre quand les évolutions vont dans les deux sens', () => {
    const e = echelleEvolution([-4, -2, -1, 0, 1, 2, 4])
    expect(e.sens).toBe('mixte')
    expect(classe(0, e.bornes)).toBe(3)
  })
  it('passe à une seule teinte quand tout monte ou tout baisse', () => {
    const v = Array.from({ length: 100 }, (_, i) => 2 + i / 25)
    expect(echelleEvolution(v).sens).toBe('hausse')
    expect(echelleEvolution(v.map((x) => -x)).sens).toBe('baisse')
    const { bornes } = echelleEvolution(v)
    expect(bornes).toEqual(bornes.toSorted((a, b) => a - b))
  })
})

describe('ruptures de série', () => {
  it('interdit de comparer ISF et IFI, et Filosofi 2023 aux années précédentes', () => {
    expect(comparables('isf', 2017, 2018)).toBe(false)
    expect(comparables('vie', 2021, 2023)).toBe(false)
    expect(departsPossibles('vie', 'departements', 2023)).toEqual([])
    expect(departsPossibles('vie', 'communes', 2023)).toEqual([])
    expect(departsPossibles('foyers', 'departements', 2017)).toEqual([2015, 2016])
  })
  it('retire une évolution devenue impossible', () => {
    expect(normaliser({ ...DEFAUT, couche: 'vie', mesure: 0, annee: 2023, depuis: 2015 }).depuis).toBeNull()
  })
})

describe('lien partagé', () => {
  it('fait l’aller-retour', () => {
    const e = normaliser({ ...DEFAUT, depuis: 2016, territoire: '2A', compare: '974' })
    expect(depuisHash(versHash(e))).toEqual(e)
  })
  it('résiste à un lien invalide', () => {
    expect(depuisHash('#c=xx&n=yy&m=99&a=1800&t=<b>&d=abc')).toEqual({ ...DEFAUT, mesure: 0, annee: 2015 })
  })
})

it('formate avec des espaces insécables lisibles', () => {
  expect(fmt.entier(1234567)).toBe('1 234 567')
})
