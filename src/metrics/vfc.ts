/**
 * Suivi de la VFC (variabilité de la fréquence cardiaque).
 *
 * Références : Plews et al., 2012-2013 (Sports Med, Eur J Appl Physiol) ;
 * Vesterinen et al., 2016 (Med Sci Sports Exerc) ; Javaloyes et al., 2019 ;
 * méta-analyses Manresa-Rocamora et al., 2021 et Düking et al., 2021.
 *  - on travaille sur ln(RMSSD) ;
 *  - on juge la moyenne glissante sur 7 jours, pas la valeur du jour ;
 *  - zone normale = moyenne de la base ± 0,5 écart-type (plus petit changement significatif) ;
 *  - coefficient de variation (CV) sur 7 jours : une forte hausse signale une déstabilisation.
 */
import { moyenneEcartType } from './charge'

interface JourVfc {
  date: string
  rmssd?: number
  fcRepos?: number
}

/** Jours de mesures nécessaires avant un premier signal. */
const JOURS_MIN_BASE = 14
/** Fenêtre de la base (jours). */
const JOURS_BASE = 60

export interface AnalyseVfc {
  /** Nombre de jours avec VFC dans la base */
  nBase: number
  /** Moyenne glissante 7 j de ln(RMSSD) (au moins 3 mesures) */
  ln7?: number
  /** ln(RMSSD) du jour */
  lnJour?: number
  zoneBasse?: number
  zoneHaute?: number
  /** CV de ln(RMSSD) sur 7 jours, en % */
  cv7?: number
  /** CV habituel (moyenne des CV 7 j sur la base), en % */
  cvBase?: number
  /** FC de repos : moyenne 7 j et moyenne de la base */
  fcRepos7?: number
  fcReposBase?: number
  /** Pouls au repos de la veille et du jour (si mesurés tous les deux) */
  fcReposDeuxJours?: [number, number]
  /** Base du pouls au repos avant ces deux jours */
  fcReposBaseAvant?: number
  /** VFC 7 j déjà sous la zone la veille (absent si on ne peut pas le savoir) */
  sousZoneVeille?: boolean
}

const moyenne = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined)

/**
 * Analyse au jour J. `jours` : mesures triées par date croissante, jusqu'à J inclus
 * (au plus 60 + 7 jours suffisent).
 */
/** Valeurs plausibles (audit du 18/11/2026) : une faute de frappe (« 400 » pour « 40 », valeur négative) est ignorée. */
const VFC_PLAUSIBLE = [10, 250] as const
const FC_REPOS_PLAUSIBLE = [30, 110] as const
const dans = (v: number | undefined, [a, b]: readonly [number, number]) => (v !== undefined && v >= a && v <= b ? v : undefined)

