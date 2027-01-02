import { poidsAu } from '../forme/pesees'
import { effortsApresTravail } from '../../../metrics/durabilite'
import { efficaciteStable } from '../../../metrics/efficacite'
import { etapesAControler, facteurDehorsActuel } from '../plan/versionDuJour'
import { db } from '../../../core/db'
import { lundiDe } from '../seances/donnees'
import { aujourdhui, decalerJour, versJour } from '../../../core/dates'
import type { Profil } from '../../../core/profil'
import { enregistrer } from '../../../core/stockage'
import { CLE_PUBLIQUE, URL_SUPABASE, supabase } from '../../../core/supabase'
import { chargerContexte, completerMetriques, aGarder, enregistrerSeance, fusionner, nettoyerDoublons, trouverDoublon, trouverRenvoi } from '../seances/donnees'
import { sportDepuisType } from '../sports'
import type { MesureMatin, Seance, SeancePrevue } from '../types'
import { meilleursEfforts, reechantillonner1Hz } from '../../../metrics/puissance'
import { blocsDeLaSeance, tempsFc90, tousTenus } from '../plan/blocs'
import { controlerSeance, controleTenu, type Controle, type Tour } from '../../../metrics/controle'
import { analyserFlux } from './flux'
import { CLE_PESEES_EFFACEES, nettoyerPeseesEffacees } from '../forme/pesees'
import { kjEstime, sansDoublons } from '../../../metrics/saison'
import type { HistoriqueKj } from '../plan/depart'

/**
 * Import Intervals.icu (via la fonction serveur « intervals » : la clé API n'est jamais dans l'appli).
 * Récupère les séances (avec flux) et les données « wellness » de Garmin : VFC, FC de repos, sommeil, poids.
 * Import à l'ouverture de l'appli (au plus une fois par heure) ou sur demande.
 */

/** État enregistré (synchronisé entre appareils). */
export interface EtatIntervals {
  relie?: boolean
  /** Date à partir de laquelle reprendre l'import ("AAAA-MM-JJ") */
  depuis?: string
  /** Dernier import (ISO) */
  dernierImport?: string
  /** Version de la courbe de puissance déjà calculée pour les séances importées (3 : de 1 s à 2 h) */
  courbeVersion?: number
  /** Durabilité et efficacité standardisée calculées sur tout l'historique (26/12/2026) */
  dataVersion?: number
  /** Clé refusée au dernier import automatique (audit du 18/11/2026 : l'import échouait sans rien dire) */
  cleRefusee?: boolean
}

const CLE = 'intervals'
const JOURS_HISTORIQUE = 90
/** On relit toujours les 14 derniers jours (synchronisations tardives de la montre, retour de vacances : audit du 16/12/2026). */
const MARGE_JOURS = 14

export async function appeler<T>(route: string, corps?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Connecte-toi d’abord à ton compte (Accueil → Réglages).')
  const r = await fetch(`${URL_SUPABASE}/functions/v1/intervals/${route}`, {
    // Délai maximum (audit du 14/11/2026) : une réponse qui ne vient pas ne bloque plus l'import
    ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(60_000) } : {}),
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps ?? {}),
  }).catch(() => {
    throw new Error('Pas de connexion internet (ou fonction « intervals » pas encore installée sur Supabase).')
  })
  const json = await r.json().catch(() => ({}))
  if (r.status === 404 && !json.erreur) throw new Error('La fonction « intervals » n’est pas encore installée sur Supabase.')
  if (!r.ok) throw new Error(json.erreur ?? json.message ?? `Erreur ${r.status}`)
  return json as T
}

const lireEtat = async (): Promise<EtatIntervals> => ((await db.reglages.get(CLE))?.valeur as EtatIntervals | undefined) ?? {}
const ecrireEtat = async (e: EtatIntervals) => enregistrer(db.reglages, { id: CLE, valeur: e })

export const etatIntervalsServeur = () => appeler<{ connecte: boolean; athlete: string | null }>('etat')

/** Vérifie la clé auprès d'Intervals.icu et l'enregistre (chiffrée) sur le serveur. */
/**
 * Historique arrivé d'un coup dans Intervals (sorties iGPSPORT, 16/11/2026) : une fois, on réimporte les 90 derniers
 * jours et les kJ des 6 derniers mois, pour que ces sorties comptent dans Cycle.
 */
