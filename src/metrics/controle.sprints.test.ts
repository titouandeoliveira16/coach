import { expect, it } from 'vitest'
import { controlerSeance } from './controle'
import type { Etape } from './programme'

// 24/12/2026 : 2 séries de 8 sprints lues avec les 8 meilleurs tours de toute la séance (les mêmes pour les deux séries)
it('2 séries de sprints : chaque série prend ses propres tours Zwift', () => {
  const serie = { fois: 8, etapes: [{ libelle: 'Sprint à fond', controle: 'Série {s}', dureeSec: 10 }, { w: 120, libelle: 'Souple', dureeSec: 50 }] }
  const z2 = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', dureeSec: 300 }
  const etapes = [
    { w: 145, libelle: 'Échauffement', debutSec: 0, dureeSec: 300 },
    { w: 235, libelle: '3 × 2′', debutSec: 300, dureeSec: 540, repetition: { fois: 3, etapes: [{ w: 235, libelle: 'É', dureeSec: 120 }, { w: 130, libelle: 'É', dureeSec: 60 }] } },
    { ...z2, debutSec: 840 },
    { libelle: '8 × sprints', debutSec: 1140, dureeSec: 480, repetition: serie },
    { ...z2, debutSec: 1620 },
    { libelle: '8 × sprints', debutSec: 1920, dureeSec: 480, repetition: serie },
    { ...z2, debutSec: 2400 },
    { w: 130, libelle: 'Retour au calme', debutSec: 2700, dureeSec: 300 },
  ] as Etape[]
  const s1 = [702, 605, 541, 627, 611, 672, 611, 754], s2 = [682, 691, 680, 655, 685, 807, 591, 609]
  const tours = [[300, 145], [119, 232], [59, 130], [119, 234], [59, 128], [119, 233], [59, 129], [299, 153],
    ...s1.flatMap((w) => [[9, w], [49, 120]]), [299, 144], ...s2.flatMap((w) => [[9, w], [49, 110]]), [299, 149], [299, 129], [14, 33]]
    .map(([dureeSec, w]) => ({ dureeSec, w }))
  const w1Hz = tours.flatMap((t) => Array(t.dureeSec).fill(t.w))
  const c = controlerSeance({ etapes, famille: 'sprints', w1Hz, cpW: 235, tours })!
  const series = c.lignes.filter((l) => l.libelle.startsWith('Série'))
  expect(series.map((l) => l.valeurs)).toEqual([s1, s2])
  expect(series.map((l) => l.w)).toEqual([640, 675])
})
