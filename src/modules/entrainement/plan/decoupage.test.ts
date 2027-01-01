import { describe, expect, it } from 'vitest'
import type { Etape } from '../../../metrics/programme'
import { decouperSeance, lignesPartie } from './lignesDeroule'

const h = (s: number) => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
const Z2 = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2' }

// Sortie longue + 3 × 20′ au 1er seuil (saison du 3/1/2027)
const longue: Etape[] = [
  { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
  { w: 155, libelle: '2 × (9′ + 1′)', debutSec: 300, dureeSec: 1200, repetition: { fois: 2, etapes: [{ ...Z2, dureeSec: 540 }, { w: 115, libelle: 'Souple', dureeSec: 60 }] } },
  { ...Z2, debutSec: 1500, dureeSec: 240 },
  { w: 180, libelle: '3 × (20′ + 5′)', debutSec: 1740, dureeSec: 4500, repetition: { fois: 3, etapes: [{ w: 180, wMin: 175, wMax: 185, libelle: '1er seuil', dureeSec: 1200 }, { ...Z2, dureeSec: 300 }] } },
  { ...Z2, debutSec: 6240, dureeSec: 240 },
  { w: 115, libelle: 'Souple', debutSec: 6480, dureeSec: 60 },
  { ...Z2, debutSec: 6540, dureeSec: 540 },
  { ...Z2, debutSec: 7080, dureeSec: 240 },
  { w: 140, libelle: 'Retour au calme', debutSec: 7320, dureeSec: 180 },
]

describe('decouperSeance', () => {
  it('sortie longue : le cœur est le 3 × 20′, la Z2 avant et après est regroupée', () => {
    const d = decouperSeance(longue)!
    expect(d.coeur).toHaveLength(1)
    expect(d.avant).toHaveLength(3)
    const avant = lignesPartie(d.avant, h)
    expect(avant.map((l) => [l.libelle, l.dureeSec / 60, l.souples])).toEqual([['Mise en route', 5, undefined], ['Z2', 24, '1′ souple toutes les 10′']])
    const apres = lignesPartie(d.apres, h)
    expect(apres.map((l) => [l.libelle, l.dureeSec / 60, l.souples])).toEqual([['Z2', 18, '1′ souple à 1h48'], ['Retour au calme', 3, undefined]])
  })
  it('seuil : l’échauffement 3 × 2′ n’est pas le cœur du 5 × 5′', () => {
    const e: Etape[] = [
      { w: 125, libelle: 'Échauffement', debutSec: 0, dureeSec: 300 }, { w: 155, libelle: 'Échauffement', debutSec: 300, dureeSec: 300 },
      { w: 235, libelle: '3 × 2′', debutSec: 600, dureeSec: 540, repetition: { fois: 3, etapes: [{ w: 235, libelle: 'Seuil', dureeSec: 120 }, { w: 130, libelle: 'Souple', dureeSec: 60 }] } },
      { ...Z2, debutSec: 1140, dureeSec: 120 },
      { w: 240, libelle: '5 × 5′', debutSec: 1260, dureeSec: 2400, repetition: { fois: 5, etapes: [{ w: 240, libelle: 'Seuil', dureeSec: 300 }, { w: 120, libelle: 'Souple', dureeSec: 180 }] } },
      { w: 130, libelle: 'Retour au calme', debutSec: 3660, dureeSec: 240 },
    ]
    const d = decouperSeance(e)!
    expect(d.coeur.map((x) => x.libelle)).toEqual(['5 × 5′'])
    const avant = lignesPartie(d.avant, h)
    expect(avant.map((l) => [l.libelle, l.dureeSec / 60, l.w, l.wFin])).toEqual([['Échauffement', 10, 125, 155], ['3 × 2′', 9, undefined, undefined], ['Z2', 2, 155, undefined]])
  })
  it('deux séries de VO2 séparées par de la Z2 : les deux dans le cœur', () => {
    const serie = (debutSec: number): Etape => ({ w: 290, libelle: '11 × 30/15', debutSec, dureeSec: 495, repetition: { fois: 11, etapes: [{ w: 290, libelle: 'VO2', dureeSec: 30 }, { w: 120, libelle: 'Souple', dureeSec: 15 }] } })
    const d = decouperSeance([{ w: 140, libelle: 'Échauffement', debutSec: 0, dureeSec: 600 }, serie(600), { ...Z2, debutSec: 1095, dureeSec: 300 }, serie(1395), { w: 130, libelle: 'Retour au calme', debutSec: 1890, dureeSec: 300 }])!
    expect(d.coeur).toHaveLength(3)
  })
  it('sprints dans une Z2 : le cœur est la série de sprints', () => {
    const d = decouperSeance([{ w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 }, { ...Z2, debutSec: 300, dureeSec: 540 },
      { w: 115, libelle: 'x', debutSec: 840, dureeSec: 1800, repetition: { fois: 3, etapes: [{ w: 115, libelle: 'Souple', dureeSec: 60 }, { libelle: 'Sprint à fond', dureeSec: 8 }, { ...Z2, dureeSec: 262 }] } },
      { ...Z2, debutSec: 2640, dureeSec: 180 }, { w: 140, libelle: 'Retour au calme', debutSec: 2820, dureeSec: 180 }])!
    expect(d.coeur).toHaveLength(1)
    expect(d.avant).toHaveLength(2)
  })
  it('Z2 seule : pas de cœur', () => {
    expect(decouperSeance([{ w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 }, { ...Z2, debutSec: 300, dureeSec: 2400 }, { w: 140, libelle: 'Retour au calme', debutSec: 2700, dureeSec: 180 }])).toBeUndefined()
  })
})
