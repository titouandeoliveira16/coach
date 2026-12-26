import { expect, it } from 'vitest'
import { effortsApresTravail, indiceDurabilite } from './durabilite'
import { efficaciteStable } from './efficacite'

it('efforts après travail : 5′ et 20′ après 10, 20, 30 kJ/kg', () => {
  // 70 kg : 700 kJ = 10 kJ/kg ; 3 h à 200 W = 2 160 kJ ≈ 30,9 kJ/kg, puis 5′ à 300 W
  const w = [...new Array(3 * 3600).fill(200), ...new Array(300).fill(300)]
  const r = effortsApresTravail(w, 70)!
  expect(r['10']['300']).toBe(300)
  expect(r['30']['300']).toBe(300)
  expect(r['30']['1200']).toBeUndefined()
  expect(r['10']['1200']).toBeGreaterThan(200)
  expect(effortsApresTravail(w)).toBeUndefined()
})

it('indice : seulement les vrais efforts tardifs', () => {
  const s: Parameters<typeof indiceDurabilite>[0] = [
    { date: '2026-12-01', meilleurs: { '300': 320, '1200': 260 } },
    { date: '2026-12-08', meilleurs: { '300': 300 }, apresTravail: { '20': { '300': 290, '1200': 180 } } },
  ]
  const l = indiceDurabilite(s)
  expect(l).toHaveLength(1)
  expect(l[0]).toMatchObject({ seuil: 20, duree: 300, frais: 320, apres: 290 })
  expect(Math.round(l[0].pct)).toBe(91)
})

it('efficacité stable : partie d’endurance entre la 10e et la 70e minute', () => {
  const w = new Array(4800).fill(160)
  const fc = new Array(4800).fill(130)
  const r = efficaciteStable(w, fc, 240)!
  expect(r.ef).toBeCloseTo(160 / 130, 3)
  expect(r.sec).toBe(3600)
  expect(efficaciteStable(w.slice(0, 1500), fc.slice(0, 1500), 240)).toBeUndefined()
})
