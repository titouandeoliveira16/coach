import { kjEstime } from '../../../metrics/saison'
import { db } from '../../../core/db'
import { aujourdhui, decalerJour, ecartJours } from '../../../core/dates'
import { PROFIL_DEFAUT, type Profil } from '../../../core/profil'
import { enregistrer, supprimer } from '../../../core/stockage'
import { srpe, trimpDepuisMoyenne } from '../../../metrics/charge'
import { rtss, vitesseKmh } from '../../../metrics/course'
import { domaineDepuisFc, type BornesZones } from '../../../metrics/fc'
import { kjDepuisMoyenne, tss } from '../../../metrics/puissance'
import type { Intensite, ReglagesEntrainement, Seance, SeancePrevue, TypeSeance } from '../types'

/** Tout ce qu'il faut pour calculer les métriques d'une séance. */
export interface Contexte {
  fcRepos: number
  fcMax: number
  bornes: BornesZones
  cpW?: number
  vmaKmh?: number
  seuilCoursePct: number
  poidsKg?: number
  chargeRef: 'trimp' | 'srpe'
  /** Watts de ton 1er seuil (limite Z2 / Z3 des zones, que le moteur cale sur ton 1er seuil) */
  sv1W?: number
}

/** FC de repos par défaut tant qu'aucune mesure du matin n'existe. */
const FC_REPOS_DEFAUT = 50

/** Bornes hautes des zones FC 1 à 4, lues dans les zones (Frive) des réglages. */
function bornesDepuisReglages(r: ReglagesEntrainement): BornesZones {
  const z = r.zonesVelo
  const b = [0, 1, 2, 3].map((i) => z[i]?.fcMax)
  return b.every((x) => x !== undefined) ? (b as BornesZones) : [130, 150, 165, 177]
}

/** Charge le contexte depuis la base : profil, réglages, FC de repos = moyenne des 7 derniers matins. */
export async function chargerContexte(): Promise<Contexte> {
  const profil = { fcMax: PROFIL_DEFAUT.fcMax, ...((await db.reglages.get('profil'))?.valeur as Profil | undefined) }
  const r = (await db.reglages.get('entrainement'))?.valeur as Partial<ReglagesEntrainement> | undefined
  const reglages = { zonesVelo: [], seuilCoursePct: 87, chargeRef: 'trimp', vmaKmh: 18.5, ...r } as ReglagesEntrainement
  const matins = (await db.mesures.where('date').between(decalerJour(aujourdhui(), -6), aujourdhui(), true, true).toArray()).filter((m) => !m.sansMontre)
  const fc = matins.map((m) => m.fcRepos).filter((x): x is number => x !== undefined)
  return {
    fcRepos: fc.length ? fc.reduce((a, b) => a + b, 0) / fc.length : FC_REPOS_DEFAUT,
    fcMax: profil.fcMax ?? PROFIL_DEFAUT.fcMax!,
    bornes: bornesDepuisReglages(reglages),
    cpW: reglages.cpW,
    vmaKmh: reglages.vmaKmh,
    seuilCoursePct: reglages.seuilCoursePct ?? 87,
    poidsKg: profil.poidsKg,
    chargeRef: reglages.chargeRef ?? 'trimp',
    sv1W: reglages.zonesVelo?.[1]?.wMax,
  }
}

/**
 * Complète les métriques d'une séance saisie à la main (sans flux) :
 * TRIMP depuis la FC moyenne, kJ depuis la puissance moyenne, TSS / rTSS.
 * Les métriques déjà calculées depuis un flux (.FIT, Intervals.icu) sont conservées.
 */
export function completerMetriques(s: Seance, c: Contexte): Seance {
  const r = { ...s }
  const min = s.dureeSec / 60
  if (!r.trimpFlux) r.trimp = s.fcMoy ? trimpDepuisMoyenne(s.fcMoy, min, c.fcRepos, c.fcMax) : undefined
  if (s.sport === 'velo') {
    if (r.kj === undefined && s.puissanceMoyW) r.kj = kjDepuisMoyenne(s.puissanceMoyW, s.dureeSec)
    const p = s.puissanceNormW ?? s.puissanceMoyW
    r.tss = p && c.cpW ? tss(s.dureeSec, p, c.cpW) : undefined
  } else if (s.sport === 'course') {
    r.tss = s.distanceKm && c.vmaKmh ? rtss(s.dureeSec, vitesseKmh(s.distanceKm, s.dureeSec), c.vmaKmh, c.seuilCoursePct) : undefined
  }
  return r
}

