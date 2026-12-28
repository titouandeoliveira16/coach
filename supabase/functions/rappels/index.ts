// Fonction serveur Supabase « rappels » (Deno) : notifications de l'appli Coach (Web Push).
//
// Routes (POST) :
//   /rappels/cle          → clé publique VAPID (créée au premier appel, rangée dans push_config)
//   /rappels/abonner      { abonnement, fuseau, heure, peseeJours, peseeDates } → enregistre cet appareil (utilisateur connecté)
//   /rappels/desabonner   { endpoint } → retire cet appareil (utilisateur connecté)
//   /rappels/message      { id } → notification du destinataire d'un message que tu viens d'envoyer (onglet Messages)
//   /rappels/tester       → envoie une notification de test à tes appareils (utilisateur connecté)
//   /rappels/envoyer      → appelé toutes les 15 min par pg_cron, avec l'en-tête secret « x-coach-cron » (table
//                           secret_cron, sql/06) : sans lui, refusé. Chaque rappel n'est envoyé qu'une fois par jour.
//
// Rappels : chaque matin (sauf si « Ton matin » est déjà rempli), pesée les jours choisis (sauf si déjà faite),
// saisie du budget le soir si activée dans l'appli (sauf si déjà faite ; le 1er du mois : annonce du bilan),
// et le 5 du mois à 9 h : relevés du mois (placements seulement : les livrets suivent les virements), une fois les revenus de début de mois arrivés.
// Nouvelle sortie : dès qu'une nouvelle activité arrive sur Intervals.icu (montre, Zwift, Strava), une notification
// (comme Strava) ; la clé Intervals est lue chiffrée, avec la même clé de chiffrement que la fonction « intervals ».
// Test CP d'un coaché : un message de son entraîneur, envoyé tout seul (CP estimée, rappel de la saisir).
// Aucun secret à ajouter : les clés VAPID sont créées et gardées par la fonction elle-même.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aConfirmer, debutFenetre, type AbonnementS, type CategorieS, type EtatsS, type MouvementS } from './abonnements.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const CONTACT = 'https://titouandeoliveira16.github.io/coach/'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// ---------- Web Push (RFC 8291 : chiffrement aes128gcm ; RFC 8292 : VAPID) ----------
// --- debut webpush ---
const enc = new TextEncoder()
const b64url = (o: Uint8Array) => btoa(String.fromCharCode(...o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const deB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))
const concat = (...l: Uint8Array[]) => {
  const r = new Uint8Array(l.reduce((a, x) => a + x.length, 0))
  let i = 0
  for (const x of l) {
    r.set(x, i)
    i += x.length
  }
  return r
}
async function hmac(cle: Uint8Array, donnees: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', cle, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, donnees))
}

export interface ClesVapid {
  publique: string // point P-256 non compressé, base64url (applicationServerKey)
  privee: JsonWebKey
}

export async function creerClesVapid(): Promise<ClesVapid> {
  const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return {
    publique: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))),
    privee: await crypto.subtle.exportKey('jwk', p.privateKey),
  }
}

/** En-tête Authorization VAPID pour un point d'envoi. */
async function enteteVapid(endpoint: string, cles: ClesVapid) {
  const corps = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }
  const nonSigne = `${b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64url(enc.encode(JSON.stringify(corps)))}`
  const k = await crypto.subtle.importKey('jwk', cles.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(nonSigne)))
  return `vapid t=${nonSigne}.${b64url(sig)}, k=${cles.publique}`
}

/** Chiffre un message pour un abonnement (p256dh, auth). */
export async function chiffrerMessage(p256dh: string, auth: string, texte: string) {
  const uaPublic = deB64url(p256dh)
  const secretAuth = deB64url(auth)
  const ephemere = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemere.publicKey))
  const cleUa = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const secretEcdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: cleUa }, ephemere.privateKey, 256))
  const prkCle = await hmac(secretAuth, secretEcdh)
  const ikm = (await hmac(prkCle, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))).slice(0, 32)
  const sel = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hmac(sel, ikm)
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, concat(enc.encode(texte), new Uint8Array([2]))))
  const rs = new Uint8Array([0, 0, 16, 0]) // 4096
  return concat(sel, rs, new Uint8Array([asPublic.length]), asPublic, chiffre)
}

/** Envoie une notification. Renvoie le statut HTTP du service de push (404 / 410 : abonnement expiré). */
export async function envoyerPush(abonnement: { endpoint: string; keys: { p256dh: string; auth: string } }, message: unknown, cles: ClesVapid) {
  const corps = await chiffrerMessage(abonnement.keys.p256dh, abonnement.keys.auth, JSON.stringify(message))
  const r = await fetch(abonnement.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await enteteVapid(abonnement.endpoint, cles),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(4 * 3600),
      Urgency: 'high',
    },
    body: corps,
    // Un service de push qui ne répond pas ne bloque plus tout l'envoi (audit du 18/11/2026)
    signal: AbortSignal.timeout(8000),
  })
  return r.status
}
// --- fin webpush ---

// ---------- Clés et abonnements ----------