export async function reimporterHistorique() {
  await ecrireEtat({ ...(await lireEtat()), depuis: decalerJour(aujourdhui(), -JOURS_HISTORIQUE) })
  await importerIntervals()
  await importerHistoriqueKj(true)
}

export async function relierIntervals(cle: string, athlete?: string) {
  const r = await appeler<{ athlete: string; nom?: string }>('cle', { cle, athlete })
  await ecrireEtat({ ...(await lireEtat()), relie: true })
  return r
}

export async function delierIntervals() {
  await appeler('deconnexion')
  await ecrireEtat({})
}

interface Activite {
  id: string
  nom?: string
  type: string
  start_date: string
  moving_time?: number
  distance?: number
  total_elevation_gain?: number
  trainer?: boolean
  average_heartrate?: number
  max_heartrate?: number
  average_watts?: number
  joules?: number
}

interface JourWellness {
  date: string
  hrv?: number
  restingHR?: number
  sleepSecs?: number
  weight?: number
  steps?: number
}

/** Données de Garmin (via Intervals) → mesures du matin et pesées. Ne remplace jamais une valeur saisie à la main. */
async function importerWellness(depuis: string) {
  const { jours } = await appeler<{ jours: JourWellness[] }>('wellness', { oldest: depuis })
  let n = 0
  let dernierPoids: number | undefined
  // Pesées supprimées à la main : on ne les réimporte pas depuis Garmin
  const effacees = ((await db.reglages.get(CLE_PESEES_EFFACEES))?.valeur as string[] | undefined) ?? []
  for (const j of jours) {
    const avant = await db.mesures.get(j.date)
    const m: MesureMatin = { modifieLe: new Date().toISOString(), ...avant, date: j.date }
    // Une valeur de la montre est mise à jour aux imports suivants (le matin, la nuit n'est pas toujours entière au 1er
    // import : 8 h 30 puis 8 h 45), sauf si tu l'as saisie ou changée à la main (17/11/2026)
    // Mesures d'avant la 14.9 (sans cette liste) : celles d'hier et d'aujourd'hui sont considérées venues de la montre
    const recente = !!avant && !avant.importes && j.date >= decalerJour(aujourdhui(), -1)
    const importes = new Set(avant?.importes ?? (recente ? (['vfcMs', 'fcRepos', 'sommeilH'] as const).filter((k) => avant![k] !== undefined) : []))
    const depuisMontre = (cle: 'vfcMs' | 'fcRepos' | 'sommeilH', v: number | undefined) => {
      if (v === undefined || (m[cle] !== undefined && !importes.has(cle))) return
      m[cle] = v
      importes.add(cle)
    }
    depuisMontre('vfcMs', j.hrv ? Math.round(j.hrv) : undefined)
    depuisMontre('fcRepos', j.restingHR ? Math.round(j.restingHR) : undefined)
    // À la minute près, pour l'afficher en heures et minutes (8 h 45)
    depuisMontre('sommeilH', j.sleepSecs ? Math.round(j.sleepSecs / 60) / 60 : undefined)
    if (importes.size) m.importes = [...importes]
    // Les pas du jour augmentent au fil de la journée : toujours la dernière valeur de la montre
    if (j.steps) m.pas = j.steps
    if (m.vfcMs !== avant?.vfcMs || m.fcRepos !== avant?.fcRepos || m.sommeilH !== avant?.sommeilH || m.pas !== avant?.pas) {
      await enregistrer(db.mesures, m)
      n++
    }
    if (j.weight && !(await db.pesees.get(j.date)) && !effacees.includes(j.date)) {
      await enregistrer(db.pesees, { date: j.date, poidsKg: Math.round(j.weight * 10) / 10 })
      dernierPoids = j.weight
    }
  }
  if (dernierPoids) {
    const profil = (await db.reglages.get('profil'))?.valeur as Profil | undefined
    await enregistrer(db.reglages, { id: 'profil', valeur: { ...profil, poidsKg: Math.round(dernierPoids * 10) / 10 } })
  }
  return n
}

