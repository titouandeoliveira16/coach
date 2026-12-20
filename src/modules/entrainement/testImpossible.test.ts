import { describe, expect, it } from 'vitest'
import { testImpossible, cpDuDernierTest } from './calculs'

describe('test CP impossible (audit du 18/11/2026)', () => {
  it('refuse une CP au-dessus de la puissance de 12 min', () => {
    expect(testImpossible([{ dureeSec: 720, puissanceW: 305 }, { dureeSec: 420, puissanceW: 300 }, { dureeSec: 180, puissanceW: 300 }])).toBeDefined()
  })
  it('accepte un test cohérent', () => {
    expect(testImpossible([{ dureeSec: 720, puissanceW: 280 }, { dureeSec: 420, puissanceW: 300 }, { dureeSec: 180, puissanceW: 360 }])).toBeUndefined()
  })
})

describe('cpDuDernierTest (20/12/2026)', () => {
  const ligne = (sec: number, w: number, fait = sec) => ({ aFond: true, prevuSec: sec, faitSec: fait, w })
  it('lit le 3′ et le 12′ du dernier test', () => {
    const s = [
      { date: '2026-12-19', titre: 'Test CP · 3′ + 12′', controle: { lignes: [ligne(180, 350), ligne(720, 274)] } },
      { date: '2026-12-18', titre: 'Endurance Z2', controle: { lignes: [] } },
    ]
    expect(cpDuDernierTest(s, '2026-12-20')).toEqual({ date: '2026-12-19', p3: 350, p12: 274, cpW: 249 })
  })
  it('rien si un effort n’a pas été tenu, ou si le test date de plus de 14 jours', () => {
    expect(cpDuDernierTest([{ date: '2026-12-19', titre: 'Test CP', controle: { lignes: [ligne(180, 350), ligne(720, 274, 400)] } }], '2026-12-20')).toBeUndefined()
    expect(cpDuDernierTest([{ date: '2026-11-30', titre: 'Test CP', controle: { lignes: [ligne(180, 350), ligne(720, 274)] } }], '2026-12-20')).toBeUndefined()
  })
})
