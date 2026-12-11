import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import type { Seance } from '../types'
import { aGarder, fusionner, richesse, sontDoublons } from './donnees'

const base: Seance = { id: 'a', date: '2026-10-20', sport: 'velo', dureeSec: 7200, debut: '2026-10-20T08:00:00Z', source: 'intervals', idExterne: 'i1' }

describe('doublons', () => {
  it('montre et compteur lancés à 6 min d’écart = même sortie', () => {
    expect(sontDoublons(base, { ...base, id: 'b', idExterne: 'i2', debut: '2026-10-20T08:06:00Z', dureeSec: 6900 })).toBe(true)
  })
  it('deux séances le même jour sans chevauchement ≠ doublon', () => {
    expect(sontDoublons(base, { ...base, id: 'b', idExterne: 'i2', debut: '2026-10-20T17:00:00Z', dureeSec: 3600 })).toBe(false)
  })
  it('sports différents ≠ doublon', () => {
    expect(sontDoublons(base, { ...base, id: 'b', idExterne: 'i2', sport: 'course' })).toBe(false)
  })
  it('un id déjà fusionné est reconnu', () => {
    expect(sontDoublons({ ...base, autresIds: ['i9'] }, { ...base, id: 'b', idExterne: 'i9', debut: undefined })).toBe(true)
  })
  it('fusion : données de la plus riche, ressenti conservé, ids gardés', () => {
    const riche: Seance = { ...base, id: 'b', idExterne: 'i2', kj: 900, tempsZones: [1, 2, 3, 4, 5] }
    const pauvre: Seance = { ...base, rpe: 3, sensations: 4 }
    expect(richesse(riche)).toBeGreaterThan(richesse(pauvre))
    const f = fusionner(riche, pauvre)
    expect(f).toMatchObject({ id: 'b', kj: 900, rpe: 3, sensations: 4, autresIds: ['i1'] })
  })
  it('compteur (watts, sans cœur) + montre (cœur) : la fusion garde les watts et le cœur (16/11/2026)', () => {
    const compteur: Seance = { ...base, id: 'b', idExterne: 'i2', kj: 900, fcMoy: undefined, tempsZones: undefined }
    const montre: Seance = { ...base, fcMoy: 142, fcMax: 171, tempsZones: [600, 1800, 300, 60, 0] }
    const f = fusionner(compteur, montre)
    expect(f).toMatchObject({ kj: 900, fcMoy: 142, fcMax: 171, tempsZones: [600, 1800, 300, 60, 0] })
  })
  it('montre (watts + cœur) arrêtée à 30 min, Zwift (watts) jusqu’à 40 : Zwift gardé, sans le cœur partiel (9/12/2026)', () => {
    const montre: Seance = { ...base, id: 'm', idExterne: 'i1', dureeSec: 1800, kj: 350, fcMoy: 150, fcMax: 175, tempsZones: [1, 2, 3, 4, 5], distanceKm: 15 }
    const zwift: Seance = { ...base, id: 'z', idExterne: 'i2', debut: '2026-10-20T08:01:00Z', dureeSec: 2400, kj: 420, distanceKm: 20 }
    expect(richesse(montre)).toBeGreaterThan(richesse(zwift))
    const [g, a] = aGarder(montre, zwift)
    expect(g.id).toBe('z')
    const f = fusionner(g, a)
    expect(f).toMatchObject({ id: 'z', kj: 420, dureeSec: 2400, distanceKm: 20, autresIds: ['i1'] })
    expect(f.fcMoy).toBeUndefined()
    expect(f.tempsZones).toBeUndefined()
  })
  it('la plus longue sans watts ne remplace pas une version avec watts', () => {
    const montre: Seance = { ...base, id: 'm', dureeSec: 2400, fcMoy: 140 }
    const compteur: Seance = { ...base, id: 'c', idExterne: 'i2', dureeSec: 2000, kj: 400 }
    expect(aGarder(montre, compteur)[0].id).toBe('c')
  })
  it('même durée à 2 min près : la plus riche, comme avant', () => {
    const a: Seance = { ...base, id: 'a', dureeSec: 2400, kj: 400 }
    const b: Seance = { ...base, id: 'b', idExterne: 'i2', dureeSec: 2460, kj: 400, fcMoy: 140, tempsZones: [1, 2, 3, 4, 5] }
    expect(aGarder(a, b)[0].id).toBe('b')
  })
  it('Zwift toujours gardé, même plus court que la montre oubliée (11/12/2026)', () => {
    const montre: Seance = { ...base, id: 'm', idExterne: 'i1', dureeSec: 3240, kj: 414, fcMoy: 140, tempsZones: [1, 2, 3, 4, 5] }
    const zwift: Seance = { ...base, id: 'z', idExterne: 'i2', dureeSec: 2400, kj: 380, zwift: true }
    expect(aGarder(montre, zwift)[0].id).toBe('z')
    expect(aGarder(zwift, montre)[0].id).toBe('z')
  })
})