/** Séances Intervals.icu → séances de l'appli (métriques calculées sur les flux). */
async function importerActivites(depuis: string, surProgression?: (n: number) => void) {
  const { activites, viaStrava } = await appeler<{ activites: Activite[]; viaStrava: number }>('activites', { oldest: depuis })
  // Déjà connues, ou supprimées à la main (audit du 14/11/2026 : avant, elles revenaient au prochain import)
  const ignorees = ((await db.reglages.get('seances-ignorees'))?.valeur as { ids?: string[] } | undefined)?.ids ?? []
  const seances = await db.seances.toArray()
  const connues = new Set([...seances.flatMap((s) => [s.idExterne, ...(s.autresIds ?? [])]), ...ignorees].filter(Boolean))
  // Version Zwift fusionnée derrière celle de la montre (avant le 11/12/2026) : relue pour passer devant
  const zwiftCachees = new Set(seances.filter((s) => !s.zwift).flatMap((s) => s.autresIds ?? []))
  const nouvelles = activites.filter((a) => !connues.has(a.id) || (a.type.startsWith('Virtual') && zwiftCachees.has(a.id) && !ignorees.includes(a.id))).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const c = await chargerContexte()
  let n = 0

  for (let i = 0; i < nouvelles.length; i += 10) {
    const lot = nouvelles.slice(i, i + 10)
    const { flux } = await appeler<{ flux: Record<string, { time?: number[]; heartrate?: number[]; watts?: number[]; velocity_smooth?: number[]; tours?: Tour[]; wattsFichier?: number[]; echec?: number[] }> }>('flux', { ids: lot.map((a) => a.id) })
    for (const a of lot) {
      const f = flux[a.id] ?? {}
      // Flux pas reçu (coupure, trop de requêtes) sur une sortie récente : on la laisse pour le prochain import (les 3
      // derniers jours sont toujours relus) au lieu de l'enregistrer sans zones ni courbe
      if (f.echec && a.start_date.slice(0, 10) >= decalerJour(aujourdhui(), -MARGE_JOURS + 1)) continue
      const debut = new Date(a.start_date)
      let s = analyserFlux(
        { t: f.time ?? [], fc: f.heartrate, w: f.watts, v: f.velocity_smooth },
        {
          sport: sportDepuisType(a.type), debut, dureeSec: a.moving_time, distanceM: a.distance, deniveleM: a.total_elevation_gain,
          homeTrainer: !!a.trainer || a.type.startsWith('Virtual'), titre: a.nom, source: 'intervals', idExterne: a.id,
        },
        c,
      )
      if (a.type.startsWith('Virtual')) s = { ...s, zwift: true }
      // Records lus dans le fichier d'origine (22/12/2026) : le flux d'Intervals lissait les sprints
      if (f.wattsFichier?.length) s = { ...s, meilleurs: meilleursEfforts(f.wattsFichier) }
      // Sans flux : on garde les moyennes calculées par Intervals
      if (!s.fcMoy && a.average_heartrate) s = { ...s, fcMoy: Math.round(a.average_heartrate), fcMax: a.max_heartrate }
      if (!s.kj && a.joules) s = { ...s, kj: Math.round(a.joules / 1000), puissanceMoyW: a.average_watts && Math.round(a.average_watts) }

      // Doublon (saisie manuelle, .FIT, ou même sortie vue par la montre et le compteur) :
      // on garde la version la plus riche et ton ressenti
      s = completerMetriques(s, c)
      // Renvoi d'une sortie déjà reçue (autre identifiant, autre heure) : on la range derrière la première, sans la
      // compter une 2e fois ni la prendre pour la séance du lendemain
      const renvoi = await trouverRenvoi(s)
      if (renvoi) {
        await enregistrer(db.seances, { ...renvoi, autresIds: [...new Set([...(renvoi.autresIds ?? []), a.id])] })
        continue
      }
      const doublon = await trouverDoublon(s)
      if (doublon) {
        const [gardee, autre] = aGarder(s, doublon)
        s = fusionner(gardee === s ? { ...s, id: doublon.id } : gardee, autre)
      }
      const enregistree = await enregistrerSeance(s)
      // Watts de chaque bloc comparés à la séance prévue ; tous tenus → progression validée toute seule
      // et contrôle FC (montée de FC dans chaque bloc, temps à 90 % de la FC max en VO2)
      // Seul l'enregistrement gardé est contrôlé (Zwift à l'intérieur, le compteur dehors, 21/12/2026) : l'autre
      // appareil arrivé après ne remplace plus son contrôle
      const autreAppareil = !!doublon && enregistree.idExterne !== a.id && !!enregistree.controle
      if (enregistree.prevueId && f.time?.length && f.watts?.length && !autreAppareil) {
        const prevue = await db.prevues.get(enregistree.prevueId)
        const fc1Hz = f.heartrate?.length ? reechantillonner1Hz(f.time, f.heartrate) : undefined
        const w1Hz = reechantillonner1Hz(f.time, f.watts)
        const blocs = prevue && blocsDeLaSeance(w1Hz, prevue, fc1Hz)
        const t90 = prevue && tempsFc90(prevue, fc1Hz, c.fcMax)
        // Contrôle de toute la séance (séries, over-unders, Z2) : chaque bloc dans sa plage ?
        // Sans test de CP (nouvel élève, 15/12/2026) : la CP estimée de sa saison, sinon pas de contrôle ni de score
        // Dehors (pas Zwift ni MyWhoosh) : plages et CP de dehors, si tu en as une (24/12/2026)
        const kLieu = enregistree.zwift ? 1 : await facteurDehorsActuel()
        const cpBase = c.cpW ?? prevue?.velo?.cpW
        const cpW = cpBase && Math.round(cpBase * kLieu)
        const aControler = prevue ? await etapesAControler(prevue, !enregistree.zwift) : undefined
        const controle = aControler && prevue?.velo && cpW ? controlerSeance({ etapes: aControler, famille: prevue.velo.famille, w1Hz, fc1Hz, cpW, tours: f.tours, sv1W: c.sv1W, fcSv1: c.bornes[1], titre: prevue.titre }) : undefined
        if (prevue && (blocs || t90 !== undefined || controle)) {
          await enregistrer(db.seances, { ...enregistree, ...(blocs ? { blocs } : {}), ...(t90 !== undefined ? { tempsFc90: t90 } : {}), ...(controle ? { controle } : {}), ...(f.tours?.length ? { toursRecus: { ...enregistree.toursRecus, [a.id]: f.tours.map((t) => [t.dureeSec, Math.round(t.w)] as [number, number]) } } : {}) })
          const intensite = !['z2', 'z2-long', 'test'].includes(prevue.velo?.famille ?? 'z2')
          const tenue = controle ? controleTenu(controle) : blocs ? tousTenus(blocs) : false
          if (intensite && !prevue.resultat && tenue) await enregistrer(db.prevues, { ...(await db.prevues.get(prevue.id))!, resultat: 'reussie', resultatAuto: true })
        }
      }
      n++
      surProgression?.(n)
    }
  }
  return { n, viaStrava }
}