/**
 * Charge d'une séance dans l'unité de référence.
 * TRIMP : si la FC manque, il est estimé depuis le RPE (relation approximative RPE ↔ % de réserve
 * de FC : x ≈ 0,4 + 0,05 × RPE).
 * Renfo / muscu : hors budget kJ, compté avec ton ressenti × la durée (la FC monte peu en muscu) ;
 * sans RPE noté, il ne compte pas (relecteur : muscu comptée en sRPE dans la charge totale).
 */
/** Échelle TRIMP → TSS (choix d'entraîneur, voir chargeDe). */
export const TRIMP_VERS_TSS = 0.53

export function chargeDe(s: Seance, c: Pick<Contexte, 'chargeRef'>): number {
  if (s.sport === 'renfo' && s.rpe === undefined) return 0
  const min = s.dureeSec / 60
  if (c.chargeRef === 'srpe') return s.rpe !== undefined ? srpe(s.rpe, min) : 0
  // Charge en TSS, comme Intervals.icu (19/11/2026, choix de Titouan) : vélo avec puissance → TSS (Coggan), sauf VTT sur le
  // terrain (les watts oublient les bras et la technique)
  if (s.sport === 'velo' && s.tss !== undefined && !s.terrainVtt) return s.tss
  // Sans puissance : TRIMP (FC) ramené à l'échelle du TSS (1 TRIMP ≈ 0,53 TSS, rapport moyen mesuré sur des sorties
  // avec watts et FC ; Intervals fait de même avec sa « HRSS »)
  // VTT sur le terrain : la FC est gonflée (stress, bras) et les watts oublient les bras → effort perçu × durée
  if (s.trimp !== undefined && !(s.rpe !== undefined && (s.terrainVtt || s.sport === 'renfo'))) return s.trimp * TRIMP_VERS_TSS
  if (s.rpe !== undefined) {
    const x = Math.min(1, 0.4 + 0.05 * s.rpe)
    return min * x * 0.64 * Math.exp(1.92 * x) * TRIMP_VERS_TSS
  }
  return 0
}

/** Domaine d'intensité d'une séance (temps par zone si dispo, sinon FC moyenne, sinon RPE). */
const TYPES_DURS: TypeSeance[] = ['Test', 'Compétition', 'Fractionné / VMA', 'Seuil']

export function domaineDe(s: Seance, bornes: BornesZones): Intensite {
  // Effort court à fond (test, course, fractionné) : peu de minutes en zone haute à cause de l'échauffement
  // et du retard de la FC, mais c'est bien une séance dure. Le disent : ta FC qui est montée en zone 5
  // (au moins 1 min, ou un pic en Z5 sans le détail des zones ; ceinture cardio), ton RPE (7 ou plus), le type ou le nom.
  if ((s.rpe !== undefined && s.rpe >= 7) || (s.type && TYPES_DURS.includes(s.type)) || /\b(test|comp[ée]t|vma)/i.test(s.titre ?? '')) return 'haute'
  // Avec la puissance, on juge par les watts (la FC réagit en retard et monte avec la chaleur) :
  // au moins 3 min au-dessus de la CP (puissance lissée sur 30 s) = haute ; au moins 10 min entre 70 et 100 % = moyenne
  // (choix d'entraîneur). Audit du 18/11/2026 : seconde par seconde, une Z2 de 3 h passait 7 min au-dessus de la CP
  // (relances, bosses) et devenait « dure » ; les séances importées avant gardent leurs secondes brutes, avec un seuil de 10 min.
  if (s.tempsPuissance) return s.tempsPuissance[2] >= (s.tpLisse ? 180 : 600) ? 'haute' : s.tempsPuissance[1] >= 600 ? 'moyenne' : 'basse'
  const z5 = !s.sansCeinture && (s.tempsZones ? s.tempsZones[4] >= 60 : !!s.fcMax && s.fcMax >= bornes[3])
  if (z5) return 'haute'
  if (s.tempsZones) {
    // Z1-Z2 facile, Z3-Z4 jusqu'à la CP, Z5 au-dessus
    const [b, m, h] = [s.tempsZones[0] + s.tempsZones[1], s.tempsZones[2] + s.tempsZones[3], s.tempsZones[4]]
    return h >= 600 ? 'haute' : m >= 900 ? 'moyenne' : b >= m + h ? 'basse' : m >= h ? 'moyenne' : 'haute'
  }
  if (s.fcMoy) return domaineDepuisFc(s.fcMoy, bornes)
  if (s.rpe !== undefined) return s.rpe < 3 ? 'basse' : s.rpe >= 7.5 ? 'haute' : 'moyenne'
  return 'basse'
}

