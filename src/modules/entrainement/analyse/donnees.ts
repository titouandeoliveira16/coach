import { db } from '../../../core/db'
import { aujourdhui, decalerJour, ecartJours } from '../../../core/dates'
import { modeleForme, ratioPic, type PointForme } from '../../../metrics/charge'
import { analyserVfc, type AnalyseVfc } from '../../../metrics/vfc'
import { analyserSommeil, calculerSignal, type Signal } from '../../../metrics/signal'
import { mesureUtile, scoreRessenti } from '../forme/donnees'
import { chargeDe, chargerContexte, domaineDe, type Contexte } from '../seances/donnees'
import type { MesureMatin, Seance } from '../types'

/** Jours d'historique de charge nécessaires avant d'afficher CTL / TSB (amorçage). */
const JOURS_AMORCAGE = 28

/**
 * « entrainement » (12/11/2026, relu le même jour) : tout sauf les footings faciles et courts. Le vélo est le sport de
 * l'appli : un footing tranquille de 1 h au plus ne dérègle ni le feu du matin ni les Z2 vélo (il coûte peu, et la VFC
 * repère le reste). Comptent toujours : une course au-dessus de la zone facile, un footing de plus de 1 h, le premier
 * après plus de 4 semaines sans courir (courir abîme bien plus les muscles que pédaler : Nieman 2014 ; protection contre
 * les courbatures jusqu'à ~6 semaines : Byrnes 1985), et une course sans FC ni ressenti (intensité inconnue).
 * Seuils = choix d'entraîneur. « course-entrainement » : la course seule, avec le même filtre.
 */
type FiltreSport = 'velo' | 'course' | 'total' | 'entrainement' | 'course-entrainement'

/** Footing facile qui ne compte pas dans la fatigue vélo (voir « entrainement » ci-dessus). */
function footingIgnore(s: Seance, c: Contexte, toutes: Seance[]) {
  if (s.sport !== 'course' || s.dureeSec > 3600) return false
  if (!s.fcMoy && s.rpe === undefined) return false
  if (domaineDe(s, c.bornes) !== 'basse') return false
  const avant = toutes.filter((x) => x.sport === 'course' && x.date < s.date).map((x) => x.date).sort().pop()
  return !!avant && avant >= decalerJour(s.date, -28)
}

/** Charge de chaque jour entre deux dates (incluses), jours sans séance = 0. */
export function chargesParJour(seances: Seance[], c: Contexte, du: string, au: string, sport: FiltreSport = 'total') {
  const parJour = new Map<string, number>()
  for (const s of seances) {
    if (sport === 'entrainement' ? footingIgnore(s, c, seances)
      : sport === 'course-entrainement' ? s.sport !== 'course' || footingIgnore(s, c, seances)
      : sport !== 'total' && s.sport !== sport) continue
    parJour.set(s.date, (parJour.get(s.date) ?? 0) + chargeDe(s, c))
  }
  const res: { date: string; charge: number }[] = []
  for (let d = du; d <= au; d = decalerJour(d, 1)) res.push({ date: d, charge: parJour.get(d) ?? 0 })
  return res
}

/** Somme des charges par semaine (lundi → charge), des n dernières semaines terminées avant `lundi`. */
function chargesHebdo(seances: Seance[], c: Contexte, lundi: string, n: number, sport: FiltreSport = 'total') {
  return Array.from({ length: n }, (_, i) => {
    const debut = decalerJour(lundi, -7 * (n - i))
    return chargesParJour(seances, c, debut, decalerJour(debut, 6), sport).reduce((a, x) => a + x.charge, 0)
  })
}

export interface Analyse {
  contexte: Contexte
  seances: Seance[]
  mesures: MesureMatin[]
  /** Courbe forme/fatigue (total), du premier jour d'historique à aujourd'hui */
  forme: PointForme[]
  /** Vrai tant qu'il y a moins de 28 jours d'historique de charge */
  amorcage: boolean
  joursHistorique: number
  vfc: AnalyseVfc
  signal: Signal
  /** Signal des 2 jours précédents (garde-fou « médecin ») */
  signauxPrecedents: Signal[]
  ratioPic?: number
}