/**
 * Contrôle des séances recalculé avec la dernière version des règles (v0.71 : arrêts exclus ; v0.72 : circuits de la montre),
 * pour les séances des 14 derniers jours qui en ont un. Une seule fois par version.
 */
// 4 (24/11/2026) : tours de la montre recalés sur le fichier (un tour de récupération pris pour un bloc)
// 5 (3/12/2026) : saison fixe, seulement les blocs importants (tableau validé par Titouan)
// 6 (9/12/2026) : sprints mesurés au meilleur effort autour de l'endroit prévu ; pas de Z2 jugée dans un test
// 7 (9/12/2026) : chaque sprint mesuré à part (ses watts), cherché de 3 min avant à 3 min après
// 8 (9/12/2026) : jusqu'à 3 W sous la plage toléré (coche verte, « x W sous »)
// 9 (11/12/2026) : dérive du cœur mesurée sur les seuls blocs de Z2
// 10 (12/12/2026) : dérive sans les Z2 courtes entre les sprints (moins de 5 min)
// 11 (12/12/2026) : durées prévues et faites de chaque bloc (pourcentage de réussite) ; pas de dérive avec des sprints
// 12 (15/12/2026) : recalage sans décalage au hasard (Z2 en libre, séances répétitives) ; sprints oubliés comptés non faits
// 13 (21/12/2026) : efforts à fond de 1′ au plus cherchés dans toute la séance, tours de même durée, et le plus haut des
//     enregistrements de la même séance (Zwift et compteur) ; meilleurs efforts recalculés de même
// 14 (21/12/2026) : efforts à fond pris sur les tours de l'enregistrement gardé (Zwift, sinon le compteur), sinon
//     meilleur effort du fichier ; plus de mélange entre appareils ; tours reçus gardés sur la séance
// 15 (21/12/2026) : idem, appliqué
// 16 (21/12/2026) : tours lus dans le fichier d'origine (laps de Zwift ou du compteur), plus les intervalles détectés par Intervals
// 22 (30/12/2026) : dérive au 1er seuil sur tous les blocs, en deux moitiés (Friel)
const VERSION_CONTROLE = 22
/**
 * Séances prévues faites sans contrôle bloc par bloc (23/11/2026 : fichier de watts pas encore prêt sur Intervals à
 * l'import, la séance restait sans watts ni pouls par bloc) : fichier redemandé sur 14 jours, au plus une fois par heure, à
 * l'ouverture et à chaque retour dans l'appli (26/11/2026 : une fois par jour, une séance de l'après-midi attendait le lendemain).
 */
