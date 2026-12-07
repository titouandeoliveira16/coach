import { describe, expect, it } from 'vitest'
import type { Etape } from '../../../metrics/programme'
import { chiffreCle, decouperTitre, dureeCourte, ligneRepetition } from './lignesDeroule'

const rep = (fois: number, etapes: Etape['repetition'] extends infer R ? R extends { etapes: infer S } ? S : never : never, derniere?: number): Etape =>
  ({ debutSec: 0, dureeSec: 0, libelle: 'x', repetition: { fois, etapes, ...(derniere ? { derniere } : {}) } })

describe('ligneRepetition', () => {
  it('sprints dans une Z2 : nombre de sprints et récups dites simplement', () => {
    const e = rep(2, [
      { dureeSec: 60, libelle: 'Souple', w: 115 }, { dureeSec: 8, libelle: 'Sprint à fond' }, { dureeSec: 262, libelle: 'Z2', w: 155 },
      { dureeSec: 8, libelle: 'Sprint à fond' }, { dureeSec: 262, libelle: 'Z2', w: 155 },
    ])
    const l = ligneRepetition(e)
    expect(l.titre).toBe('4 sprints de 8″ à fond')
    expect(l.sous).toBe('4′22 de Z2 entre · 1′ souple toutes les 2')
    expect(l.effort.w).toBeUndefined()
  })
  it('seuil : 5 × 5′ et la récup', () => {
    const l = ligneRepetition(rep(5, [{ dureeSec: 300, libelle: 'Seuil', w: 255 }, { dureeSec: 180, libelle: 'Souple', w: 125 }], 1))
    expect(l.titre).toBe('5 × 5′')
    expect(l.sous).toBe('3′ souple entre')
    expect(l.effort.w).toBe(255)
  })
  it('effort suivi de deux allures différentes : « puis »', () => {
    const l = ligneRepetition(rep(3, [{ dureeSec: 120, libelle: 'Effort au-dessus de la CP', w: 270 }, { dureeSec: 480, libelle: '1er seuil', w: 180 }, { dureeSec: 240, libelle: 'Souple', w: 135 }]))
    expect(l.titre).toBe('3 × 2′')
    expect(l.sous).toBe('puis 8′ à 180 W et 4′ souple')
  })
})

describe('chiffreCle', () => {
  it('Z2 avec quelques sprints : la Z2', () => {
    const et: Etape[] = [{ debutSec: 0, dureeSec: 300, libelle: 'Mise en route', w: 140 }, { debutSec: 300, dureeSec: 2000, libelle: 'Z2', w: 155 }, { debutSec: 2300, dureeSec: 8, libelle: 'Sprint à fond' }]
    expect(chiffreCle(et, 235)).toEqual({ valeur: '155 W', libelle: 'Z2' })
  })
  it('séance au seuil : les watts de l’effort', () => {
    const et: Etape[] = [{ debutSec: 0, dureeSec: 900, libelle: 'Z2', w: 155 }, rep(5, [{ dureeSec: 300, libelle: 'Seuil', w: 255 }, { dureeSec: 180, libelle: 'Souple', w: 125 }])]
    expect(chiffreCle(et, 245)).toEqual({ valeur: '255 W', libelle: 'effort' })
  })
  it('répétitions de sprint : à fond', () => {
    const et: Etape[] = [{ debutSec: 0, dureeSec: 300, libelle: 'Z2', w: 155 }, rep(12, [{ dureeSec: 10, libelle: 'Sprint à fond' }, { dureeSec: 50, libelle: 'Souple', w: 115 }])]
    expect(chiffreCle(et, 245)).toEqual({ valeur: 'à fond', libelle: 'sprints' })
  })
})

describe('textes', () => {
  it('titre en deux temps', () => {
    expect(decouperTitre('Sortie VTT Z2 + 6 sprints de 8″')).toEqual({ titre: 'Sortie VTT Z2', sous: '+ 6 sprints de 8″' })
    expect(decouperTitre('VO2 courts · 2 × 10 × 30/15')).toEqual({ titre: 'VO2 courts', sous: '2 × 10 × 30/15' })
    expect(decouperTitre('Endurance Z2')).toEqual({ titre: 'Endurance Z2' })
  })
  it('durées', () => {
    expect([dureeCourte(8), dureeCourte(300), dureeCourte(262), dureeCourte(3900)]).toEqual(['8″', '5′', '4′22', '1 h 05'])
  })
})
