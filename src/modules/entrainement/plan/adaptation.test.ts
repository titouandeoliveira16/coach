import { describe, expect, it } from 'vitest'
import { adapterDuJour, unEffortRaccourci } from './adaptation'
import type { SeancePrevue } from '../types'

const seuil = (etapes: SeancePrevue['velo'] extends infer V ? V extends { etapes?: infer E } ? E : never : never): SeancePrevue => ({
  id: 'p', date: '2026-12-16', sport: 'velo', type: 'Seuil', titre: '1 × 30′ seuil', dureeMin: 60, statut: 'prevue', intensite: 'haute',
  origine: 'auto', priorite: 'normale',
  velo: { cpW: 250, fixe: true, cibleW: 230, famille: 'seuil', etapes },
} as SeancePrevue)

const etapes = [
  { debutSec: 0, dureeSec: 900, libelle: 'Échauffement', w: 150 },
  { debutSec: 900, dureeSec: 1800, libelle: 'Seuil 30′', w: 230 },
  { debutSec: 2700, dureeSec: 900, libelle: 'Retour au calme', w: 140 },
]

describe('feu du jour : audit du 16/12/2026', () => {
  it('un seul effort au feu orange : raccourci d’un tiers, mêmes watts', () => {
    const r = unEffortRaccourci(etapes, 250)!
    expect(r.avant).toBe(30)
    expect(r.apres).toBe(20)
    expect(r.etapes[1]).toMatchObject({ dureeSec: 1200, w: 230, libelle: 'Seuil 20′' })
    const a = adapterDuJour(seuil(etapes), 'orange')
    expect(a.modifiee).toBe(true)
    expect(a.titre).toBe('1 × 20′ seuil')
  })
  it('feu rouge : la version a son propre titre', () => {
    expect(adapterDuJour(seuil(etapes), 'rouge').titre).toMatch(/^Endurance basse/)
  })
  it('malade : repos, sans déroulé', () => {
    const a = adapterDuJour(seuil(etapes), 'rouge', true)
    expect(a.etapes).toBeUndefined()
    expect(a.titre).toBe('Repos (malade)')
  })
  it('reprise après maladie : 45 min au plus, même feu vert', () => {
    const a = adapterDuJour({ ...seuil(etapes), dureeMin: 120 }, 'vert', false, true)
    expect(a.etapes?.[0].dureeSec).toBe(45 * 60)
  })
})