export async function completerControles() {
  const cle = 'controle-complete'
  const derniere = (await db.reglages.get(cle))?.valeur as string | undefined
  if (derniere && derniere.length > 10 && Date.now() - Date.parse(derniere) < 3_600_000) return
  const c = await chargerContexte()
  // Sorties dont le fichier n'a pas de watts (audit du 16/12/2026) : plus redemandées, elles prenaient les 10 places
  const sansWatts = new Set(((await db.reglages.get(CLE_SANS_WATTS))?.valeur as string[] | undefined) ?? [])
  const manquent: Seance[] = []
  for (const s of await db.seances.where('date').aboveOrEqual(decalerJour(aujourdhui(), -14)).toArray()) {
    if (s.controle || s.blocs || !s.prevueId || !s.idExterne || s.source !== 'intervals' || sansWatts.has(s.idExterne)) continue
    const p = await db.prevues.get(s.prevueId)
    if (p?.velo?.etapes && p.velo.famille !== 'test') manquent.push(s)
  }
  if (manquent.length) {
    const lot = manquent.slice(-MAX_FLUX)
    const { flux } = await appeler<{ flux: Record<string, Flux> }>('flux', { ids: lot.map((s) => s.idExterne) })
    for (const s of lot) {
      const f = flux[s.idExterne!]
      if (f?.time?.length && !f.watts?.length) { sansWatts.add(s.idExterne!); continue }
      const prevue = await db.prevues.get(s.prevueId!)
      const cpBase = c.cpW ?? prevue?.velo?.cpW
      const cpW = cpBase && Math.round(cpBase * (s.zwift ? 1 : await facteurDehorsActuel()))
      if (!f?.time?.length || !f.watts?.length || !prevue?.velo?.etapes || !cpW) continue
      const w1Hz = reechantillonner1Hz(f.time, f.watts)
      const fc1Hz = f.heartrate?.length ? reechantillonner1Hz(f.time, f.heartrate) : undefined
      const blocs = blocsDeLaSeance(w1Hz, prevue, fc1Hz)
      const aControler = await etapesAControler(prevue, !s.zwift)
      const controle = aControler ? controlerSeance({ etapes: aControler, famille: prevue.velo.famille, w1Hz, fc1Hz, cpW, tours: f.tours, sv1W: c.sv1W, fcSv1: c.bornes[1], titre: prevue.titre }) : undefined
      if (!controle && !blocs) continue
      await enregistrer(db.seances, { ...(await db.seances.get(s.id))!, ...(blocs ? { blocs } : {}), ...(controle ? { controle } : {}) })
      if (controle) await noterReussite(prevue, controle)
    }
    await enregistrer(db.reglages, { id: CLE_SANS_WATTS, valeur: [...sansWatts].slice(-200) })
  }
  await enregistrer(db.reglages, { id: cle, valeur: new Date().toISOString() })
}

