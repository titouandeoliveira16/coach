import { describe, expect, it } from 'vitest'
import { memeEnregistrement } from './donnees'

describe('memeEnregistrement', () => {
  it('la sortie de jeudi renvoyée vendredi (Tom, 1/1/2027) : même durée, kJ, distance', () => {
    expect(memeEnregistrement({ sport: 'velo', dureeSec: 6158, kj: 1025, distanceKm: 55.28 }, { sport: 'velo', dureeSec: 6160, kj: 1025, distanceKm: 55.29 })).toBe(true)
  })
  it('deux Z2 du même format restent deux séances', () => {
    expect(memeEnregistrement({ sport: 'velo', dureeSec: 2412, kj: 404, distanceKm: 18.28 }, { sport: 'velo', dureeSec: 2715, kj: 409, distanceKm: 18.05 })).toBe(false)
    expect(memeEnregistrement({ sport: 'velo', dureeSec: 2700, kj: 404, distanceKm: 18.3 }, { sport: 'velo', dureeSec: 2700, kj: 420, distanceKm: 18.3 })).toBe(false)
  })
})
