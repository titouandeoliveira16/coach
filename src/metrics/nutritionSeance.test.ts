import { describe, expect, it } from 'vitest'
import { conseilsSeance, palierApres, palierVentre } from './nutritionSeance'

describe('glucides pendant la séance (relecture du 6/12/2026)', () => {
  it('Z2 courte : de l’eau ; 30 g si une autre séance dure le même jour', () => {
    const c = conseilsSeance({ sport: 'velo', dureeMin: 75, intensite: 'basse', homeTrainer: false })
    expect(c.glucides).toBe(0)
    expect(c.eauL).toBe(0)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 75, intensite: 'basse', rechargeRapide: true }).glucides).toBe(30)
  })
  it('intensité d’1 h et test : 30 g en tout, protéines après', () => {
    const c = conseilsSeance({ sport: 'velo', dureeMin: 60, intensite: 'haute' })
    expect(c.glucides).toBe(30)
    expect(c.gph).toBeUndefined()
    expect(c.apres).toMatch(/protéines/)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 65, intensite: 'moyenne', test: true }).glucides).toBe(30)
  })
  it('1 h 30 à 2 h 30, ou intensité d’1 h 15 et plus : 60 g/h, à partir de la 20e minute', () => {
    const c = conseilsSeance({ sport: 'velo', dureeMin: 90, intensite: 'moyenne' })
    expect(c.gph).toBe(60)
    expect(c.glucides).toBe(70)
    expect(c.sel).toBe(true)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 120, intensite: 'basse' }).glucides).toBe(100)
  })
  it('plus de 2 h 30 : le palier de ventre, jusqu’à 90 g/h, sans saut à 2 h 30', () => {
    expect(conseilsSeance({ sport: 'velo', dureeMin: 180, intensite: 'basse' }).gph).toBe(60)
    const c = conseilsSeance({ sport: 'velo', dureeMin: 180, intensite: 'basse', palier: 70 })
    expect(c.glucides).toBe(185)
    expect(c.fructose).toBe(true)
    expect(c.eauL).toBe(2)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 300, intensite: 'basse', palier: 90 }).gph).toBe(90)
    const a = conseilsSeance({ sport: 'velo', dureeMin: 150, intensite: 'basse' }).glucides
    const b = conseilsSeance({ sport: 'velo', dureeMin: 151, intensite: 'basse' }).glucides
    expect(b - a).toBeLessThan(5)
  })
  it('jamais plus que le palier ; course longue : le palier, au moins 60 g/h', () => {
    expect(conseilsSeance({ sport: 'velo', dureeMin: 120, intensite: 'basse', palier: 50 }).gph).toBe(50)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 300, intensite: 'haute', epreuve: 'cyclo', palier: 80 }).gph).toBe(80)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 240, intensite: 'haute', epreuve: 'en-ligne', palier: 40 }).gph).toBe(60)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 30, intensite: 'haute', epreuve: 'xcc' }).glucides).toBe(0)
    expect(conseilsSeance({ sport: 'velo', dureeMin: 90, intensite: 'haute', epreuve: 'xco' }).gph).toBe(60)
  })
  it('après : 0,3 g/kg de protéines, recharge rapide si une autre séance dure le même jour', () => {
    const c = conseilsSeance({ sport: 'velo', dureeMin: 60, intensite: 'haute', kg: 70, rechargeRapide: true })
    expect(c.apres).toMatch(/≈ 20 g de protéines/)
    expect(c.apres).toMatch(/70 g de glucides par heure pendant 4 h/)
  })
})

describe('palier de ventre', () => {
  const longue = { prevus: 185, gph: 70 }
  it('aucun souci à son palier : +10 ; gêné : pareil ; mal : −10', () => {
    expect(palierApres(70, { ...longue, pris: 190, ventre: 'ok' })).toEqual({ palier: 80, cas: 'monte' })
    expect(palierApres(70, { ...longue, pris: 185, ventre: 'moy' })).toEqual({ palier: 70, cas: 'gene' })
    expect(palierApres(70, { ...longue, pris: 150, ventre: 'mal' })).toEqual({ palier: 60, cas: 'mal' })
  })
  it('moins de 90 % ou rien pris : rien ne change ; sous le palier : pas de montée', () => {
    expect(palierApres(70, { ...longue, pris: 110, ventre: 'ok' }).cas).toBe('court')
    expect(palierApres(70, { ...longue, pris: 0 })).toEqual({ palier: 70, cas: 'rien' })
    expect(palierApres(80, { prevus: 100, gph: 60, pris: 100, ventre: 'ok' })).toEqual({ palier: 80, cas: 'reste' })
    expect(palierApres(80, { prevus: 30, pris: 30, ventre: 'ok' }).palier).toBe(80)
  })
  it('départ 60, entre 40 et 90', () => {
    expect(palierVentre([])).toBe(60)
    const ok = (gph: number) => ({ prevus: 100, gph, pris: 100, ventre: 'ok' as const })
    expect(palierVentre([ok(60), ok(70), ok(80), ok(90), ok(90)])).toBe(90)
    const mal = { prevus: 100, gph: 60, pris: 50, ventre: 'mal' as const }
    expect(palierVentre([mal, mal, mal])).toBe(40)
  })
})
