/** Charge prévue d'une séance (le replacement automatique de l'ancien moteur est retiré, audit du 16/12/2026). */
import { trimpParMinute } from './charge'

export type Intensite = 'basse' | 'moyenne' | 'haute'

/** Part de réserve de FC typique par domaine, pour estimer un TRIMP prévu. */
const RESERVE_TYPIQUE: Record<Intensite, number> = { basse: 0.55, moyenne: 0.75, haute: 0.85 }

/** TRIMP estimé d'une séance prévue (même unité que la charge réalisée). */
export const trimpPrevu = (intensite: Intensite, dureeMin: number) => dureeMin * trimpParMinute(RESERVE_TYPIQUE[intensite])
