import { describe, expect, it } from 'vitest'
import { lireFraicheur, partsCharge, tssEtapes } from './charge'

describe('charge prévue et parts (10/12/2026)', () => {
  it('1 h à la CP = 100, 1 h à 66 % ≈ 44 (facile)', () => {
    expect(tssEtapes([{ dureeSec: 3600, w: 250 }], 250)).toMatchObject({ total: 100, intensite: 100 })
    const z2 = tssEtapes([{ dureeSec: 3600, w: 165 }], 250)
    expect(Math.round(z2.total)).toBe(44)
    expect(z2.intensite).toBe(0)
    expect(tssEtapes(undefined, 250).total).toBe(0)
  })
  it('séance faite : la part d’intensité suit le temps au-dessus de 70 % de la CP', () => {
    expect(partsCharge(60)).toEqual({ facile: 60, intensite: 0 })
    const p = partsCharge(80, [3000, 600, 600])
    expect(p.facile + p.intensite).toBeCloseTo(80)
    expect(p.intensite).toBeGreaterThan(p.facile)
  })
  it('fraîcheur en mots', () => {
    expect(lireFraicheur(-25).mot).toBe('très chargé')
    expect(lireFraicheur(-8).mot).toBe('un peu chargé')
    expect(lireFraicheur(0).mot).toBe('équilibré')
    expect(lireFraicheur(12).mot).toBe('frais')
  })
})