async function cles(): Promise<ClesVapid> {
  const { data } = await admin.from('push_config').select('*').eq('id', 1).maybeSingle()
  if (data) return { publique: data.cle_publique, privee: JSON.parse(data.cle_privee) }
  const c = await creerClesVapid()
  await admin.from('push_config').upsert({ id: 1, cle_publique: c.publique, cle_privee: JSON.stringify(c.privee) }, { onConflict: 'id', ignoreDuplicates: true })
  // Deux appels simultanés : on relit la clé réellement gardée
  const { data: gardee } = await admin.from('push_config').select('*').eq('id', 1).single()
  return { publique: gardee.cle_publique, privee: JSON.parse(gardee.cle_privee) }
}

/** Date (AAAA-MM-JJ), heure (HH:MM) et jour de la semaine (0 = dimanche) dans un fuseau. */
function maintenantDans(fuseau: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  )
  const date = `${p.year}-${p.month}-${p.day}`
  return { date, heure: `${p.hour}:${p.minute}`, jour: new Date(`${date}T12:00:00Z`).getUTCDay() }
}

const NOTES = ['sommeil', 'energie', 'jambes', 'motivation', 'serenite']

async function ligne(userId: string, table: string, cle: string) {
  const { data } = await admin.from('donnees').select('valeur, supprime').eq('user_id', userId).eq('table_nom', table).eq('cle', cle).maybeSingle()
  return data && !data.supprime ? (data.valeur as Record<string, unknown>) : undefined
}

// ---------- Séances remontées (Intervals.icu) ----------
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
// Même chiffrement que la fonction « intervals » : « v2:… » avec la clé dédiée CLE_CHIFFREMENT, sinon l'ancienne clé
const clesIntervals = new Map<string, CryptoKey>()
async function dechiffrerCleIntervals(valeur: string) {
  const v2 = valeur.startsWith('v2:')
  const secret = v2 ? Deno.env.get('CLE_CHIFFREMENT') : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret) throw new Error('Clé de chiffrement absente du serveur.')
  const id = v2 ? 'v2' : 'v1'
  if (!clesIntervals.has(id)) {
    const brute = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`coach-intervals|${secret}`)))
    clesIntervals.set(id, await crypto.subtle.importKey('raw', brute, 'AES-GCM', false, ['decrypt']))
  }
  const [iv, ct] = valeur.replace(/^v2:/, '').split('.').map(deB64)
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, clesIntervals.get(id)!, ct))
}
const dureeTexte = (sec: number) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')}` : `${Math.round(sec / 60)} min`)

/**
 * Nouvelles activités sur Intervals.icu depuis le dernier passage (2 derniers jours) : une notification par séance.
 * Les activités déjà vues sont gardées dans tes données (réglage « notif-seances ») ; au premier passage, rien n'est
 * envoyé (on mémorise seulement ce qui existe déjà).
 */
