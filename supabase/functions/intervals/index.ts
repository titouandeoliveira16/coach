// Fonction serveur Supabase « intervals » (Deno).
// Garde la clé API Intervals.icu chiffrée côté serveur et relaie les données vers l'appli.
//
// Routes (toutes en POST, utilisateur Coach connecté) :
//   /intervals/cle          { cle, athlete? } → vérifie la clé auprès d'Intervals puis l'enregistre (chiffrée)
//   /intervals/etat         → { connecte, athlete }
//   /intervals/deconnexion  → efface la clé
//   /intervals/activites    { oldest } → liste des activités depuis cette date (sans flux)
//   /intervals/flux         { ids } → flux temps / FC / puissance / vitesse (jamais de GPS), 10 activités max
//   /intervals/wellness     { oldest } → VFC, FC de repos, sommeil, poids par jour
//   /intervals/planifier    { id?, date, nom, description, dureeSec, indoor } → crée (ou met à jour) une séance prévue
//                           dans le calendrier Intervals ; Intervals l'envoie ensuite à Garmin, et à Zwift si « indoor »
//   /intervals/retirer      { id } → supprime cette séance prévue du calendrier Intervals
//
// Secret CLE_CHIFFREMENT (clé de chiffrement dédiée, 18/11/2026) ; sans lui, repli sur l'ancienne clé.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { Decoder, Stream } from 'npm:@garmin/fitsdk@21.218.0'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const API = 'https://intervals.icu/api/v1'
const MAX_FLUX = 10

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// ---------- Chiffrement AES-GCM de la clé API ----------

