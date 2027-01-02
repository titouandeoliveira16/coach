import { decalerJour } from '../../../core/dates'
import { forceEstimee, type ExoForce, type PeriodeForce } from './force'

/** Une fois où l'exercice a été fait : date, charge (et une par série si elle a changé), répétitions, réserve. */
export interface FoisExo { date: string; charge?: number; charges?: (number | null)[]; reps: number[]; reserve?: (number | null)[]; approches?: { reps: number; kg: number }[] }

/**
 * Valeur suivie d'un exercice (5/12/2026) : force estimée (ce que tu soulèverais une fois, Epley) si l'exercice est
 * chargé ; sinon la meilleure série (répétitions, ou secondes au gainage).
 */
export function valeurFois(f: FoisExo, exo: Pick<ExoForce, 'sansCharge'>): number | undefined {
  if (!f.reps.length) return undefined
  if (exo.sansCharge) return Math.max(...f.reps)
  return f.charge ? Math.round(forceEstimee(f.charge, f.reps, f.charges) * 10) / 10 : undefined
}

/** Séries faites d'une séance : charge de chaque série (celle tapée, sinon celle de la séance) et répétitions. */
export const seriesFaites = (f: Pick<FoisExo, 'charge' | 'charges' | 'reps'>) => f.reps.map((reps, i) => ({ kg: f.charges?.[i] ?? f.charge ?? 0, reps }))

/**
 * Tonnage d'une séance (27/12/2026, demande de Titouan) : charge × répétitions de chaque série de travail, les deux
 * jambes comptées sur les exercices à une jambe ; les approches cochées comptent aussi (2/1/2027, par souci de
 * standardisation) ; exercices au poids du corps à part.
 */
export function tonnage(faite: Pick<FoisExo, 'charge' | 'charges' | 'reps' | 'approches'>[] , exos: ({ sansCharge?: boolean; unilateral?: boolean } | undefined)[]) {
  return Math.round(faite.reduce((t, f, i) => (exos[i] && !exos[i]!.sansCharge ? t + [...seriesFaites(f), ...(f.approches ?? [])].reduce((u, x) => u + x.kg * x.reps, 0) * (exos[i]!.unilateral ? 2 : 1) : t), 0))
}

/** La séance de muscu d'avant (sa date et ses exercices), retrouvée dans l'historique par exercice */
export function seanceAvant(historique: Map<string, FoisExo[]> | undefined, date: string): { date: string; faite: (FoisExo & { id: string })[] } | undefined {
  if (!historique) return undefined
  const d = [...historique.values()].flat().map((f) => f.date).filter((x) => x < date).sort().at(-1)
  if (!d) return undefined
  return { date: d, faite: [...historique.entries()].flatMap(([id, fois]) => fois.filter((f) => f.date === d).map((f) => ({ ...f, id }))) }
}

/** Meilleure série : la plus lourde, puis le plus de répétitions à ce poids (au poids du corps : le plus de répétitions). */
export function meilleureSerie(f: Pick<FoisExo, 'charge' | 'charges' | 'reps'>) {
  return seriesFaites(f).sort((a, b) => b.kg - a.kg || b.reps - a.reps)[0] as { kg: number; reps: number } | undefined
}

/**
 * Record réel (27/12/2026, demande de Titouan : pas d'estimation sur 1 répétition) : une série que tu n'avais jamais faite,
 * aucune série d'avant n'étant aussi lourde avec autant de répétitions. « poids » : jamais aussi lourd ; « reps » : jamais
 * autant de répétitions à ce poids (ou plus lourd). La plus lourde de ces séries. Rien la 1re fois.
 */