/** Début et fin (ms) d'une séance, si son heure de départ est connue. */
function plage(s: Pick<Seance, 'debut' | 'dureeSec'>) {
  if (!s.debut) return undefined
  const d = new Date(s.debut).getTime()
  return [d, d + Math.max(s.dureeSec, 60) * 1000] as const
}

/**
 * Doublon : même sport, même identifiant externe, ou séances qui se chevauchent
 * sur au moins la moitié de la plus courte (ex. sortie enregistrée à la fois
 * par la montre et par le compteur, lancés à quelques minutes d'écart).
 */
export function sontDoublons(a: Pick<Seance, 'id' | 'debut' | 'dureeSec' | 'sport' | 'idExterne' | 'autresIds'> & { date?: string; source?: string; prevueId?: string }, b: typeof a) {
  if (a.id === b.id || a.sport !== b.sport) return false
  const idsA = [a.idExterne, ...(a.autresIds ?? [])].filter(Boolean)
  if (b.idExterne && idsA.includes(b.idExterne)) return true
  const pa = plage(a)
  const pb = plage(b)
  // Saisie à la main (sans heure) puis la même sortie importée (audit du 18/11/2026 : comptée deux fois) : même jour et
  // durée à ±20 % près
  if ((!pa || !pb) && a.date && a.date === b.date && (a.source === 'manuel' || b.source === 'manuel')) {
    // « Faite : saisir » depuis une séance prévue, sans heure (audit du 16/12/2026) : la sortie importée ce jour-là est
    // la même, quelle que soit sa durée (120 min prévues, 94 min en mouvement à la montre)
    const manuelle = a.source === 'manuel' ? a : b
    if (!plage(manuelle) && (manuelle as { prevueId?: string }).prevueId) return true
    return Math.abs(a.dureeSec - b.dureeSec) <= 0.2 * Math.max(a.dureeSec, b.dureeSec)
  }
  if (!pa || !pb) return false
  const commun = Math.min(pa[1], pb[1]) - Math.max(pa[0], pb[0])
  return commun >= 0.5 * Math.min(pa[1] - pa[0], pb[1] - pb[0])
}

/**
 * Même enregistrement envoyé deux fois (2/1/2027, Tom : la sortie de jeudi renvoyée par Zwift vendredi soir, avec une
 * autre heure de départ) : même sport, même durée (±1 %, 30 s au moins), mêmes kJ et même distance (±1 %).
 */
export function memeEnregistrement(a: Pick<Seance, 'sport' | 'dureeSec' | 'kj' | 'distanceKm'>, b: typeof a) {
  if (a.sport !== b.sport || !a.kj || !b.kj || !a.dureeSec || !b.dureeSec) return false
  const proche = (x: number, y: number, tol: number) => Math.abs(x - y) <= tol
  return proche(a.dureeSec, b.dureeSec, Math.max(30, 0.01 * a.dureeSec)) && proche(a.kj, b.kj, Math.max(2, 0.01 * a.kj))
    && (a.distanceKm === undefined || b.distanceKm === undefined || proche(a.distanceKm, b.distanceKm, Math.max(0.2, 0.01 * a.distanceKm)))
}