async function seancesRemontees(userId: string, date: string) {
  const { data: c } = await admin.from('intervals_cles').select('*').eq('user_id', userId).maybeSingle()
  if (!c) return []
  const cle = await dechiffrerCleIntervals(c.cle_chiffre)
  const depuis = new Date(Date.parse(`${date}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10)
  const r = await fetch(`https://intervals.icu/api/v1/athlete/${c.athlete_id}/activities?oldest=${depuis}&newest=${date}`, { headers: { Authorization: `Basic ${btoa(`API_KEY:${cle}`)}` }, signal: AbortSignal.timeout(8000) })
  if (!r.ok) return []
  const activites = ((await r.json()) as { id: string; name?: string; type?: string; start_date?: string; moving_time?: number; elapsed_time?: number; distance?: number; icu_joules?: number }[]).filter((a) => a.id)
  const etat = (await ligne(userId, 'reglages', 'notif-seances'))?.valeur as { vus?: string[] } | undefined
  const vus = new Set(etat?.vus ?? [])
  // Même séance vue par Zwift et par la montre (12/12/2026) : une seule notification, celle de Zwift (sinon la plus longue),
  // et rien si une version de cette séance a déjà été annoncée. Même séance = elles se chevauchent sur au moins la moitié
  // de la plus courte (comme la fusion des doublons dans l'appli).
  type Act = (typeof activites)[number]
  const plage = (a: Act) => { const d = Date.parse(a.start_date ?? ''); return [d, d + (a.elapsed_time ?? a.moving_time ?? 0) * 1000] }
  const memeSeance = (a: Act, b: Act) => {
    const [a0, a1] = plage(a), [b0, b1] = plage(b)
    if (!a0 || !b0) return false
    return Math.min(a1, b1) - Math.max(a0, b0) >= 0.5 * Math.min(a1 - a0, b1 - b0)
  }
  const annoncees = activites.filter((a) => vus.has(String(a.id)))
  const candidates = (etat ? activites.filter((a) => !vus.has(String(a.id))) : [])
    .sort((a, b) => Number(!!b.type?.startsWith('Virtual')) - Number(!!a.type?.startsWith('Virtual')) || (b.moving_time ?? 0) - (a.moving_time ?? 0))
  const nouvelles: Act[] = []
  for (const a of candidates) if (![...annoncees, ...nouvelles].some((b) => memeSeance(a, b))) nouvelles.push(a)
  if (!etat || nouvelles.length) {
    const tous = [...new Set([...(etat?.vus ?? []), ...activites.map((a) => String(a.id))])].slice(-60)
    await admin.from('donnees').upsert({ user_id: userId, table_nom: 'reglages', cle: 'notif-seances', valeur: { id: 'notif-seances', valeur: { vus: tous } }, supprime: false, modifie_le: new Date().toISOString() }, { onConflict: 'user_id,table_nom,cle' })
  }
  return nouvelles.map((a) => ({
    titre: '🚴 Nouvelle sortie',
    texte: [dureeTexte(a.moving_time ?? 0), a.distance ? `${(a.distance / 1000).toFixed(1).replace('.', ',')} km` : '', a.icu_joules ? `${Math.round(a.icu_joules / 1000)} kJ` : ''].filter(Boolean).join(' · '),
    tag: `seance-${a.id}`, url: './#/entrainement/semaine',
  }))
}

/** Heure du rappel de pesée (avant le petit-déjeuner). */
const HEURE_PESEE = '07:00'

/** "AAAA-MM-JJ" du lendemain. */
function lendemain(date: string) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Nombre d'échéances à confirmer ce jour-là (abonnements, revenus et virements réguliers), même règle que l'appli. */
async function nombreAConfirmer(userId: string, date: string) {
  const v = (await ligne(userId, 'reglages', 'abonnements'))?.valeur as { abonnements?: AbonnementS[]; etatsAbonnements?: EtatsS } | undefined
  if (!v?.abonnements?.length) return 0
  const { data } = await admin.from('donnees').select('valeur').eq('user_id', userId).eq('table_nom', 'mouvements').eq('supprime', false)
    .gte('valeur->>date', debutFenetre(date))
  const { data: cats } = await admin.from('donnees').select('valeur').eq('user_id', userId).eq('table_nom', 'categories').eq('supprime', false)
  return aConfirmer(v.abonnements, v.etatsAbonnements ?? {}, (data ?? []).map((x) => x.valeur as MouvementS),
    (cats ?? []).map((x) => x.valeur as CategorieS), date).length
}

/**
 * Relevés à faire ce mois-ci, comme la carte « À faire » de l'appli (audit du 14/12/2026 : avant, la notification du 5
 * partait même sans placement) : placements et comptes joints ouverts avant ce mois, sans relevé depuis le 1er.
 */
async function relevesAFaire(userId: string, date: string) {
  const premier = `${date.slice(0, 7)}-01`
  const { data } = await admin.from('donnees').select('valeur').eq('user_id', userId).eq('table_nom', 'comptes').eq('supprime', false)
  const comptes = (data ?? []).map((x) => x.valeur as { id: string; type: string; archive?: boolean; dateDepart: string })
    .filter((c) => !c.archive && (c.type === 'investissement' || c.type === 'joint') && c.dateDepart < premier)
  if (!comptes.length) return 0
  const { data: rel } = await admin.from('donnees').select('valeur').eq('user_id', userId).eq('table_nom', 'releves').eq('supprime', false)
    .gte('valeur->>date', premier)
  const faits = new Set((rel ?? []).map((x) => (x.valeur as { compteId: string }).compteId))
  return comptes.filter((c) => !faits.has(c.id)).length
}

/** Vrai si l'utilisateur a des comptes dans le Budget. */
async function utiliseBudget(userId: string) {
  const { data } = await admin.from('donnees').select('cle').eq('user_id', userId).eq('table_nom', 'comptes').eq('supprime', false).limit(1)
  return !!data?.length
}

/**
 * Vrai si `heure` ("HH:MM") tombe dans l'heure qui commence à `debut`. Audit du 9/12/2026 : avant, seul le quart d'heure
 * de `debut` comptait, et un passage raté du serveur (environ 1 sur 13) faisait perdre le rappel du jour ; maintenant les
 * passages suivants le rattrapent, et le rappel ne part qu'une fois par jour (`envoyes`).
 */
function dansLHeure(heure: string, debut: string) {
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  const ecart = min(heure) - min(debut)
  return ecart >= 0 && ecart < 60
}

/** Vrai si un mouvement du budget a été saisi ou modifié aujourd'hui (dans le fuseau de l'appareil). */
async function saisiAujourdhui(userId: string, fuseau: string, date: string) {
  // Confirmer un abonnement n'est pas une saisie (audit du 14/12/2026 : avant, ça coupait le vrai rappel)
  const { data } = await admin.from('donnees').select('modifie_le').eq('user_id', userId).eq('table_nom', 'mouvements').eq('supprime', false)
    .is('valeur->>abonnementId', null).order('modifie_le', { ascending: false }).limit(1).maybeSingle()
  if (!data) return false
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuseau }).format(new Date(data.modifie_le)) === date
}

/** Traite une liste par paquets de `taille` en parallèle (audit du 18/11/2026 : avant, un appareil après l'autre). */
async function parPaquets<T, R>(liste: T[], taille: number, f: (x: T) => Promise<R>) {
  const res: R[] = []
  for (let i = 0; i < liste.length; i += taille) res.push(...(await Promise.all(liste.slice(i, i + taille).map(f))))
  return res
}

