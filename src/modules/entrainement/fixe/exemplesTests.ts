import { etapesDe, type JourFixe } from './saisonFixe'
import type { SeanceVelo } from '../../../metrics/programme'

/** Z2 écrite comme dans une saison fixe (pour les tests) : mise en route, Z2, sprints éventuels, retour au calme. */
export function z2Fixe(min: number, w: number, sprints?: { n: number; sec: number }) {
  const seg: [number, number][] = [[5, Math.round(w * 0.9)]]
  const corps = Math.round(min) - 8
  if (sprints) {
    const bout = Math.floor((corps - (sprints.n * sprints.sec) / 60) / (sprints.n + 1))
    for (let i = 0; i < sprints.n; i++) seg.push([bout, w], [sprints.sec / 60, 900])
    seg.push([corps - bout * sprints.n - (sprints.n * sprints.sec) / 60, w])
  } else seg.push([corps, w])
  seg.push([3, Math.round(w * 0.6)])
  const j: JourFixe = { t: 'z2', titre: 'Endurance Z2', det: [], seg }
  const velo: SeanceVelo = { famille: 'z2', cibleW: w, fixe: true, etapes: etapesDe(j, 250, 250) }
  return { titre: j.titre, dureeMin: Math.round(min), kj: Math.round((min * 60 * w) / 1000), velo }
}