/** La séance déjà enregistrée (dans les 3 jours d'avant ou d'après) dont celle-ci n'est qu'un renvoi. */
export async function trouverRenvoi(s: Pick<Seance, 'id' | 'date' | 'sport' | 'dureeSec' | 'kj' | 'distanceKm'>) {
  const proches = await db.seances.where('date').between(decalerJour(s.date, -3), decalerJour(s.date, 3), true, true).toArray()
  return proches.find((x) => x.id !== s.id && memeEnregistrement(s, x))
}

export async function trouverDoublon(s: Pick<Seance, 'id' | 'date' | 'debut' | 'dureeSec' | 'sport' | 'idExterne' | 'autresIds'>) {
  const proches = await db.seances.where('date').between(decalerJour(s.date, -1), decalerJour(s.date, 1), true, true).toArray()
  return proches.find((x) => sontDoublons(s, x))
}

/** Richesse des données d'une séance : on garde la plus riche lors d'une fusion. */
export const richesse = (s: Seance) => (s.kj ? 4 : 0) + (s.tempsZones ? 2 : 0) + (s.fcMoy ? 1 : 0) + (s.distanceKm ? 1 : 0)

/**
 * Laquelle des deux versions d'une même sortie garder : [gardée, autre].
 * Deux enregistrements de plus de 2 min d'écart (ex. montre arrêtée à la fin du test, Zwift jusqu'au bout) : la plus
 * longue, qui contient toute la séance, si elle a les watts ou si l'autre ne les a pas non plus (9/12/2026, demande
 * de Titouan). Sinon la plus riche ; à égalité, la première.
 */
export function aGarder(a: Seance, b: Seance): [Seance, Seance] {
  // Zwift toujours gardé face à la montre ou au compteur (11/12/2026) : c'est la séance faite, la montre a pu tourner
  // avant ou après (oubli de l'arrêter)
  if (!!a.zwift !== !!b.zwift) return a.zwift ? [a, b] : [b, a]
  if (a.debut && b.debut && Math.abs(a.dureeSec - b.dureeSec) > 120) {
    const [longue, courte] = a.dureeSec > b.dureeSec ? [a, b] : [b, a]
    if (longue.kj || !courte.kj) return [longue, courte]
  }
  return richesse(b) > richesse(a) ? [b, a] : [a, b]
}

/** Fusionne deux versions d'une même séance : données de la plus riche, ressenti saisi conservé. */
export function fusionner(gardee: Seance, autre: Seance): Seance {
  // Cœur et distance de l'autre version seulement si elle couvre presque toute la séance (9/12/2026) : le cœur d'une
  // montre arrêtée au bout de 30 min sur 40 fausserait la moyenne
  const couvre = autre.dureeSec >= 0.9 * gardee.dureeSec
  const prendre = <T,>(x: T | undefined, y: T | undefined) => x ?? (couvre ? y : undefined)
  return {
    ...gardee,
    rpe: gardee.rpe ?? autre.rpe,
    sensations: gardee.sensations ?? autre.sensations,
    notes: gardee.notes ?? autre.notes,
    type: gardee.type ?? autre.type,
    prevueId: gardee.prevueId ?? autre.prevueId,
    meilleurs: gardee.meilleurs ?? autre.meilleurs,
    // Ce que tu as saisi sur l'autre version (audit du 16/12/2026 : perdu quand Zwift arrivait après la montre)
    glucidesEffort: gardee.glucidesEffort ?? autre.glucidesEffort,
    reserve: gardee.reserve ?? autre.reserve,
    sansCeinture: gardee.sansCeinture ?? autre.sansCeinture,
    terrainVtt: gardee.terrainVtt ?? autre.terrainVtt,
    parties: gardee.parties ?? autre.parties,
    controle: gardee.controle ?? autre.controle,
    toursRecus: gardee.toursRecus || autre.toursRecus ? { ...autre.toursRecus, ...gardee.toursRecus } : undefined,
    blocs: gardee.blocs ?? autre.blocs,
    tempsFc90: gardee.tempsFc90 ?? autre.tempsFc90,
    // Ce qui manque à la plus riche est pris dans l'autre (16/11/2026) : ex. watts du compteur + cœur de la montre
    fcMoy: prendre(gardee.fcMoy, autre.fcMoy),
    fcMax: prendre(gardee.fcMax, autre.fcMax),
    tempsZones: prendre(gardee.tempsZones, autre.tempsZones),
    distanceKm: prendre(gardee.distanceKm, autre.distanceKm),
    deniveleM: prendre(gardee.deniveleM, autre.deniveleM),
    autresIds: [...new Set([...(gardee.autresIds ?? []), ...(autre.autresIds ?? []), ...(autre.idExterne ? [autre.idExterne] : [])])]
      .filter((id) => id !== gardee.idExterne),
  }
}