async function envoyerRappels() {
  const c = await cles()
  const { data: abonnements } = await admin.from('push_abonnements').select('*')
  let envoyes = 0
  // Séances remontées : une fois par personne (sur tous ses appareils)
  const remontees = new Map<string, { titre: string; texte: string; tag: string; url: string }[]>()
  // Deux applis (3/12/2026) : chaque appareil inscrit dit de quelle appli il vient (colonne « appli », sql/11) ;
  // les rappels vélo vont à Cycle, ceux d'argent à Budget
  const parPersonne = [...new Map((abonnements ?? []).map((a) => [a.user_id, a])).values()]
  await parPaquets(parPersonne, 5, async (a) => {
    remontees.set(a.user_id, await seancesRemontees(a.user_id, maintenantDans(fuseauValide(a.fuseau) ? a.fuseau : 'Europe/Paris').date).catch(() => []))
  })
  // Erreurs de l'appli (tous comptes, sql/07) : le coach est prévenu dès qu'il y en a de nouvelles
  try {
    envoyes += await prevenirCoachs((abonnements ?? []).filter((a) => a.appli !== 'budget'), c)
  } catch (e) {
    console.error('rappels : alerte erreurs impossible', (e as Error).message)
  }
  // Test CP d'un coaché : le message de son entraîneur est déposé ici, puis notifié par le filet juste en dessous
  // (au passage suivant : il attend 2 min)
  try {
    await messagesTestCp()
  } catch (e) {
    console.error('rappels : messages test CP', (e as Error).message)
  }
  try {
    envoyes += await messagesEnAttente(c)
  } catch (e) {
    console.error('rappels : messages en attente', (e as Error).message)
  }
  // Un abonnement en erreur (données anciennes invalides…) ne coupe plus les rappels des autres
  const n = await parPaquets(abonnements ?? [], 5, async (a) => {
    try {
      return await rappelsDe(a, c, a.appli === 'budget' ? [] : remontees.get(a.user_id) ?? [])
    } catch (e) {
      console.error('rappels : abonnement ignoré', a.user_id, (e as Error).message)
      return 0
    }
  })
  return envoyes + n.reduce((x, y) => x + y, 0)
}

/**
 * Notification d'un message à son destinataire (appli Cycle), avec le nombre de ses messages pas lus pour la pastille
 * de l'icône ; le message est ensuite marqué « notifié » (une seule notification par message).
 */
// deno-lint-ignore no-explicit-any
async function notifierMessage(m: any, c: ClesVapid) {
  const { data: pris } = await admin.from('messages').update({ notifie: true }).eq('id', m.id).eq('notifie', false).select('id')
  if (!pris?.length) return 0
  const versCoach = m.de === m.athlete_id
  const pour = versCoach ? m.coach_id : m.athlete_id
  const { data: lien } = await admin.from('coaching').select('nom_coach, nom_athlete').eq('coach_id', m.coach_id).eq('athlete_id', m.athlete_id).single()
  const { count } = await admin.from('messages').select('id', { count: 'exact', head: true })
    .or(`coach_id.eq.${pour},athlete_id.eq.${pour}`).neq('de', pour).is('lu_le', null)
  const nom = versCoach ? lien?.nom_athlete : lien?.nom_coach
  // Sans le texte sur l'écran verrouillé (audit du 16/12/2026, choix de Titouan) : un message peut parler de santé
  const texte = m.question ? 'Une question pour toi : ouvre Cycle pour répondre.' : 'Ouvre Cycle pour le lire.'
  const { data: abonnements } = await admin.from('push_abonnements').select('*').eq('user_id', pour).neq('appli', 'budget')
  let n = 0
  for (const a of abonnements ?? []) {
    const statut = await envoyerPush(a.abonnement, {
      titre: `💬 Nouveau message${nom ? ` de ${nom}` : ''}`, texte,
      tag: `message-${m.id}`, url: './#/entrainement/messages', badge: count ?? 1,
    }, c).catch(() => 0)
    if (statut === 404 || statut === 410) await admin.from('push_abonnements').delete().eq('endpoint', a.endpoint)
    if (statut >= 200 && statut < 300) n++
  }
  // Aucune notification partie (réseau, Apple indisponible, pas encore d'appareil inscrit) : la tâche des 15 min
  // réessaiera (audit du 16/12/2026)
  if (!n) await admin.from('messages').update({ notifie: false }).eq('id', m.id)
  return n
}

/** Filet : messages pas encore notifiés (appli coupée juste après l'envoi, message déposé par le serveur). */
async function messagesEnAttente(c: ClesVapid) {
  const avant = new Date(Date.now() - 2 * 60_000).toISOString()
  const depuis = new Date(Date.now() - 24 * 3600_000).toISOString()
  const { data } = await admin.from('messages').select('*').eq('notifie', false).lt('cree_le', avant).gt('cree_le', depuis).limit(50)
  let n = 0
  for (const m of data ?? []) n += await notifierMessage(m, c).catch(() => 0)
  return n
}

const fmtW = (w: number) => `${Math.round(w)} W`
const fmtKg = (x: number) => x.toFixed(1).replace('.', ',')