type Flux = { time?: number[]; heartrate?: number[]; watts?: number[]; tours?: Tour[]; wattsFichier?: number[] }
const CLE_SANS_WATTS = 'controle-sans-watts'
/** Fichiers demandés au serveur à la fois (il n'en renvoie pas plus : MAX_FLUX de la fonction intervals) */
const MAX_FLUX = 10

/**
 * « Réussie » posé par l'appli (audit du 16/12/2026) : retenu comme tel, pour pouvoir l'enlever si un nouveau contrôle
 * dit que la séance n'est pas tenue ; un choix fait à la main n'est jamais touché.
 */
async function noterReussite(prevue: SeancePrevue, controle: Controle) {
  if (['z2', 'z2-long', 'test'].includes(prevue.velo?.famille ?? 'z2')) return
  const p = (await db.prevues.get(prevue.id)) ?? prevue
  const tenue = controleTenu(controle)
  if (tenue && !p.resultat) await enregistrer(db.prevues, { ...p, resultat: 'reussie', resultatAuto: true })
  else if (!tenue && p.resultat === 'reussie' && p.resultatAuto) await enregistrer(db.prevues, { ...p, resultat: undefined, resultatAuto: undefined })
}

export async function recontrolerRecentes() {
  const cle = 'controle-version'
  if (((await db.reglages.get(cle))?.valeur as number | undefined) === VERSION_CONTROLE) return
  const c = await chargerContexte()
  const seances = (await db.seances.where('date').aboveOrEqual(decalerJour(aujourdhui(), -14)).toArray())
    .filter((s) => s.controle && s.prevueId && s.idExterne && s.source === 'intervals')
  // Par lots de 10 (audit du 16/12/2026 : au-delà, les plus récentes n'étaient jamais recontrôlées) ; la version n'est
  // notée faite que si chaque séance a reçu son fichier
  let toutes = true
  // Chaque séance avec tous ses enregistrements (Zwift, compteur, montre) ; au plus MAX_FLUX fichiers par appel
  const lots: Seance[][] = []
  for (const s of seances) {
    const n = 1 + (s.autresIds?.length ?? 0)
    const dernier = lots[lots.length - 1]
    if (dernier && dernier.reduce((a, x) => a + 1 + (x.autresIds?.length ?? 0), 0) + n <= MAX_FLUX) dernier.push(s)
    else lots.push([s])
  }
  for (const lot of lots) {
    const ids = lot.flatMap((s) => [s.idExterne!, ...(s.autresIds ?? [])]).slice(0, MAX_FLUX)
    const { flux } = await appeler<{ flux: Record<string, Flux> }>('flux', { ids })
    for (const s of lot) {
      const f = flux[s.idExterne!]
      if (!f?.time?.length) { toutes = false; continue }
      const prevue = await db.prevues.get(s.prevueId!)
      const cpBase = c.cpW ?? prevue?.velo?.cpW
      const cpW = cpBase && Math.round(cpBase * (s.zwift ? 1 : await facteurDehorsActuel()))
      const aControler = prevue ? await etapesAControler(prevue, !s.zwift) : undefined
      if (!f.watts?.length || !aControler || !prevue?.velo || !cpW) continue
      // L'enregistrement gardé seulement (Zwift à l'intérieur, le compteur dehors), ses tours d'abord
      const controle = controlerSeance({
        etapes: aControler, famille: prevue.velo.famille, w1Hz: reechantillonner1Hz(f.time, f.watts),
        fc1Hz: f.heartrate?.length ? reechantillonner1Hz(f.time, f.heartrate) : undefined, cpW, tours: f.tours, sv1W: c.sv1W, fcSv1: c.bornes[1], titre: prevue.titre,
      })
      const m = meilleursEfforts(f.wattsFichier?.length ? f.wattsFichier : reechantillonner1Hz(f.time, f.watts, true))
      const meilleurs = Object.keys(m).length ? m : s.meilleurs
      if (!controle) continue
      // Ressenti déjà noté sur un bloc : on le garde
      controle.lignes.forEach((l, i) => { const avant = s.controle!.lignes[i]; if (avant?.rpe !== undefined && avant.libelle === l.libelle) l.rpe = avant.rpe })
      const toursRecus = Object.fromEntries([s.idExterne!, ...(s.autresIds ?? [])].filter((id) => flux[id]?.tours?.length).map((id) => [id, flux[id].tours!.map((t) => [t.dureeSec, Math.round(t.w)] as [number, number])]))
      await enregistrer(db.seances, { ...(await db.seances.get(s.id))!, controle, ...(meilleurs ? { meilleurs } : {}), ...(Object.keys(toursRecus).length ? { toursRecus } : {}) })
      await noterReussite(prevue, controle)
    }
  }
  if (toutes) await enregistrer(db.reglages, { id: cle, valeur: VERSION_CONTROLE })
}