/** Signal d'un jour donné, calculé uniquement avec les données disponibles ce jour-là. */
function signalDu(date: string, a: Omit<Analyse, 'signal' | 'signauxPrecedents' | 'vfc'>, maladeDates: Set<string>) {
  const vfc = analyserVfc(a.mesures.map((m) => ({ date: m.date, rmssd: m.vfcMs, fcRepos: m.fcRepos })), date)
  const matin = a.mesures.find((m) => m.date === date)
  const point = a.forme.find((p) => p.date === date)
  const charges = chargesParJour(a.seances, a.contexte, decalerJour(date, -6), date, 'entrainement')
  const charge7 = charges.reduce((s, x) => s + x.charge, 0)
  // Les 4 semaines qui précèdent la fenêtre des 7 derniers jours
  const hebdo = chargesHebdo(a.seances, a.contexte, decalerJour(date, -6), 4, 'entrainement')
  const signal = calculerSignal({
    vfc,
    ressenti: matin ? scoreRessenti(matin) : undefined,
    sommeil: matin?.sommeil,
    sommeilH: analyserSommeil(a.mesures.map((m) => ({ date: m.date, h: m.sommeilH })), date),
    tsb: a.amorcage ? undefined : point?.tsb,
    // Même filtre que le chiffre affiché (audit du 16/12/2026) : 3 semaines roulées sur les 4 d'avant, sinon pas de pic
    ratioPic: a.joursHistorique >= 35 && hebdo.filter((c) => c > 0).length >= 3 ? ratioPic(charge7, hebdo) : undefined,
    atlSurCtl: point && point.ctl > 0 ? point.atl / point.ctl : undefined,
    maladeOuDouleur: maladeDates.has(date),
    sansMontre: matin?.sansMontre,
    pasDeMontre: !a.mesures.some((m) => m.vfcMs !== undefined && m.date <= date && m.date > decalerJour(date, -14)),
  })
  return { vfc, signal }
}

/** Nouvelle montre (audit du 18/11/2026) : les mesures d'avant le changement ne comptent plus dans ta normale. */
export async function apresChangementMontre() {
  const depuis = ((await db.reglages.get('montre'))?.valeur as { depuis?: string } | undefined)?.depuis
  return (m: { date: string }) => !depuis || m.date >= depuis
}

/** Couleur du feu de jours passés, chacun calculé avec les données de ce jour-là (« Ce qui marche pour toi », 26/12/2026). */
export async function feuxPasses(dates: string[]) {
  const res = new Map<string, Signal['couleur']>()
  if (!dates.length) return res
  const date = aujourdhui()
  const premiereDate = dates.reduce((m, d) => (d < m ? d : m), date)
  const contexte = await chargerContexte()
  const seances = await db.seances.toArray()
  const mesures = (await db.mesures.where('date').between(decalerJour(premiereDate, -70), date, true, true).toArray()).filter(await apresChangementMontre()).map(mesureUtile)
  const indispos = await db.indispos.toArray()
  const maladeDates = new Set(indispos.filter((i) => i.raison === 'Malade' || i.raison === 'Douleur / blessure').map((i) => i.date))
  const premier = seances.reduce((min, s) => (s.date < min ? s.date : min), date)
  const debut = premier < decalerJour(date, -365) ? decalerJour(date, -365) : premier
  const forme = modeleForme(chargesParJour(seances, contexte, debut, date, 'entrainement'))
  const joursHistorique = seances.length ? ecartJours(premier, date) + 1 : 0
  for (const d of dates) {
    const jh = seances.length ? ecartJours(premier, d) + 1 : 0
    res.set(d, signalDu(d, { contexte, seances, mesures, forme, amorcage: jh < JOURS_AMORCAGE, joursHistorique: Math.min(jh, joursHistorique) }, maladeDates).signal.couleur)
  }
  return res
}

/** Calcule toute l'analyse du jour (lue en direct par les écrans). */
export async function analyser(date = aujourdhui()): Promise<Analyse> {
  const contexte = await chargerContexte()
  const seances = await db.seances.toArray()
  const mesures = (await db.mesures.where('date').between(decalerJour(date, -70), date, true, true).toArray()).filter(await apresChangementMontre()).map(mesureUtile)
  const indispos = await db.indispos.toArray()
  const maladeDates = new Set(indispos.filter((i) => i.raison === 'Malade' || i.raison === 'Douleur / blessure').map((i) => i.date))

  const premier = seances.reduce((min, s) => (s.date < min ? s.date : min), date)
  const debut = decalerJour(premier < decalerJour(date, -365) ? decalerJour(date, -365) : premier, 0)
  const forme = modeleForme(chargesParJour(seances, contexte, debut, date, 'entrainement'))
  const joursHistorique = seances.length ? ecartJours(premier, date) + 1 : 0
  const base = { contexte, seances, mesures, forme, amorcage: joursHistorique < JOURS_AMORCAGE, joursHistorique }

  const { vfc, signal } = signalDu(date, base, maladeDates)
  const signauxPrecedents = [1, 2].map((n) => signalDu(decalerJour(date, -n), base, maladeDates).signal)
  const charge7 = chargesParJour(seances, contexte, decalerJour(date, -6), date, 'entrainement').reduce((a, x) => a + x.charge, 0)

  return {
    ...base,
    vfc,
    signal,
    signauxPrecedents,
    // « 7 derniers jours : x % de d'habitude » (audit du 18/11/2026) : seulement avec 5 semaines d'historique et au moins
    // 3 semaines roulées sur les 4 d'avant (sinon 800 % au début ou après une coupure)
    ratioPic: (() => {
      const hebdo = chargesHebdo(seances, contexte, decalerJour(date, -6), 4, 'entrainement')
      return joursHistorique >= 35 && hebdo.filter((c) => c > 0).length >= 3 ? ratioPic(charge7, hebdo) : undefined
    })(),
  }
}