/**
 * Après chaque test CP d'un coaché (18/12/2026, choix de Titouan) : un message de son entraîneur, envoyé tout seul,
 * avec ses puissances 3′ et 12′, la CP estimée (modèle travail-durée, comme le calculateur de l'appli) et le rappel de
 * la saisir pour que zones et watts suivent. Un seul message par test (réglage « message-test-cp » du coaché).
 * Rien si un effort n'a pas été tenu jusqu'au bout ou si le résultat est impossible (12′ ≥ 3′).
 * Puissances : celles des 2 blocs du test (choix de Titouan, 20/12/2026), lues par l'appli à l'import. Si le coaché a
 * déjà saisi son test : on compare à sa CP d'avant, et on le prévient si sa saisie ne colle pas avec le test (plus de 3 W).
 */
async function messagesTestCp() {
  const { data: liens } = await admin.from('coaching').select('coach_id, athlete_id')
  const depuis = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10)
  let n = 0
  for (const l of liens ?? []) {
    const { data: tests } = await admin.from('donnees').select('cle, valeur').eq('user_id', l.athlete_id).eq('table_nom', 'seances')
      .eq('supprime', false).gte('valeur->>date', depuis).ilike('valeur->>titre', 'Test CP%')
    if (!tests?.length) continue
    const etat = (await ligne(l.athlete_id, 'reglages', 'message-test-cp'))?.valeur as { seances?: string[] } | undefined
    const faits = new Set(etat?.seances ?? [])
    const avant = faits.size
    for (const t of tests) {
      if (faits.has(t.cle)) continue
      // deno-lint-ignore no-explicit-any
      const s = t.valeur as any
      // Puissances des 2 blocs du test (lignes « à fond » du contrôle), jamais les meilleurs efforts de toute la sortie
      // deno-lint-ignore no-explicit-any
      const effort = (sec: number) => (s.controle?.lignes ?? []).find((x: any) => x.aFond && x.prevuSec === sec && x.faitSec >= sec * 0.95)?.w as number | undefined
      const p3 = effort(180), p12 = effort(720)
      faits.add(t.cle)
      if (!p3 || !p12 || p12 >= p3) continue
      const cp = (p12 * 720 - p3 * 180) / 540
      if (cp < 80 || cp > 600) continue
      const reg = (await ligne(l.athlete_id, 'reglages', 'entrainement'))?.valeur as { cpW?: number; tests?: { date: string; type: string; valeur?: number }[] } | undefined
      const profil = (await ligne(l.athlete_id, 'reglages', 'profil'))?.valeur as { poidsKg?: number } | undefined
      const testsCp = (reg?.tests ?? []).filter((x) => x.type === 'cp' && x.valeur).sort((x, y) => x.date.localeCompare(y.date))
      const saisi = testsCp.filter((x) => x.date >= s.date).at(-1)?.valeur
      // CP d'avant le test : la dernière saisie avant lui si le test est déjà saisi, sinon la CP de l'appli
      const ancienne = saisi ? testsCp.filter((x) => x.date < s.date).at(-1)?.valeur : reg?.cpW
      const ecart = ancienne ? Math.round(cp) - ancienne : 0
      const wkg = profil?.poidsKg ? ` · environ ${fmtKg(cp / profil.poidsKg)} W/kg` : ''
      const chemin = 'Réglages (en haut à droite) → Vélo → « modifier » à côté de ta CP → « + Calculer depuis mon test »'
      const lignes = [
        `Test CP fait, bravo 💪 ${fmtW(p3)} sur le 3′ et ${fmtW(p12)} sur le 12′.`,
        ancienne
          ? `Ça te met une CP autour de ${fmtW(cp)} (${ecart >= 0 ? '+' : ''}${ecart} W par rapport à tes ${ancienne} W d’avant)${wkg}.`
          : `Ça te met une CP autour de ${fmtW(cp)}${wkg}.`,
        saisi
          ? Math.abs(saisi - Math.round(cp)) <= 3
            ? 'Tu l’as déjà saisi dans l’appli, c’est bien ça : tes zones et les watts de tes séances à venir sont recalculés.'
            : `Attention : tu as saisi ${saisi} W, mais ton test donne ${fmtW(cp)}. Corrige-la : ${chemin}, entre ${Math.round(p3)} et ${Math.round(p12)} (tes moyennes du 3′ et du 12′ du test), et valide.`
          : ancienne && ecart < 0
            ? `C’est un peu en dessous de ta CP actuelle : si tu n’étais pas frais ce jour-là, garde-la et refais le test après un jour facile. Sinon, saisis-le : ${chemin}, entre ${Math.round(p3)} et ${Math.round(p12)}.`
            : `Pense à le saisir pour que tes séances s’adaptent : ${chemin}, entre ${Math.round(p3)} et ${Math.round(p12)}, et valide. Tes zones et les watts de toutes tes séances à venir seront recalculés tout seuls, pour t’entraîner pile au bon niveau.`,
        `Mets aussi ta FTP à ${fmtW(cp * 0.97)} dans Zwift et Intervals.icu.`,
      ]
      const { error } = await admin.from('messages').insert({ coach_id: l.coach_id, athlete_id: l.athlete_id, de: l.coach_id, texte: lignes.join('\n\n') })
      if (error) { faits.delete(t.cle); console.error('rappels : message test CP', error.message) } else n++
    }
    if (faits.size === avant) continue
    await admin.from('donnees').upsert({ user_id: l.athlete_id, table_nom: 'reglages', cle: 'message-test-cp', valeur: { id: 'message-test-cp', valeur: { seances: [...faits].slice(-20) } }, supprime: false, modifie_le: new Date().toISOString() }, { onConflict: 'user_id,table_nom,cle' })
  }
  return n
}

