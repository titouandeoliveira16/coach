import { describe, expect, it } from 'vitest'
import { fusionner, kjDe, sontDoublons } from './donnees'
import { fusionnerEnchainement } from './enchainements'
import type { Seance } from '../types'

const base: Seance = { id: 'a', date: '2026-12-16', sport: 'velo', dureeSec: 3600, source: 'intervals' }

describe('import des séances : audit du 16/12/2026', () => {
  it('la fusion garde tes glucides, « sans ceinture » et « en réserve »', () => {
    const montre: Seance = { ...base, id: 'm', glucidesEffort: { pris: 60 } as Seance['glucidesEffort'], sansCeinture: true, reserve: 'moyen', rpe: 4 }
    const zwift: Seance = { ...base, id: 'z', zwift: true, kj: 700 }
    const f = fusionner(zwift, montre)
    expect(f.glucidesEffort).toEqual({ pris: 60 })
    expect(f.sansCeinture).toBe(true)
    expect(f.reserve).toBe('moyen')
    expect(f.rpe).toBe(4)
  })
  it('un enchaînement garde la marque Zwift et le contrôle de la partie Zwift', () => {
    const echauffement: Seance = { ...base, id: 'e', debut: '2026-12-16T17:00:00Z', dureeSec: 900 }
    const zwift: Seance = { ...base, id: 'z', debut: '2026-12-16T17:16:00Z', zwift: true, controle: { lignes: [] } }
    const f = fusionnerEnchainement(echauffement, zwift)
    expect(f.zwift).toBe(true)
    expect(f.controle).toEqual({ lignes: [] })
  })
  it('« Faite : saisir » puis la sortie importée : un seul doublon, quelle que soit la durée', () => {
    const manuelle = { ...base, id: 'x', source: 'manuel', dureeSec: 7200, prevueId: 'p' }
    const importee = { ...base, id: 'y', debut: '2026-12-16T17:00:00Z', dureeSec: 5640 }
    expect(sontDoublons(importee, manuelle)).toBe(true)
  })
  it('sortie sans capteur : kJ estimés avec la FC', () => {
    expect(kjDe({ sport: 'velo', dureeSec: 3600, fcMoy: 140 }, { fcRepos: 50, fcMax: 190, cpW: 250 })).toBeGreaterThan(400)
    expect(kjDe({ sport: 'velo', dureeSec: 3600, kj: 600 }, { fcRepos: 50, fcMax: 190 })).toBe(600)
  })
})