/** Fusionne les doublons déjà enregistrés. Renvoie le nombre de séances fusionnées. */
export async function nettoyerDoublons() {
  const toutes = (await db.seances.orderBy('date').toArray())
  const supprimees = new Set<string>()
  const actuelles = new Map<string, Seance>()
  let n = 0
  for (const depart of toutes) {
    if (supprimees.has(depart.id)) continue
    // Revue de code du 18/11/2026 : la fusion repart de la version déjà fusionnée (3 doublons : montre, compteur, Intervals)
    let a = actuelles.get(depart.id) ?? depart
    for (const brut of toutes) {
      const b = actuelles.get(brut.id) ?? brut
      if (b.id === a.id || supprimees.has(b.id) || b.date < decalerJour(a.date, -1) || b.date > decalerJour(a.date, 1)) continue
      if (!sontDoublons(a, b)) continue
      const [gardee, autre] = aGarder(a, b)
      const fusion = fusionner(gardee, autre)
      await enregistrer(db.seances, fusion)
      await supprimer(db.seances, autre.id)
      supprimees.add(autre.id)
      actuelles.set(fusion.id, fusion)
      n++
      if (autre.id === a.id) break
      a = fusion
    }
  }
  return n
}

/**
 * Réalisé différent du prévu : autre intensité (une Z2 faite en séance dure, ou l'inverse), ou durée très différente
 * (moins de 60 % ou plus de 160 % du prévu). Choix d'entraîneur. Les séances saisies à la main depuis la séance prévue
 * (même titre) sont réputées conformes.
 */
export function estRealiseDifferent(p: Pick<SeancePrevue, 'intensite' | 'dureeMin' | 'sport'> & { velo?: { famille?: string } }, s: Seance, domaine: Intensite) {
  if (p.sport !== 'velo' || s.source === 'manuel') return false
  const rapport = s.dureeSec / 60 / Math.max(1, p.dureeMin)
  if (rapport < 0.6 || rapport > 1.6) return true
  // Technique VTT sur le terrain (audit du 18/11/2026) : les watts ne sont pas jugés (passages courts au-dessus de la CP)
  if (p.velo?.famille === 'vtt-terrain') return false
  return (p.intensite === 'basse' && domaine === 'haute') || (p.intensite === 'haute' && domaine === 'basse')
}

/**
 * Enregistre une séance : calcule ses métriques, la rattache à la séance prévue
 * du même jour et du même sport (marquée « faite »).
 */