/** Nouvelles erreurs de l'appli : une notification aux appareils des coachs, puis elles sont marquées « notifiées ». */
// deno-lint-ignore no-explicit-any
async function prevenirCoachs(abonnements: any[], c: ClesVapid) {
  const { data: nouvelles, error } = await admin.from('erreurs').select('id, message').eq('notifiee', false).order('le').limit(50)
  if (error || !nouvelles?.length) return 0
  const { data: coachs } = await admin.from('coachs').select('user_id')
  const ids = new Set((coachs ?? []).map((x: { user_id: string }) => x.user_id))
  let n = 0
  // Juste le nombre : le texte d'une erreur peut contenir une donnée d'un élève, il reste dans Réglages (audit du 14/11/2026)
  const texte = nouvelles.length === 1 ? '1 nouvelle erreur : détail dans Réglages.' : `${nouvelles.length} nouvelles erreurs : détail dans Réglages.`
  for (const a of abonnements.filter((x) => ids.has(x.user_id))) {
    const statut = await envoyerPush(a.abonnement, { titre: '⚠️ Erreur dans Cycle', texte, tag: 'erreurs', url: './#/reglages' }, c).catch(() => 0)
    if (statut >= 200 && statut < 300) n++
  }
  await admin.from('erreurs').update({ notifiee: true }).in('id', nouvelles.map((x: { id: number }) => x.id))
  return n
}