/**
 * Une seule fois (12/11/2026) : tes kJ de vélo par semaine sur 6 mois, pour le calcul de ta charge habituelle seulement
 * (pas ajoutés à tes séances). Sortie sans capteur : kJ estimés avec ta FC. Les sorties venues de Strava manquent
 * (Intervals ne les transmet pas). Rien sans Intervals relié.
 */
async function importerHistoriqueKj(relire = false) {
  const avant = (await db.reglages.get('historique-kj'))?.valeur as HistoriqueKj | undefined
  if (!(await lireEtat()).relie || (avant && !relire)) return
  const { activites, viaStrava } = await appeler<{ activites: Activite[]; viaStrava: number }>('activites', { oldest: decalerJour(aujourdhui(), -182) })
  const c = await chargerContexte()
  const semaines: Record<string, number> = {}
  const sorties = activites.filter((a) => sportDepuisType(a.type) === 'velo' && a.moving_time).map((a) => ({
    debut: a.start_date,
    kj: a.joules ? a.joules / 1000
      : a.average_watts ? (a.average_watts * a.moving_time!) / 1000
      : kjEstime({ dureeSec: a.moving_time!, fcMoy: a.average_heartrate, fcRepos: c.fcRepos, fcMax: c.fcMax, cpW: c.cpW ?? 220 }),
  }))
  for (const s of sansDoublons(sorties)) {
    // Jour en heure locale (une sortie lundi 0 h 30 compte bien dans ta semaine)
    const l = lundiDe(versJour(new Date(s.debut)))
    semaines[l] = (semaines[l] ?? 0) + s.kj
  }
  for (const l of Object.keys(semaines)) semaines[l] = Math.round(semaines[l])
  const total = (h?: Record<string, number>) => Object.values(h ?? {}).reduce((a, x) => a + x, 0)
  // Version 2 (12/11/2026) : doublons retirés ; une ancienne version (doublons possibles) est toujours remplacée
  const ancienne = !!avant && avant.version !== 2
  const mieux = !!avant && (ancienne || total(semaines) > total(avant.semaines) * 1.2)
  await enregistrer(db.reglages, { id: 'historique-kj', valeur: { ...avant, semaines: mieux || !avant ? semaines : avant.semaines, le: aujourdhui(), lu: new Date().toISOString(), viaStrava, version: 2, debut: avant ? (avant.debut ?? avant.le) : aujourdhui(), ...(mieux && !ancienne ? { complet: true } : {}) } satisfies HistoriqueKj })
  return { mieux }
}

/** Import complet (séances + données Garmin). Première fois : 90 derniers jours. */
/** Un seul import à la fois (audit du 14/11/2026) : un 2e appel attend la fin du premier au lieu de doubler les séances. */
let importEnCours: Promise<{ seances: number; mesures: number; viaStrava: number }> | null = null
export function importerIntervals(surProgression?: (n: number) => void) {
  importEnCours ??= importerIntervalsBrut(surProgression).finally(() => { importEnCours = null })
  return importEnCours
}

async function importerIntervalsBrut(surProgression?: (n: number) => void) {
  const etat = await lireEtat()
  const depuis = etat.depuis ?? decalerJour(aujourdhui(), -JOURS_HISTORIQUE)
  const mesures = await importerWellness(depuis)
  const { n, viaStrava } = await importerActivites(depuis, surProgression)
  await nettoyerDoublons()
  await nettoyerPeseesEffacees()
  await ecrireEtat({ ...(await lireEtat()), relie: true, depuis: decalerJour(aujourdhui(), -MARGE_JOURS), dernierImport: new Date().toISOString(), cleRefusee: false })
  await completerCourbe().catch(() => {})
  await completerDataScience().catch(() => {})
  return { seances: n, mesures, viaStrava }
}

