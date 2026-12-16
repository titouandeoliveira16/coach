import { decalerJour } from '../../../core/dates'
import { DUREES_CP } from '../../../metrics/puissance'
import { calculerCP, testImpossible } from '../calculs'

/**
 * Estimation de la CP entre deux tests : meilleurs efforts de 3, 7 et 12 min des 6 dernières semaines (Karsten 2015 :
 * CP de terrain fiable à ~2-4 % près). Undefined si les efforts ne s'alignent pas assez bien (r² ≤ 0,95).
 */
export function estimerCp(seances: { sport: string; date: string; meilleurs?: Record<number, number> }[], jour: string) {
  const recents = seances.filter((s) => s.sport === 'velo' && s.meilleurs && s.date > decalerJour(jour, -42))
  const efforts = DUREES_CP.flatMap((d) => {
    const w = Math.max(0, ...recents.map((s) => s.meilleurs?.[d] ?? 0))
    return w ? [{ dureeSec: d, puissanceW: w }] : []
  })
  const estimation = efforts.length >= 2 && !testImpossible(efforts) ? calculerCP(efforts) : undefined
  return estimation && estimation.cpW > 0 && estimation.r2 > 0.95 ? Math.round(estimation.cpW) : undefined
}

