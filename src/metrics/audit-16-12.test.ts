import { describe, expect, it } from 'vitest'
import { kjEstime, sansDoublons } from './saison'
import { reechantillonner1Hz } from './puissance'
import { estimerCp } from '../modules/entrainement/analyse/estimerCp'
import { epreuveDuTitre } from '../modules/entrainement/plan/epreuve'

// Tests ajoutés à l'audit du 16/12/2026 (fonctions de calcul qui n'en avaient pas)

describe('kjEstime', () => {
  it('sans FC : 55 % de la CP sur la durée', () => {
    expect(kjEstime({ dureeSec: 3600, fcRepos: 50, fcMax: 190, cpW: 300 })).toBe(Math.round((300 * 0.55 * 3600) / 1000))
  })
  it('avec FC : la part de réserve, bornée entre 35 et 95 %', () => {
    // réserve (120 − 50) / (190 − 50) = 0,5
    expect(kjEstime({ dureeSec: 3600, fcMoy: 120, fcRepos: 50, fcMax: 190, cpW: 300 })).toBe(540)
    expect(kjEstime({ dureeSec: 3600, fcMoy: 55, fcRepos: 50, fcMax: 190, cpW: 300 })).toBe(Math.round(300 * 0.35 * 3.6))
    expect(kjEstime({ dureeSec: 3600, fcMoy: 200, fcRepos: 50, fcMax: 190, cpW: 300 })).toBe(Math.round(300 * 0.95 * 3.6))
  })
})

describe('sansDoublons', () => {
  it('deux sorties à moins de 10 min d’écart comptent une fois (la plus grosse)', () => {
    const r = sansDoublons([
      { id: 'a', debut: '2026-12-01T10:00:00Z', kj: 500 },
      { id: 'b', debut: '2026-12-01T10:05:00Z', kj: 700 },
      { id: 'c', debut: '2026-12-01T15:00:00Z', kj: 300 },
    ])
    expect(r.map((s) => s.id)).toEqual(['b', 'c'])
  })
})

describe('reechantillonner1Hz', () => {
  it('un point toutes les 3 s : la valeur est tenue (pas de 0 W entre deux points)', () => {
    expect(reechantillonner1Hz([0, 3, 6], [200, 210, 220])).toEqual([200, 200, 200, 210, 210, 210, 220])
  })
  it('une pause de plus de 5 s : des 0, sauf si on retire les pauses', () => {
    expect(reechantillonner1Hz([0, 10], [200, 100])).toEqual([200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100])
    expect(reechantillonner1Hz([0, 10], [200, 100], true)).toEqual([200, 100])
  })
})

describe('estimerCp', () => {
  // Efforts tirés d'un modèle exact CP = 300 W, W′ = 20 kJ
  const w = (d: number) => 300 + 20_000 / d
  const seance = (date: string, meilleurs: Record<number, number>) => ({ sport: 'velo', date, meilleurs })
  it('retrouve la CP avec les efforts de 3, 7 et 12 min des 6 dernières semaines', () => {
    expect(estimerCp([seance('2026-12-10', { 180: w(180), 420: w(420), 720: w(720) })], '2026-12-16')).toBe(300)
  })
  it('ignore les efforts de plus de 6 semaines', () => {
    expect(estimerCp([seance('2026-10-01', { 180: w(180), 420: w(420), 720: w(720) })], '2026-12-16')).toBeUndefined()
  })
})

describe('epreuveDuTitre', () => {
  it('lit l’épreuve dans le titre de la course', () => {
    expect(epreuveDuTitre('COURSE A · XCO Mérindol')).toBe('xco')
    expect(epreuveDuTitre('Course · Short track')).toBe('xcc')
    expect(epreuveDuTitre('Course · Marathon VTT')).toBe('xcm')
    expect(epreuveDuTitre('Cyclosportive des Alpes')).toBe('cyclo')
    expect(epreuveDuTitre('Course FFC')).toBe('en-ligne')
  })
})
