import { expect, it } from 'vitest'
import { facteurDehors, recalerEtapes } from './lieu'
import type { Etape } from './programme'

it('CP dehors : utilisée seulement au-delà de 3 % d’écart', () => {
  expect(facteurDehors(235)).toBe(1)
  expect(facteurDehors(235, 240)).toBe(1)
  expect(facteurDehors(235, 250)).toBeCloseTo(250 / 235)
  expect(facteurDehors(235, 220)).toBeCloseTo(220 / 235)
})

it('watts recalés pour dehors, répétitions comprises, efforts à fond intacts', () => {
  const etapes = [
    { libelle: 'Z2', debutSec: 0, dureeSec: 600, w: 155, wMin: 145, wMax: 165 },
    { libelle: '3 × 2′', debutSec: 600, dureeSec: 540, w: 235, repetition: { fois: 3, etapes: [{ libelle: 'Effort', dureeSec: 120, w: 235 }, { libelle: 'Sprint', dureeSec: 10 }] } },
  ] as Etape[]
  const r = recalerEtapes(etapes, 1.06)
  expect([r[0].w, r[0].wMin, r[0].wMax]).toEqual([165, 154, 175])
  expect(r[1].repetition!.etapes[0].w).toBe(250)
  expect(r[1].repetition!.etapes[1].w).toBeUndefined()
  expect(recalerEtapes(etapes, 1)).toBe(etapes)
})