const b64 = (o: Uint8Array) => btoa(String.fromCharCode(...o))
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
// Clé dédiée CLE_CHIFFREMENT (secret de la fonction, audit du 18/11/2026) : avant, la clé était tirée de la clé « service
// role », si bien qu'une fuite de celle-ci exposait aussi les clés et mots de passe gardés. Valeurs nouvelles : « v2:… » ;
// les anciennes se lisent encore avec l'ancienne clé et sont rechiffrées à leur prochaine lecture.
const cles = new Map<string, CryptoKey>()
async function cleDe(etiquette: string, v2: boolean) {
  const secret = v2 ? Deno.env.get('CLE_CHIFFREMENT') : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret) throw new Error('Clé de chiffrement absente du serveur.')
  const id = `${v2 ? 'v2' : 'v1'}|${etiquette}`
  if (!cles.has(id)) {
    const brute = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${etiquette}|${secret}`)))
    cles.set(id, await crypto.subtle.importKey('raw', brute, 'AES-GCM', false, ['encrypt', 'decrypt']))
  }
  return cles.get(id)!
}
const avecCleDediee = () => !!Deno.env.get('CLE_CHIFFREMENT')
const estAncien = (valeur: string) => !valeur.startsWith('v2:') && avecCleDediee()
async function chiffrer(texte: string, etiquette: string) {
  const v2 = avecCleDediee()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cleDe(etiquette, v2), new TextEncoder().encode(texte)))
  return `${v2 ? 'v2:' : ''}${b64(iv)}.${b64(ct)}`
}
async function dechiffrer(valeur: string, etiquette: string) {
  const v2 = valeur.startsWith('v2:')
  const [iv, ct] = valeur.replace(/^v2:/, '').split('.').map(deB64)
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await cleDe(etiquette, v2), ct))
}

// ---------- Appels Intervals.icu ----------

const entete = (cleApi: string) => ({ Authorization: `Basic ${btoa(`API_KEY:${cleApi}`)}` })

async function intervals(chemin: string, cleApi: string) {
  // Délai maximum (audit de vitesse du 20/11/2026) : Intervals qui ne répond pas ne bloque plus l'import
  const r = await fetch(`${API}${chemin}`, { headers: entete(cleApi), signal: AbortSignal.timeout(15_000) })
  if (r.status === 401 || r.status === 403) throw new Error('CLE')
  if (r.status === 429) throw new Error('LIMITE')
  if (!r.ok) throw new Error(`Intervals.icu ${r.status}`)
  return r.json()
}

/** Écriture dans Intervals.icu (calendrier). */
async function intervalsEcrire(chemin: string, cleApi: string, methode: 'POST' | 'PUT' | 'DELETE', corps?: unknown) {
  const r = await fetch(`${API}${chemin}`, {
    method: methode,
    headers: { ...entete(cleApi), 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    signal: AbortSignal.timeout(15_000),
  })
  if (r.status === 401 || r.status === 403) throw new Error('CLE')
  if (r.status === 429) throw new Error('LIMITE')
  if (!r.ok) throw new Error(`Intervals.icu ${r.status} : ${(await r.text()).slice(0, 200)}`)
  return r.status === 204 ? {} : r.json().catch(() => ({}))
}

async function compte(userId: string) {
  const { data } = await admin.from('intervals_cles').select('*').eq('user_id', userId).maybeSingle()
  if (!data) return null
  const cle = await dechiffrer(data.cle_chiffre, 'coach-intervals')
  // Ancienne clé de chiffrement : rechiffrée avec la clé dédiée
  if (estAncien(data.cle_chiffre)) await admin.from('intervals_cles').update({ cle_chiffre: await chiffrer(cle, 'coach-intervals') }).eq('user_id', userId)
  return { athlete: data.athlete_id as string, cle }
}

/**
 * Fichier d'origine de l'activité (.FIT, parfois compressé) : ses tours (laps : durée, watts et FC moyens) et sa
 * puissance seconde par seconde (22/12/2026 : le flux « watts » d'Intervals lissait les sprints d'une séance Zwift,
 * 771 W sur 10″ au lieu de 979 W dans le fichier : records et courbe de puissance faux).
 */
async function lireFichier(id: string, cleApi: string) {
  const r = await fetch(`${API}/activity/${id}/file`, { headers: entete(cleApi), signal: AbortSignal.timeout(15_000) })
  if (!r.ok) return { tours: [], watts: [] }
  let octets = new Uint8Array(await r.arrayBuffer())
  if (octets[0] === 0x1f && octets[1] === 0x8b) octets = new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const stream = Stream.fromByteArray(Array.from(octets))
  if (!Decoder.isFIT(stream)) return { tours: [], watts: [] }
  const { messages } = new Decoder(stream).read()
  const tours = ((messages.lapMesgs ?? []) as { totalElapsedTime?: number; totalTimerTime?: number; avgPower?: number; avgHeartRate?: number }[])
    .map((l) => ({ dureeSec: Math.round(Number(l.totalElapsedTime ?? l.totalTimerTime ?? 0)), w: Number(l.avgPower ?? 0), ...(l.avgHeartRate ? { fc: Math.round(Number(l.avgHeartRate)) } : {}) }))
    .filter((l) => l.dureeSec > 0)
  // Puissance par seconde de pédalage : les pauses (trou de plus de 5 s) sont sautées, un trou court garde la valeur
  const points = ((messages.recordMesgs ?? []) as { timestamp?: Date; power?: number }[]).filter((p) => p.timestamp)
  const watts: number[] = []
  for (let i = 0; i < points.length; i++) {
    const ecart = i + 1 < points.length ? Math.round((+points[i + 1].timestamp! - +points[i].timestamp!) / 1000) : 1
    const n = ecart > 5 ? 1 : Math.max(1, ecart)
    for (let k = 0; k < n; k++) watts.push(Math.round(Number(points[i].power ?? 0)))
  }
  return { tours, watts: watts.some((w) => w > 0) ? watts : [] }
}

const SPORTS = new Set(['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'Run', 'TrailRun', 'VirtualRun',
  // Renfo : remonte pour cocher la séance prévue et compter dans les calories (pas dans la charge)
  'WeightTraining', 'Workout', 'Crossfit', 'Pilates', 'Yoga'])
const aujourdhui = () => new Date().toISOString().slice(0, 10)

// Valeurs venues de l'appli contrôlées avant d'aller dans une adresse d'Intervals (audit du 14/11/2026)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[A-Za-z0-9_-]{1,40}$/
const date = (v: unknown) => { if (typeof v !== 'string' || !DATE.test(v)) throw new Error('Date invalide.'); return v }
const ident = (v: unknown) => { const x = String(v ?? ''); if (!ID.test(x)) throw new Error('Identifiant invalide.'); return encodeURIComponent(x) }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const route = new URL(req.url).pathname.split('/').pop()

  try {
    const jeton = req.headers.get('Authorization')?.replace('Bearer ', '')
    const { data } = jeton ? await admin.auth.getUser(jeton) : { data: { user: null } }
    const user = data.user
    if (!user) return json({ erreur: 'Connecte-toi à ton compte Cycle.' }, 401)
    const corps = await req.json().catch(() => ({}))

    if (route === 'cle') {
      const cleApi = String(corps.cle ?? '').trim()
      if (!cleApi) return json({ erreur: 'Clé manquante.' }, 400)
      // « 0 » = l'athlète propriétaire de la clé
      const profil = await intervals(`/athlete/${corps.athlete ? ident(corps.athlete) : '0'}`, cleApi)
      const { error } = await admin.from('intervals_cles').upsert({
        user_id: user.id, athlete_id: String(profil.id), cle_chiffre: await chiffrer(cleApi, 'coach-intervals'), maj_le: new Date().toISOString(),
      })
      if (error) throw error
      return json({ connecte: true, athlete: profil.id, nom: profil.name })
    }

    if (route === 'etat') {
      const { data: ligne } = await admin.from('intervals_cles').select('athlete_id').eq('user_id', user.id).maybeSingle()
      return json({ connecte: !!ligne, athlete: ligne?.athlete_id ?? null })
    }

    if (route === 'deconnexion') {
      await admin.from('intervals_cles').delete().eq('user_id', user.id)
      return json({ ok: true })
    }

    const c = await compte(user.id)
    if (!c) return json({ erreur: 'Intervals.icu n’est pas relié.' }, 409)

    if (route === 'activites') {
      const liste = (await intervals(`/athlete/${c.athlete}/activities?oldest=${date(corps.oldest)}&newest=${aujourdhui()}`, c.cle)) as Record<string, unknown>[]
      const viaStrava = liste.filter((a) => a.source === 'STRAVA').length
      const activites = liste
        .filter((a) => a.source !== 'STRAVA' && SPORTS.has(String(a.type)))
        .map((a) => ({
          id: String(a.id), nom: a.name, type: a.type, start_date: a.start_date ?? a.start_date_local,
          moving_time: a.moving_time, distance: a.distance, total_elevation_gain: a.total_elevation_gain, trainer: a.trainer,
          average_heartrate: a.average_heartrate, max_heartrate: a.max_heartrate, average_watts: a.icu_average_watts,
          joules: a.icu_joules, average_cadence: a.average_cadence,
        }))
      return json({ activites, viaStrava })
    }

    if (route === 'flux') {
      const ids = (Array.isArray(corps.ids) ? corps.ids : []).slice(0, MAX_FLUX).map((x: unknown) => String(x)).filter((x: string) => ID.test(x))
      const flux: Record<string, Record<string, unknown[]>> = {}
      // Par 3 en même temps (20/11/2026) : plus rapide, sans dépasser la limite de requêtes d'Intervals
      const unFlux = async (id: string) => {
        // Échec (coupure, trop de requêtes) signalé (audit du 18/11/2026) : avant, il passait pour « pas de flux » et la
        // séance était enregistrée sans zones ni courbe, jamais relue
        let echec = false
        const series = (await intervals(`/activity/${id}/streams.json?types=time,heartrate,watts,velocity_smooth`, c.cle).catch(() => { echec = true; return [] })) as { type: string; data: unknown[] }[]
        flux[id] = Object.fromEntries(series.map((s) => [s.type, s.data]))
        if (echec) flux[id].echec = [1]
        // Tours (laps) de l'activité, lus dans son fichier d'origine (21/12/2026) : Zwift en crée un par étape de la séance
        // (10″, 30″, 1′…), le compteur un par circuit ; durée, watts et FC moyens de chacun, comme sur Zwift ou le compteur.
        // Les « intervalles » d'Intervals sont détectés par lui (un 10″ y devenait 17″ à 751 W) : seulement sans fichier.
        const fichier = await lireFichier(id, c.cle).catch(() => ({ tours: [], watts: [] as number[] }))
        if (fichier.watts.length) flux[id].wattsFichier = fichier.watts
        const laps = fichier.tours
        if (laps.length >= 2) flux[id].tours = laps
        else {
          const tours = (await intervals(`/activity/${id}/intervals`, c.cle).catch(() => ({}))) as { icu_intervals?: Record<string, unknown>[] }
          flux[id].tours = (tours.icu_intervals ?? []).map((t) => ({
            dureeSec: Number(t.elapsed_time ?? t.moving_time ?? 0), w: Number(t.average_watts ?? 0),
            ...(t.average_heartrate ? { fc: Math.round(Number(t.average_heartrate)) } : {}),
          }))
        }
      }
      for (let i = 0; i < ids.length; i += 3) await Promise.all(ids.slice(i, i + 3).map(unFlux))
      return json({ flux })
    }

    if (route === 'wellness') {
      const jours = (await intervals(`/athlete/${c.athlete}/wellness?oldest=${date(corps.oldest)}&newest=${aujourdhui()}`, c.cle)) as Record<string, unknown>[]
      return json({
        jours: jours.map((j) => ({ date: j.id, hrv: j.hrv, restingHR: j.restingHR, sleepSecs: j.sleepSecs, weight: j.weight, steps: j.steps })),
      })
    }

    if (route === 'planifier') {
      // Séance structurée (texte au format du « workout builder » d'Intervals), sans ERG côté Zwift
      const evenement = {
        category: 'WORKOUT', type: 'Ride', start_date_local: `${date(corps.date)}T00:00:00`, name: corps.nom,
        description: corps.description, moving_time: corps.dureeSec, indoor: !!corps.indoor,
      }
      const e = (corps.id
        ? await intervalsEcrire(`/athlete/${c.athlete}/events/${ident(corps.id)}`, c.cle, 'PUT', evenement)
        : await intervalsEcrire(`/athlete/${c.athlete}/events`, c.cle, 'POST', evenement)) as { id?: number | string }
      return json({ id: e.id !== undefined ? String(e.id) : corps.id })
    }

    if (route === 'retirer') {
      await intervalsEcrire(`/athlete/${c.athlete}/events/${ident(corps.id)}`, c.cle, 'DELETE')
      return json({ ok: true })
    }

    return json({ erreur: 'Route inconnue' }, 404)
  } catch (e) {
    const m = (e as Error).message
    if (m === 'CLE') return json({ erreur: 'Clé Intervals.icu refusée : vérifie-la (Settings → Developer Settings).' }, 400)
    if (m === 'LIMITE') return json({ erreur: 'Trop de requêtes vers Intervals.icu : réessaie dans quelques minutes.' }, 429)
    return json({ erreur: m }, 500)
  }
})