/** Rappels d'un abonnement (un appareil). Renvoie le nombre de notifications envoyées. */
// deno-lint-ignore no-explicit-any
async function rappelsDe(a: any, c: ClesVapid, remontees: { titre: string; texte: string; tag: string; url: string }[]) {
  let envoyes = 0
  {
    const t = maintenantDans(fuseauValide(a.fuseau) ? a.fuseau : 'Europe/Paris')
    const maj: Record<string, string> = {}
    const messages: { titre: string; texte: string; tag: string; url: string }[] = [...remontees]
    // Rappels calés sur un quart d'heure : une seule fois par jour, même si la fonction est appelée deux fois
    const dejaEnvoyes: Record<string, string> = a.envoyes ?? {}
    const appliBudget = a.appli === 'budget'
    // Adresse d'un écran du Budget dans l'appli Budget (sa page est budget/, à côté de celle de Cycle)
    const versBudget = (ecran: string) => `./budget/#/budget/${ecran}`

    // Rappel du matin : à partir de l'heure choisie, jusqu'à midi
    if (!appliBudget && t.heure >= a.heure && t.heure < '12:00' && a.dernier_matin !== t.date) {
      maj.dernier_matin = t.date
      const matin = await ligne(a.user_id, 'mesures', t.date)
      if (!matin || !NOTES.some((n) => matin[n] !== undefined)) {
        // Sans montre la nuit (aucune VFC depuis 14 jours, 28/12/2026) : il tape aussi sa nuit, la montre ne l'apporte pas
        const depuis = new Date(Date.parse(t.date) - 13 * 86_400_000).toISOString().slice(0, 10)
        const { data: nuits } = await admin.from('donnees').select('cle').eq('user_id', a.user_id).eq('table_nom', 'mesures')
          .eq('supprime', false).gte('cle', depuis).not('valeur->vfcMs', 'is', null).limit(1)
        const texte = nuits?.length ? 'Tes 5 notes du matin : 30 secondes pour avoir ton feu du jour.' : 'Ta nuit et tes 5 notes du matin : 30 secondes pour avoir ton feu du jour.'
        messages.push({ titre: '☀️ Ton matin', texte, tag: 'matin', url: './#/entrainement/aujourdhui' })
      }
    }
    // Pesée : les jours choisis, à partir de 7 h (avant le petit-déjeuner), jusqu'à midi
    // Audit du 18/11/2026 (relu, Mountjoy 2023) : rappels de pesée seulement pour un adulte qui a un objectif de poids,
    // jamais avant 18 ans
    const profil = (await ligne(a.user_id, 'reglages', 'profil'))?.valeur as { naissance?: string; objectif?: string } | undefined
    const majeur = !!profil?.naissance && Date.parse(t.date) - Date.parse(profil.naissance) >= 18 * 365.25 * 86_400_000
    const jourPesee = majeur && profil?.objectif === 'perte' && ((a.pesee_jours ?? []).includes(t.jour) || (a.pesee_dates ?? []).includes(t.date))
    if (!appliBudget && jourPesee && t.heure >= HEURE_PESEE && t.heure < '12:00' && a.derniere_pesee !== t.date) {
      maj.derniere_pesee = t.date
      // Pas de rappel si la pesée est faite, ou si le jour est marqué « pas de pesée aujourd'hui » dans l'appli
      const sansPesee = ((await ligne(a.user_id, 'reglages', 'pesees-sans'))?.valeur as string[] | undefined) ?? []
      if (!(await ligne(a.user_id, 'pesees', t.date)) && !sansPesee.includes(t.date))
        // Le dimanche : tour de taille et photo en même temps (bilan nutrition de la semaine)
        messages.push(t.jour === 0
          ? { titre: '⚖️ Pesée + 📏 tour de taille + 📸 photo', texte: 'À jeun, après les toilettes : poids, tour de taille au nombril (2 mesures) et ta photo. Bilan de la semaine dans l’appli.', tag: 'pesee', url: './#/entrainement/aujourdhui' }
          : { titre: '⚖️ Pesée', texte: 'Le matin, à jeun, après un passage aux toilettes.', tag: 'pesee', url: './#/entrainement/aujourdhui' })
    }

    // Le lendemain d'un test CP enregistré dans l'appli (réglage « entrainement »), à 9 h : mettre la FTP Zwift à jour
    if (!appliBudget && dansLHeure(t.heure, '09:00')) {
      const e = (await ligne(a.user_id, 'reglages', 'entrainement'))?.valeur as { tests?: { date: string; type: string; valeur: number }[] } | undefined
      const test = (e?.tests ?? []).filter((x) => x.type === 'cp').sort((x, y) => x.date.localeCompare(y.date)).pop()
      if (test && lendemain(test.date) === t.date)
        messages.push({ titre: '🚴 FTP Zwift', texte: `Nouvelle CP : ${Math.round(test.valeur)} W. Mets ta FTP à ${Math.round(test.valeur * 0.97)} W (97 % de ta CP) dans Intervals.icu et Zwift, puis renvoie tes séances déjà envoyées.`, tag: 'ftp', url: './#/entrainement/semaine' })
    }

    // Budget : rappel de saisie à l'heure choisie dans l'appli (réglage synchronisé « budget »).
    // L'appel a lieu tous les quarts d'heure : le rappel part au premier passage réussi de l'heure choisie, une fois par jour.
    const budget = (await ligne(a.user_id, 'reglages', 'budget'))?.valeur as { rappelActif?: boolean; rappelHeure?: string; rappelReleves?: boolean; rappelControle?: boolean; rappelAbonnements?: boolean; dernierControle?: string; aJourLe?: string; bilanVu?: string } | undefined
    // Relevés du mois : le 5 à 9 h (sauf si désactivé dans Budget → Réglages), seulement s'il y a un relevé à faire
    if (appliBudget && t.date.endsWith('-05') && dansLHeure(t.heure, '09:00') && budget?.rappelReleves !== false) {
      const n = await relevesAFaire(a.user_id, t.date)
      if (n) messages.push({ titre: '📈 Relevés du mois', texte: `2 minutes : ${n > 1 ? `${n} relevés` : 'un relevé'} à faire (placements et compte joint).`, tag: 'releves', url: versBudget('patrimoine') })
    }
    // Le soir, à l'heure choisie : une seule notification qui regroupe tout (audit du 14/12/2026 : avant, jusqu'à 3 à la
    // même minute le dimanche). Aucun nom ni montant sur l'écran verrouillé.
    if (appliBudget && dansLHeure(t.heure, budget?.rappelHeure ?? '21:00')) {
      const lignes: string[] = []
      let ecran = 'mois'
      const mois = t.date.slice(0, 7)
      const precedent = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)
      // « Rien dépensé aujourd'hui » ou « C'est à jour » touché dans l'appli : pas de rappel de saisie
      const aJour = budget?.aJourLe === t.date || budget?.dernierControle === t.date
      if (budget?.rappelActif && t.date.endsWith('-01')) {
        if (budget.bilanVu !== precedent) lignes.push('ton bilan du mois dernier est prêt')
      } else if (budget?.rappelActif && !aJour && !(await saisiAujourdhui(a.user_id, a.fuseau, t.date))) {
        lignes.push("tes dépenses du jour (ou « Rien dépensé aujourd'hui »)")
        ecran = 'mois?saisie=1'
      }
      if (budget?.rappelAbonnements !== false) {
        const n = await nombreAConfirmer(a.user_id, t.date)
        if (n) lignes.push(`${n} prélèvement${n > 1 ? 's' : ''} ou virement${n > 1 ? 's' : ''} à confirmer`)
      }
      if (t.jour === 0 && budget?.rappelControle !== false && budget?.dernierControle !== t.date && (await utiliseBudget(a.user_id)))
        lignes.push('le contrôle du solde de la semaine')
      if (lignes.length) {
        const texte = lignes.join(' · ')
        messages.push({ titre: '💶 Budget', texte: texte.charAt(0).toUpperCase() + texte.slice(1), tag: 'soir', url: versBudget(lignes.length === 1 ? ecran : 'mois') })
      }
    }

    const envoyesDuJour = { ...dejaEnvoyes }
    let changeEnvoyes = false
    for (const m of messages) {
      const quotidien = !m.tag.startsWith('seance-')
      if (quotidien && dejaEnvoyes[m.tag] === t.date) continue
      const statut = await envoyerPush(a.abonnement, m, c).catch(() => 0)
      if (statut === 404 || statut === 410) {
        await admin.from('push_abonnements').delete().eq('endpoint', a.endpoint)
        return envoyes
      }
      if (statut >= 200 && statut < 300) {
        envoyes++
        if (quotidien) {
          envoyesDuJour[m.tag] = t.date
          changeEnvoyes = true
        }
      } else if (m.tag === 'matin') delete maj.dernier_matin // échec : on réessaiera au prochain passage
      else if (m.tag === 'pesee') delete maj.derniere_pesee
    }
    if (changeEnvoyes) (maj as Record<string, unknown>).envoyes = envoyesDuJour
    if (Object.keys(maj).length) await admin.from('push_abonnements').update(maj).eq('endpoint', a.endpoint)
  }
  return envoyes
}

