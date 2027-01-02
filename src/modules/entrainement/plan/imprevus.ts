import { db } from '../../../core/db'
import { decalerJour } from '../../../core/dates'

/** Reprise après une maladie ou une douleur (les pannes de vélo et les reports de l'ancien moteur sont retirés, audit du 16/12/2026). */

/** Jours d'affilée « malade » à partir desquels on reprend en douceur. */
const JOURS_MALADE_MIN = 3
/** Jours de reprise sans intensité après la maladie. */
export const JOURS_REPRISE = 3

/**
 * Reprise après au moins 3 jours malade : les 3 jours suivants, pas d'intensité et Z2 courte (45 min au maximum).
 * Renvoie le numéro du jour de reprise (1 à 3), ou null.
 */
export async function repriseApresMaladie(jour: string): Promise<number | null> {
  const arret = (r?: string) => r === 'Malade' || r === 'Douleur / blessure'
  if (arret((await db.indispos.get(jour))?.raison)) return null
  for (let n = 1; n <= JOURS_REPRISE; n++) {
    const d = decalerJour(jour, -n)
    const raison = (await db.indispos.get(d))?.raison
    if (!arret(raison)) continue
    // Douleur (audit du 18/11/2026, relu : choix d'entraîneur) : reprise en douceur dès un jour de douleur
    if (raison === 'Douleur / blessure') return n
    // Dernier jour malade trouvé : la maladie a-t-elle duré au moins 3 jours ?
    let duree = 0
    while ((await db.indispos.get(decalerJour(d, -duree)))?.raison === 'Malade') duree++
    return duree >= JOURS_MALADE_MIN ? n : null
  }
  return null
}
