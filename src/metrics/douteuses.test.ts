import { describe, expect, it } from 'vitest'
import { decaler, valeursDouteuses } from './vfc'
import { mesureUtile } from '../modules/entrainement/forme/donnees'

const base = (n: number, vfc: number, fc: number) =>
  Array.from({ length: n }, (_, i) => ({ date: decaler('2026-12-26', -n + i), vfcMs: vfc + (i % 5), fcRepos: fc }))

describe('valeurs douteuses de la nuit', () => {
  it('VFC sous 60 % de l’habitude : question posée', () => {
    const d = valeursDouteuses([...base(30, 88, 47), { date: '2026-12-26', vfcMs: 44, fcRepos: 51 }], '2026-12-26')
    expect(d).toEqual([{ cle: 'vfcMs', valeur: 44, habitude: 90 }])
  })
  it('baisse ordinaire, ou base trop courte : rien', () => {
    expect(valeursDouteuses([...base(30, 88, 47), { date: '2026-12-26', vfcMs: 70, fcRepos: 55 }], '2026-12-26')).toEqual([])
    expect(valeursDouteuses([...base(10, 88, 47), { date: '2026-12-26', vfcMs: 30 }], '2026-12-26')).toEqual([])
  })
  it('pouls au repos 15 bpm au-dessus : question posée', () => {
    expect(valeursDouteuses([...base(30, 88, 47), { date: '2026-12-26', vfcMs: 85, fcRepos: 63 }], '2026-12-26').map((x) => x.cle)).toEqual(['fcRepos'])
  })
  it('erreur signalée : la valeur est ignorée tant qu’elle n’a pas changé', () => {
    const m = { date: '2026-12-26', vfcMs: 44, fcRepos: 51, erreur: { vfcMs: 44 }, modifieLe: '' }
    expect(mesureUtile(m).vfcMs).toBeUndefined()
    expect(mesureUtile(m).fcRepos).toBe(51)
    expect(mesureUtile({ ...m, vfcMs: 80 }).vfcMs).toBe(80)
  })
})
