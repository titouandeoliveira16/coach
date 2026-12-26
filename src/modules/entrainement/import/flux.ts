import { effortsApresTravail } from '../../../metrics/durabilite'
import { efficaciteStable } from '../../../metrics/efficacite'
import { versJour } from '../../../core/dates'
import { SEUIL1_PCT_CP } from '../../../core/zones'
import { trimpBanister } from '../../../metrics/charge'
import { decouplage, tempsParZone } from '../../../metrics/fc'
import { kjDepuisEchantillons, meilleursEfforts, puissanceNormalisee, reechantillonner1Hz } from '../../../metrics/puissance'
import type { Contexte } from '../seances/donnees'
import { nouvelId } from '../seances/donnees'
import type { Seance, Sport } from '../types'

/** Flux d'une activité (fichier .FIT ou Intervals.icu), aligné sur le temps. Pas de GPS : inutile pour la charge. */
export interface Flux {
  /** Secondes depuis le départ */
  t: number[]
  fc?: (number | null)[]
  /** Puissance (W) */
  w?: (number | null)[]
  /** Vitesse (m/s) */
  v?: (number | null)[]
}

/** Résumé fourni par la source (plus fiable que le recalcul pour certaines valeurs). */
interface Resume {
  sport: Sport
  debut: Date
  /** Temps en mouvement (s) */
  dureeSec?: number
  distanceM?: number
  deniveleM?: number
  homeTrainer?: boolean
  titre?: string
  source: Seance['source']
  idExterne?: string
}

const moyenne = (v: (number | null)[] | undefined) => {
  const x = (v ?? []).filter((n): n is number => n != null && n > 0)
  return x.length ? x.reduce((a, b) => a + b, 0) / x.length : undefined
}

/** Durée de séance en dessous de laquelle on ne calcule pas le découplage. */
const DUREE_MIN_DECOUPLAGE = 45 * 60

/** Transforme un flux + son résumé en séance, avec toutes les métriques calculées. */
export function analyserFlux(flux: Flux, r: Resume, c: Contexte): Seance {
  const { t } = flux
  const dureeSec = r.dureeSec ?? (t.length ? t[t.length - 1] - t[0] : 0)
  const fcMax = flux.fc ? Math.max(...flux.fc.filter((n): n is number => n != null)) : undefined
  const aFc = flux.fc?.some((n) => n != null && n > 0)
  const aPuissance = flux.w?.some((n) => n != null && n > 0)

  const s: Seance = {
    id: nouvelId(),
    date: versJour(r.debut),
    debut: r.debut.toISOString(),
    sport: r.sport,
    titre: r.titre,
    dureeSec: Math.round(dureeSec),
    distanceKm: r.distanceM ? Math.round(r.distanceM / 10) / 100 : undefined,
    deniveleM: r.deniveleM !== undefined ? Math.round(r.deniveleM) : undefined,
    homeTrainer: r.sport === 'velo' ? r.homeTrainer : undefined,
    source: r.source,
    idExterne: r.idExterne,
  }

  if (aFc) {
    s.fcMoy = Math.round(moyenne(flux.fc)!)
    s.fcMax = fcMax && Number.isFinite(fcMax) ? fcMax : undefined
    s.tempsZones = tempsParZone(t, flux.fc!, c.bornes).map(Math.round)
    s.trimp = trimpBanister(t, flux.fc!, c.fcRepos, c.fcMax)
    s.trimpFlux = true
  }
  if (aPuissance) {
    s.kj = Math.round(kjDepuisEchantillons(t, flux.w!))
    s.puissanceMoyW = dureeSec ? Math.round((s.kj * 1000) / dureeSec) : undefined
    // Sans les pauses : puissance normalisée, records et temps par domaine (audit du 18/11/2026)
    const w1Hz = reechantillonner1Hz(t, flux.w!, true)
    const np = puissanceNormalisee(w1Hz)
    s.puissanceNormW = np ? Math.round(np) : undefined
    // Meilleurs efforts : courbe de puissance et estimation de la CP entre deux tests
    const meilleurs = meilleursEfforts(w1Hz)
    if (Object.keys(meilleurs).length) s.meilleurs = meilleurs
    // Data science (26/12/2026) : durabilité (efforts après X kJ/kg) et efficacité aérobie standardisée
    if (r.sport === 'velo') {
      const apres = effortsApresTravail(w1Hz, c.poidsKg)
      if (apres) s.apresTravail = apres
      if (aFc) {
        const eff = efficaciteStable(w1Hz, reechantillonner1Hz(t, flux.fc!, true), c.cpW)
        if (eff) s.efficacite = eff
      }
    }
    // Temps par domaine de puissance (pour juger l'intensité avec les watts plutôt qu'avec la FC)
    if (c.cpW) {
      // Puissance lissée sur 30 s (moyenne glissante) : une relance de 10 s ne compte pas comme du temps au-dessus de la CP
      const tp: [number, number, number] = [0, 0, 0]
      let somme = 0
      for (let i = 0; i < w1Hz.length; i++) {
        somme += w1Hz[i] - (i >= 30 ? w1Hz[i - 30] : 0)
        const w = somme / Math.min(30, i + 1)
        tp[w > c.cpW ? 2 : w >= SEUIL1_PCT_CP * c.cpW ? 1 : 0]++
      }
      s.tempsPuissance = tp
      s.tpLisse = true
    }
  }
  if (aFc && dureeSec >= DUREE_MIN_DECOUPLAGE) {
    const sortie = aPuissance ? flux.w! : flux.v
    if (sortie) {
      const d = decouplage(t, flux.fc!, sortie, 600, 300)
      if (d !== undefined) s.decouplage = Math.round(d * 10) / 10
    }
  }
  return s
}