export function recordReel(f: Pick<FoisExo, 'charge' | 'charges' | 'reps'>, avant: Pick<FoisExo, 'charge' | 'charges' | 'reps'>[], sansCharge?: boolean): { kg: number; reps: number; type: 'poids' | 'reps' } | undefined {
  const vieilles = avant.flatMap(seriesFaites)
  if (!vieilles.length) return undefined
  if (sansCharge) {
    const m = Math.max(...f.reps)
    return m > Math.max(...vieilles.map((v) => v.reps)) ? { kg: 0, reps: m, type: 'reps' } : undefined
  }
  const neuves = seriesFaites(f).filter((x) => x.kg > 0 && !vieilles.some((v) => v.kg >= x.kg && v.reps >= x.reps))
  const r = neuves.sort((a, b) => b.kg - a.kg || b.reps - a.reps)[0]
  return r && { ...r, type: vieilles.some((v) => v.kg >= r.kg) ? 'reps' : 'poids' }
}

/** Record d'un exercice avant une date (meilleure valeur suivie), undefined s'il n'y en a pas. */
export function recordAvant(fois: FoisExo[], exo: Pick<ExoForce, 'sansCharge'>, date: string) {
  const v = fois.filter((f) => f.date < date).map((f) => valeurFois(f, exo)).filter((x): x is number => x !== undefined)
  return v.length ? Math.max(...v) : undefined
}

const SEMAINES_BILAN = 6

export interface BilanMuscu {
  /** 1 = les 6 premières semaines */
  n: number
  debut: string
  fin: string
  seances: number
  lignes: { id: string; avant: number; apres: number; pct: number; dateAvant: string; dateApres: string }[]
}

/**
 * Bilans toutes les 6 semaines depuis ta 1re séance (5/12/2026) : pour chaque exercice, la valeur suivie avant la
 * période (sinon sa 1re séance de la période) et à sa dernière séance de la période. Seulement les périodes finies,
 * avec 2 séances au moins.
 */
export function bilansMuscu(h: Map<string, FoisExo[]>, exoDe: (id: string) => Pick<ExoForce, 'sansCharge'> | undefined, jour: string): BilanMuscu[] {
  const dates = [...new Set([...h.values()].flat().map((f) => f.date))].sort()
  if (!dates.length) return []
  const res: BilanMuscu[] = []
  for (let n = 1; ; n++) {
    const debut = decalerJour(dates[0], (n - 1) * SEMAINES_BILAN * 7)
    const fin = decalerJour(debut, SEMAINES_BILAN * 7 - 1)
    if (fin >= jour) break
    const seances = dates.filter((d) => d >= debut && d <= fin).length
    if (seances < 2) continue
    const lignes: BilanMuscu['lignes'] = []
    for (const [id, fois] of h) {
      const exo = exoDe(id)
      if (!exo) continue
      const dans = fois.filter((f) => f.date >= debut && f.date <= fin && valeurFois(f, exo) !== undefined)
      const avant = fois.filter((f) => f.date < debut && valeurFois(f, exo) !== undefined).at(-1) ?? dans[0]
      const apres = dans.at(-1)
      if (!avant || !apres || avant === apres) continue
      const a = valeurFois(avant, exo)!
      const b = valeurFois(apres, exo)!
      lignes.push({ id, avant: a, apres: b, pct: Math.round(((b - a) / a) * 100), dateAvant: avant.date, dateApres: apres.date })
    }
    if (lignes.length) res.push({ n, debut, fin, seances, lignes })
  }
  return res
}

/** Blocs de muscu de la saison (5/12/2026) : périodes qui se suivent, d'après les séances prévues ou faites. */
export function blocsMuscu(seances: { date: string; periode: PeriodeForce }[]) {
  const blocs: { periode: PeriodeForce; debut: string; fin: string; n: number }[] = []
  for (const s of [...seances].sort((a, b) => a.date.localeCompare(b.date))) {
    const der = blocs.at(-1)
    if (der && der.periode === s.periode) { der.fin = s.date; der.n++ }
    else blocs.push({ periode: s.periode, debut: s.date, fin: s.date, n: 1 })
  }
  return blocs
}
