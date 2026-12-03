import { describe, expect, it } from 'vitest'
import { construireIntervalles, construireTest, construireZ2, formatDe } from '../../../metrics/programme'
import { dureeIntervals, texteIntervals } from './envoi'

describe('envoi vers Intervals.icu', () => {
  it('durées au format Intervals', () => {
    expect(dureeIntervals(30)).toBe('30s')
    expect(dureeIntervals(600)).toBe('10m')
    expect(dureeIntervals(90)).toBe('1m30s')
    expect(dureeIntervals(6000)).toBe('1h40m')
  })
  it('une ligne par étape, watts absolus, « freeride » pour les efforts à fond, pas de chiffres dans les libellés', () => {
    const z2 = texteIntervals(construireZ2(45, 180).velo.etapes!)
    expect(z2.split('\n')).toEqual([
      '- Mise en route progressive 5m 160w',
      '',
      '3x',
      '- Endurance 9m 180w',
      '- Récup souple 1m 135w',
      '',
      '- Endurance régulière 7m 180w',
      '- Retour au calme 3m 160w',
    ])
    const test = texteIntervals(construireTest(260).velo.etapes!)
    expect(test).toMatch(/12m freeride/)
    expect(test).not.toMatch(/\d+'/)
  })
  it('repère de cadence envoyé sur les efforts, pas sur la Z2', () => {
    const ss = texteIntervals(construireIntervalles(formatDe('sweet-spot')!, 0, 260, 0).velo.etapes!)
    expect(ss).toMatch(/15m 235w 90rpm/)
    expect(texteIntervals(construireZ2(60, 180).velo.etapes!)).not.toMatch(/rpm/)
  })
  it('séries envoyées en boucles « Nx » (3/12/2026 : moins de lignes sur Zwift et Garmin), sans décimales', () => {
    const v = texteIntervals(construireIntervalles(formatDe('30-15')!, 0, 235, 0).velo.etapes!)
    expect(v).toMatch(/^\d+x$/m)
    // Séries complètes (3/12/2026) : 10x deux fois, plus de « 9x » suivi d'un effort seul
    expect(v.match(/^10x$/gm)).toHaveLength(2)
    expect(v).not.toMatch(/^9x$/m)
    expect(v.match(/- Effort 30s 280w/g)).toHaveLength(2)
    const z = construireZ2(62.9999999, 160, { n: 6, sec: 10 })
    expect(z.dureeMin).toBe(63)
    const t = texteIntervals(z.velo.etapes!)
    expect(t).toMatch(/- Sprint à fond 10s freeride 110rpm/)
    expect(t).not.toMatch(/\d+\.\d/)
  })
})