/**
 * Une seule fois : recalcule les meilleurs efforts (1 s à 2 h) des séances vélo déjà importées, pour que la courbe de
 * puissance parte de tout l'historique. Version 4 (22/12/2026) : relus dans le fichier d'origine de chaque sortie
 * (le flux d'Intervals lissait les sprints) ; sans fichier lisible, la séance garde ses records.
 */
async function completerCourbe() {
  if (((await lireEtat()).courbeVersion ?? 0) >= 4) return
  const aRefaire = (await db.seances.toArray()).filter((s) => s.sport === 'velo' && s.source === 'intervals' && s.idExterne && s.kj)
  for (let i = 0; i < aRefaire.length; i += MAX_FLUX) {
    const lot = aRefaire.slice(i, i + MAX_FLUX)
    const { flux } = await appeler<{ flux: Record<string, Flux> }>('flux', { ids: lot.map((s) => s.idExterne) })
    for (const s of lot) {
      const f = flux[s.idExterne!]
      const w = f?.wattsFichier?.length ? f.wattsFichier : !s.meilleurs?.['10'] && f?.time?.length && f.watts?.length ? reechantillonner1Hz(f.time, f.watts, true) : undefined
      if (!w) continue
      const meilleurs = meilleursEfforts(w)
      if (Object.keys(meilleurs).length) await enregistrer(db.seances, { ...(await db.seances.get(s.id))!, meilleurs })
    }
  }
  await ecrireEtat({ ...(await lireEtat()), courbeVersion: 4 })
}

/**
 * Une seule fois (26/12/2026) : durabilité (efforts après X kJ/kg, avec ton poids du jour) et efficacité aérobie
 * standardisée sur les sorties vélo de l'année, pour que Progrès parte de ton historique.
 */
async function completerDataScience() {
  if (((await lireEtat()).dataVersion ?? 0) >= 1) return
  const c = await chargerContexte()
  const depuis = decalerJour(aujourdhui(), -365)
  const aFaire = (await db.seances.toArray()).filter((s) => s.sport === 'velo' && s.source === 'intervals' && s.idExterne && s.kj && s.date >= depuis && !s.terrainVtt)
  let toutes = true
  for (let i = 0; i < aFaire.length; i += MAX_FLUX) {
    const lot = aFaire.slice(i, i + MAX_FLUX)
    const { flux } = await appeler<{ flux: Record<string, Flux> }>('flux', { ids: lot.map((s) => s.idExterne) })
    for (const s of lot) {
      const f = flux[s.idExterne!]
      if (!f?.time?.length) { toutes = false; continue }
      if (!f.watts?.length) continue
      const w1Hz = reechantillonner1Hz(f.time, f.watts, true)
      const apresTravail = effortsApresTravail(w1Hz, (await poidsAu(s.date)) ?? c.poidsKg)
      const efficacite = f.heartrate?.length && !s.sansCeinture ? efficaciteStable(w1Hz, reechantillonner1Hz(f.time, f.heartrate, true), c.cpW) : undefined
      if (apresTravail || efficacite) await enregistrer(db.seances, { ...(await db.seances.get(s.id))!, ...(apresTravail ? { apresTravail } : {}), ...(efficacite ? { efficacite } : {}) })
    }
  }
  if (toutes) await ecrireEtat({ ...(await lireEtat()), dataVersion: 1 })
}

/** Import automatique à l'ouverture (au plus une fois par heure, silencieux en cas d'échec). */
export async function importerIntervalsSiBesoin() {
  const etat = await lireEtat()
  if (!etat.relie) return
  // Le matin (avant midi), toutes les 20 min : les chiffres de la nuit arrivent parfois en plusieurs fois ; sinon toutes les heures
  const delai = new Date().getHours() < 12 ? 20 * 60_000 : 3600_000
  if (etat.dernierImport && Date.now() - new Date(etat.dernierImport).getTime() < delai) return
  await importerIntervals().catch(async (e: Error) => {
    if (/clé intervals\.icu refusée/i.test(e.message)) await ecrireEtat({ ...(await lireEtat()), cleRefusee: true })
  })
}
