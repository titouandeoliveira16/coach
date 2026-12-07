/**
 * Planification de la semaine : replacement des séances et estimation de la charge prévue.
 * Règles (Seiler ; Foster ; bon sens d'entraîneur) :
 *  - pas deux séances intenses (moyenne ou haute intensité) deux jours de suite,
 *    ce qui garantit au moins un jour léger après une séance « stress » ;
 *  - au plus 2 séances par jour, jamais 2 séances intenses le même jour ;
 *  - sortie longue de préférence le week-end ;
 *  - une séance clé non replaçable est reportée, une séance normale est abandonnée.
 */
import { trimpParMinute } from './charge'

export type Intensite = 'basse' | 'moyenne' | 'haute'

export interface Deplacement {
  id: string
  de: string
  vers?: string
  statut: 'deplacee' | 'reportee' | 'abandonnee'
  raison: string
}

/** Part de réserve de FC typique par domaine, pour estimer un TRIMP prévu. */
const RESERVE_TYPIQUE: Record<Intensite, number> = { basse: 0.55, moyenne: 0.75, haute: 0.85 }

/** TRIMP estimé d'une séance prévue (même unité que la charge réalisée). */
export const trimpPrevu = (intensite: Intensite, dureeMin: number) => dureeMin * trimpParMinute(RESERVE_TYPIQUE[intensite])