// ---------- Contrôles (audit du 11/11/2026) ----------

/** Fuseau reconnu par le moteur de dates (sinon toute la boucle des rappels plantait). */
function fuseauValide(f: unknown): f is string {
  if (typeof f !== 'string' || f.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: f })
    return true
  } catch {
    return false
  }
}
const heureValide = (h: unknown): h is string => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h)
/** Seuls les services de notification des navigateurs sont acceptés comme destination. */
function endpointValide(e: unknown): e is string {
  try {
    const u = new URL(String(e))
    return u.protocol === 'https:' && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname)
  } catch {
    return false
  }
}
/** Secret partagé avec la tâche pg_cron (table secret_cron, lisible seulement par le serveur). */
async function appelDuCron(req: Request) {
  const recu = req.headers.get('x-coach-cron')
  if (!recu) return false
  const { data } = await admin.from('secret_cron').select('valeur').eq('id', 1).maybeSingle()
  if (!data?.valeur) return false
  // Comparaison à durée constante : le temps de réponse ne révèle pas le début du secret (audit du 14/11/2026)
  const x = new TextEncoder().encode(String(data.valeur)), y = new TextEncoder().encode(recu)
  let diff = x.length ^ y.length
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y[i % (y.length || 1)] ?? 0)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const route = new URL(req.url).pathname.split('/').pop()
  try {
    if (route === 'envoyer') {
      if (!(await appelDuCron(req))) return json({ erreur: 'Réservé à la tâche planifiée.' }, 401)
      return json({ envoyes: await envoyerRappels() })
    }
    if (route === 'cle') return json({ cle: (await cles()).publique })

    const jeton = req.headers.get('Authorization')?.replace('Bearer ', '')
    const { data } = jeton ? await admin.auth.getUser(jeton) : { data: { user: null } }
    const user = data.user
    if (!user) return json({ erreur: 'Connecte-toi à ton compte Cycle.' }, 401)
    const corps = await req.json().catch(() => ({}))

    if (route === 'abonner') {
      const ab = corps.abonnement
      if (!ab?.endpoint || !ab?.keys?.p256dh || !ab?.keys?.auth || !endpointValide(ab.endpoint)) return json({ erreur: 'Abonnement invalide.' }, 400)
      const fuseau = corps.fuseau ?? 'Europe/Paris'
      const heure = corps.heure ?? '08:30'
      if (!fuseauValide(fuseau) || !heureValide(heure)) return json({ erreur: 'Fuseau ou heure invalide.' }, 400)
      const peseeJours = Array.isArray(corps.peseeJours) ? corps.peseeJours.filter((j: unknown) => Number.isInteger(j) && (j as number) >= 0 && (j as number) <= 6).slice(0, 7) : [2]
      const peseeDates = Array.isArray(corps.peseeDates) ? corps.peseeDates.filter((d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 120) : []
      const { error } = await admin.from('push_abonnements').upsert({
        endpoint: ab.endpoint, user_id: user.id, abonnement: { endpoint: ab.endpoint, keys: { p256dh: String(ab.keys.p256dh), auth: String(ab.keys.auth) } }, fuseau, heure,
        pesee_jours: peseeJours, pesee_dates: peseeDates, appli: corps.appli === 'budget' ? 'budget' : 'cycle',
      }, { onConflict: 'endpoint' })
      if (error) throw error
      return json({ ok: true })
    }
    if (route === 'desabonner') {
      await admin.from('push_abonnements').delete().eq('endpoint', corps.endpoint).eq('user_id', user.id)
      return json({ ok: true })
    }
    // Nouveau message (onglet Messages, sql/14) : l'appli de l'expéditeur demande la notification du destinataire
    if (route === 'message') {
      const { data: m } = await admin.from('messages').select('*').eq('id', String(corps.id ?? '')).maybeSingle()
      if (!m || m.de !== user.id) return json({ erreur: 'Message introuvable.' }, 404)
      return json({ envoyes: m.notifie ? 0 : await notifierMessage(m, await cles()) })
    }
    if (route === 'tester') {
      const c = await cles()
      const { data: abonnements } = await admin.from('push_abonnements').select('*').eq('user_id', user.id)
      let n = 0
      for (const a of abonnements ?? []) {
        const budget = a.appli === 'budget'
        const statut = await envoyerPush(a.abonnement, { titre: budget ? '✅ Budget' : '✅ Cycle', texte: 'Les rappels fonctionnent sur cet appareil.', tag: 'test', url: budget ? './budget/#/budget/reglages' : './#/reglages' }, c).catch(() => 0)
        if (statut >= 200 && statut < 300) n++
      }
      return json({ envoyes: n })
    }
    return json({ erreur: 'Route inconnue.' }, 404)
  } catch (e) {
    return json({ erreur: (e as Error).message }, 500)
  }
})