export async function enregistrerSeance(s: Seance) {
  const c = await chargerContexte()
  const complete = completerMetriques(s, c)
  let differente = false
  if (!complete.prevueId) {
    // Séance prévue le même jour, sinon la plus proche (2 jours au plus, même semaine) : séance décalée
    const lundi = lundiDe(s.date)
    const proches = (await db.prevues.where('date').between(decalerJour(s.date, -2), decalerJour(s.date, 2), true, true).toArray())
      .filter((p) => p.sport === s.sport && p.statut === 'prevue' && lundiDe(p.date) === lundi)
      // Un autre jour (audit du 18/11/2026) : seulement une sortie d'au moins 60 % de la durée prévue (25 min de vélotaf le
      // lundi n'emportent plus la séance seuil du mercredi)
      // Le même jour aussi, au moins 40 % (audit du 16/12/2026 : 20 min de vélotaf le matin prenaient le 2 × 20′ du soir ;
      // une sortie écourtée le jour même reste la séance du jour)
      .filter((p) => s.dureeSec / 60 >= (p.date === s.date ? 0.4 : 0.6) * p.dureeMin)
      .sort((a, b) => Math.abs(ecartJours(a.date, s.date)) - Math.abs(ecartJours(b.date, s.date)) || a.date.localeCompare(b.date))
    const prevue = proches[0]
    if (prevue) {
      // La séance prévue suit la date réelle
      if (prevue.date !== s.date) await enregistrer(db.prevues, { ...prevue, date: s.date })
      complete.prevueId = prevue.id
      if (prevue.velo?.famille?.startsWith('vtt')) complete.terrainVtt = true
      // Séance importée (montre, Intervals) : elle prend le nom de la séance prévue (ex. « Seuil 30 »), sauf si tu as
      // fait autre chose
      differente = estRealiseDifferent(prevue, complete, domaineDe(complete, c.bornes))
      if (s.source !== 'manuel' && !differente) {
        complete.titre = prevue.titre
        complete.type = complete.type ?? prevue.type
      }
    }
  }
  await enregistrer(db.seances, complete)
  if (complete.prevueId) {
    const p = await db.prevues.get(complete.prevueId)
    if (p && (p.statut !== 'faite' || differente)) {
      await enregistrer(db.prevues, { ...p, statut: 'faite', ...(differente ? { realiseDifferent: true, titreRealise: complete.titre ?? complete.type } : {}) })
    } else if (p?.realiseDifferent && s.source !== 'manuel' && !estRealiseDifferent(p, complete, domaineDe(complete, c.bornes))) {
      // Même séance arrivée ensuite par Zwift (28/12/2026) : la montre, arrêtée trop tôt, l'avait jugée « différente du
      // prévu » ; la version gardée (Zwift, complète) lève ce jugement et reprend le nom de la séance prévue
      await enregistrer(db.prevues, { ...p, realiseDifferent: undefined, titreRealise: undefined })
    }
  }
  return complete
}

export async function supprimerSeance(id: string) {
  const s = await db.seances.get(id)
  await supprimer(db.seances, id)
  // Séance importée : elle ne revient pas au prochain import (200 dernières gardées)
  const ids = [s?.idExterne, ...(s?.autresIds ?? [])].filter((x): x is string => !!x)
  if (ids.length) {
    const avant = ((await db.reglages.get('seances-ignorees'))?.valeur as { ids?: string[] } | undefined)?.ids ?? []
    await enregistrer(db.reglages, { id: 'seances-ignorees', valeur: { ids: [...new Set([...avant, ...ids])].slice(-200) } })
  }
  if (s?.prevueId) {
    const p = await db.prevues.get(s.prevueId)
    if (p?.statut === 'faite') await enregistrer(db.prevues, { ...p, statut: 'prevue', realiseDifferent: undefined, titreRealise: undefined })
  }
}

/** Dernière séance (éventuellement d'un sport donné). */
export async function derniereSeance(sport?: Seance['sport']) {
  const toutes = await db.seances.orderBy('date').reverse().toArray()
  return toutes.find((s) => !sport || s.sport === sport)
}

/** Lundi de la semaine d'une date. */
export function lundiDe(jour: string) {
  const d = new Date(`${jour}T12:00:00`)
  const decalage = (d.getDay() + 6) % 7
  return decalerJour(jour, -decalage)
}

export const nouvelId = () => crypto.randomUUID()

/**
 * kJ d'une sortie vélo (audit du 16/12/2026) : ceux du capteur, sinon estimés avec ta FC (comme l'historique), pour qu'une
 * sortie sans capteur de puissance ne compte plus 0 kJ dans ta semaine.
 */
export function kjDe(s: Pick<Seance, 'kj' | 'sport' | 'dureeSec' | 'fcMoy'>, c: { fcRepos: number; fcMax: number; cpW?: number }) {
  if (s.kj !== undefined || s.sport !== 'velo') return s.kj ?? 0
  return kjEstime({ dureeSec: s.dureeSec, fcMoy: s.fcMoy, fcRepos: c.fcRepos, fcMax: c.fcMax, cpW: c.cpW ?? 220 })
}
