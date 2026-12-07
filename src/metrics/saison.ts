import { type Phase } from './programme'
import { decaler } from './vfc'
const semainesEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * 86_400_000))

/**
 * Saisons calculées avant le 10/11/2026 : une reprise de plus de 4 semaines (course loin) devient 2 semaines de
 * reprise puis une base (endurance + 1 rappel d'intensité par semaine).
 */
export function migrerBase(phases: Phase[]): Phase[] {
  const triees = [...phases].sort((a, b) => a.debut.localeCompare(b.debut))
  const i = triees.findIndex((p) => p.type === 'reprise')
  if (i < 0 || triees.some((p) => p.type === 'base')) return phases
  const suivante = triees[i + 1]
  if (!suivante || semainesEntre(triees[i].debut, suivante.debut) <= 4) return phases
  return [...triees.slice(0, i + 1), { debut: decaler(triees[i].debut, 14), type: 'base' }, ...triees.slice(i + 1)]
}

/**
 * kJ d'une sortie sans capteur de puissance (historique seulement, 12/11/2026) : la part de FC de réserve donne à peu
 * près la part de CP tenue (≈ 65 % en endurance) ; sans FC, une endurance à 55 % de la CP. Choix d'entraîneur, à ±20 %.
 */
export function kjEstime(o: { dureeSec: number; fcMoy?: number; fcRepos: number; fcMax: number; cpW: number }) {
  const reserve = o.fcMoy && o.fcMax > o.fcRepos ? (o.fcMoy - o.fcRepos) / (o.fcMax - o.fcRepos) : undefined
  const part = reserve === undefined ? 0.55 : Math.min(0.95, Math.max(0.35, reserve))
  return Math.round((o.cpW * part * o.dureeSec) / 1000)
}

/**
 * Une même sortie peut arriver deux fois dans Intervals (Zwift en direct et par Garmin Connect, ou montre et compteur) :
 * deux sorties qui commencent à moins de 10 minutes d'écart ne comptent qu'une fois (on garde celle qui a le plus de kJ).
 */
export function sansDoublons<T extends { debut: string; kj: number }>(sorties: T[]): T[] {
  const triees = [...sorties].sort((a, b) => a.debut.localeCompare(b.debut))
  const res: T[] = []
  for (const s of triees) {
    const prec = res[res.length - 1]
    if (prec && Math.abs(Date.parse(s.debut) - Date.parse(prec.debut)) < 10 * 60_000) {
      if (s.kj > prec.kj) res[res.length - 1] = s
    } else res.push(s)
  }
  return res
}