export function analyserVfc(jours: JourVfc[], date: string, avecVeille = true): AnalyseVfc {
  const jusquA = jours.filter((j) => j.date <= date).map((j) => ({ ...j, rmssd: dans(j.rmssd, VFC_PLAUSIBLE), fcRepos: dans(j.fcRepos, FC_REPOS_PLAUSIBLE) }))
  const base = jusquA.slice(-JOURS_BASE)
  const sept = jusquA.filter((j) => j.date > decaler(date, -7))

  const lnBase = base.filter((j) => j.rmssd).map((j) => Math.log(j.rmssd!))
  const ln7Vals = sept.filter((j) => j.rmssd).map((j) => Math.log(j.rmssd!))
  const jour = jusquA.find((j) => j.date === date)

  const res: AnalyseVfc = { nBase: lnBase.length }
  if (jour?.rmssd) res.lnJour = Math.log(jour.rmssd)
  if (ln7Vals.length >= 3) {
    const { moyenne: m, ecartType } = moyenneEcartType(ln7Vals)
    res.ln7 = m
    res.cv7 = (ecartType / m) * 100
  }
  if (lnBase.length >= JOURS_MIN_BASE) {
    const { moyenne: m, ecartType } = moyenneEcartType(lnBase)
    res.zoneBasse = m - 0.5 * ecartType
    res.zoneHaute = m + 0.5 * ecartType
    // CV habituel : moyenne des CV sur des fenêtres de 7 mesures consécutives
    const cvs: number[] = []
    for (let i = 7; i <= lnBase.length; i++) {
      const f = moyenneEcartType(lnBase.slice(i - 7, i))
      cvs.push((f.ecartType / f.moyenne) * 100)
    }
    res.cvBase = moyenne(cvs)
  }
  const fc7 = sept.filter((j) => j.fcRepos).map((j) => j.fcRepos!)
  const fcBase = base.filter((j) => j.fcRepos).map((j) => j.fcRepos!)
  if (fc7.length >= 3) res.fcRepos7 = moyenne(fc7)
  if (fcBase.length >= JOURS_MIN_BASE) res.fcReposBase = moyenne(fcBase)
  // Pouls haut 2 matins de suite (19/11/2026, relu : Alavi 2022, Nature Medicine, +4 bpm 2 nuits ; ici +5, choix
  // d'entraîneur) : la veille et le jour, mesurés tous les deux, comparés à la base d'avant ces deux jours
  const veille = decaler(date, -1)
  const deux = [veille, date].map((d) => jusquA.find((j) => j.date === d)?.fcRepos)
  const avantDeux = jusquA.filter((j) => j.date < veille && j.fcRepos).slice(-JOURS_BASE).map((j) => j.fcRepos!)
  if (deux.every((v) => v !== undefined) && avantDeux.length >= JOURS_MIN_BASE) {
    res.fcReposDeuxJours = deux as [number, number]
    res.fcReposBaseAvant = moyenne(avantDeux)
  }
  if (avecVeille && res.ln7 !== undefined && res.zoneBasse !== undefined && res.ln7 < res.zoneBasse) {
    const v = analyserVfc(jours, decaler(date, -1), false)
    if (v.ln7 !== undefined && v.zoneBasse !== undefined) res.sousZoneVeille = v.ln7 < v.zoneBasse
  }
  return res
}

/** Décale une date "AAAA-MM-JJ" de n jours (calcul en UTC : pas d'effet heure d'été). */
export function decaler(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Une valeur de la nuit qui sort tellement de ton habitude qu'elle ressemble à une erreur de mesure. */
export interface ValeurDouteuse {
  cle: 'vfcMs' | 'fcRepos'
  valeur: number
  /** Ta moyenne des 60 jours d'avant */
  habitude: number
}

/** Seuils de la question « c'est bien la bonne ? » (31/12/2026, choix de Titouan) : VFC sous 60 % ou au-dessus de 160 % de
 * ta moyenne, pouls au repos à plus de 15 bpm au-dessus. Une vraie baisse existe (maladie, très mauvaise nuit) : la
 * valeur compte tant que tu ne dis pas que c'est une erreur. */
export const SEUILS_DOUTE = { vfcBas: 0.6, vfcHaut: 1.6, fcEcart: 15 } as const

/** Valeurs du jour à vérifier (mesures déjà nettoyées des erreurs signalées), comparées aux 60 jours d'avant. */
export function valeursDouteuses(mesures: { date: string; vfcMs?: number; fcRepos?: number }[], date: string): ValeurDouteuse[] {
  const jour = mesures.find((m) => m.date === date)
  if (!jour) return []
  const avant = mesures.filter((m) => m.date < date && m.date >= decaler(date, -JOURS_BASE))
  const res: ValeurDouteuse[] = []
  const vfc = avant.map((m) => m.vfcMs).filter((v): v is number => v !== undefined)
  const v = jour.vfcMs
  if (v !== undefined && vfc.length >= JOURS_MIN_BASE) {
    const h = moyenne(vfc)!
    if (v < SEUILS_DOUTE.vfcBas * h || v > SEUILS_DOUTE.vfcHaut * h) res.push({ cle: 'vfcMs', valeur: v, habitude: Math.round(h) })
  }
  const fc = avant.map((m) => m.fcRepos).filter((x): x is number => x !== undefined)
  const f = jour.fcRepos
  if (f !== undefined && fc.length >= JOURS_MIN_BASE) {
    const h = moyenne(fc)!
    if (f > h + SEUILS_DOUTE.fcEcart) res.push({ cle: 'fcRepos', valeur: f, habitude: Math.round(h) })
  }
  return res
}
