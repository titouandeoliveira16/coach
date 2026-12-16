import { APPLI_BUDGET } from '../app/appli'
import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { TABLES_DONNEES, db } from './db'
import type { Horodate } from './stockage'
import { horodatage, noterHorodatage, surEcriture } from './stockage'
import { supabase } from './supabase'

/**
 * Synchronisation entre la base locale (IndexedDB) et le serveur Supabase.
 *
 * Principe (« local d'abord ») :
 *  1. l'appli lit et écrit toujours en local → elle marche hors ligne ;
 *  2. RÉCEPTION : on récupère les lignes arrivées sur le serveur depuis la dernière fois
 *     (venant d'un autre appareil) et on garde, pour chaque ligne, la version la plus récente ;
 *  3. ENVOI : on envoie les lignes modifiées localement depuis le dernier envoi.
 *
 * Côté serveur, toutes les données tiennent dans une seule table « donnees » :
 * (table_nom, cle) → valeur (le contenu de la ligne en JSON).
 */

// ---------- État affiché dans l'interface ----------

export interface EtatSynchro {
  session: Session | null
  statut: 'deconnecte' | 'en-cours' | 'ok' | 'hors-ligne' | 'erreur'
  derniereSynchro?: string
  erreur?: string
  /** La session enregistrée a été relue (avant : on ne sait pas encore si quelqu'un est connecté) */
  pret?: boolean
  /**
   * Hors ligne avec une session enregistrée mais pas encore renouvelée (jeton expiré, audit du 14/11/2026) : l'appli
   * s'ouvre sur les données de l'appareil ; la synchro reprend dès que le réseau revient.
   */
  local?: boolean
}

let etat: EtatSynchro = { session: null, statut: 'deconnecte' }
const abonnes = new Set<() => void>()
function majEtat(changements: Partial<EtatSynchro>) {
  etat = { ...etat, ...changements }
  abonnes.forEach((a) => a())
}

/** Hook React : état de la synchro, mis à jour en direct. */
export const useSynchro = () =>
  useSyncExternalStore(
    (a) => {
      abonnes.add(a)
      return () => abonnes.delete(a)
    },
    () => etat,
  )

// ---------- Curseurs (où en est-on ?), propres à chaque compte et à chaque appareil ----------

interface Curseurs {
  /** Dernier numéro d'arrivée serveur (seq, strictement croissant) déjà reçu */
  recuSeq?: number
  /** Ancien curseur (avant la colonne seq) : dernière date d'arrivée serveur (synchro_le) déjà reçue */
  recu?: string
  /** Dernière date de modification locale (_modifie) déjà envoyée */
  envoye?: string
  /** Version de la base locale à la dernière réception : une nouvelle version (nouvelle table) relit tout */
  schema?: number
}
// Curseurs propres à l'appli Budget (audit du 14/12/2026) : elle ne reçoit que ses tables ; sur un ordinateur où les
// deux applis partagent la même base, Cycle garde ainsi son propre curseur et ne saute aucune ligne
const cleCurseurs = (userId: string) => `coach-synchro-${userId}${APPLI_BUDGET ? '-budget' : ''}`
/** Tables reçues par l'appli Budget : pas les données vélo (audit du 14/12/2026). */
const TABLES_BUDGET = ['reglages', 'comptes', 'mouvements', 'categories', 'plafonds', 'releves']
function lireCurseurs(userId: string): Curseurs {
  try {
    // Budget installé avant la 16.30 : il reprend l'ancien curseur (sinon il croirait à une première synchro et renverrait tout)
    return JSON.parse(localStorage.getItem(cleCurseurs(userId)) ?? (APPLI_BUDGET ? localStorage.getItem(`coach-synchro-${userId}`) : null) ?? '{}')
  } catch {
    return {}
  }
}
function ecrireCurseurs(userId: string, c: Curseurs) {
  try {
    localStorage.setItem(cleCurseurs(userId), JSON.stringify(c))
  } catch {
    /* stockage indisponible : on renverra simplement tout la prochaine fois */
  }
}

// ---------- Synchronisation ----------

interface LigneServeur {
  table_nom: string
  cle: string
  valeur: Record<string, unknown> | null
  supprime: boolean
  modifie_le: string
  synchro_le: string
  seq?: number
}

const tableParNom = (nom: string) => TABLES_DONNEES().find((t) => t.name === nom)
const cleDe = (table: ReturnType<typeof tableParNom>, ligne: object) =>
  String((ligne as Record<string, unknown>)[table!.schema.primKey.keyPath as string])

/** Récupère les lignes arrivées sur le serveur depuis le dernier passage. */
let colonneSeq = true

async function recevoir(userId: string, curseurs: Curseurs, recus = new Set<string>()) {
  const PAGE = 500
  // Nouvelle version de la base (ex. une table ajoutée) : on relit tout depuis le début, sinon les lignes de cette
  // table reçues par l'ancienne version (ignorées) ne reviendraient jamais. Sans risque : la plus récente gagne.
  if (curseurs.schema !== db.verno) {
    curseurs.recuSeq = 0
    curseurs.recu = undefined
    curseurs.schema = db.verno
  }
  for (;;) {
    // Curseur sur « seq » (numéro donné par le serveur à chaque écriture, unique et croissant) : avec la date
    // d'arrivée, toutes les lignes d'un même envoi groupé avaient la même date et la page suivante en sautait.
    let requete = colonneSeq
      ? supabase.from('donnees').select('*').order('seq').limit(PAGE).gt('seq', curseurs.recuSeq ?? 0)
      : supabase.from('donnees').select('*').order('synchro_le').limit(PAGE)
    if (APPLI_BUDGET) requete = requete.in('table_nom', TABLES_BUDGET)
    if (!colonneSeq && curseurs.recu) requete = requete.gt('synchro_le', curseurs.recu)
    const { data, error } = await requete
    // Serveur pas encore mis à jour (colonne seq absente) : ancien curseur
    if (error && colonneSeq && /seq/.test(error.message ?? '') && /column|colonne/i.test(error.message ?? '')) {
      colonneSeq = false
      continue
    }
    if (error) throw error
    const lignes = data as LigneServeur[]

    await db.transaction('rw', [...TABLES_DONNEES(), db.suppressions], async () => {
      for (const l of lignes) {
        const table = tableParNom(l.table_nom)
        if (!table) continue // table d'une future version de l'appli : ignorée
        const locale = (await table.get(l.cle)) as Horodate | undefined
        const suppression = await db.suppressions.get(`${l.table_nom}|${l.cle}`)
        // On garde la version la plus récente (en local ou sur le serveur)
        const dateLocale = locale?._modifie ?? suppression?._modifie
        if (dateLocale && dateLocale >= l.modifie_le) continue
        if (suppression) await db.suppressions.delete(suppression.id)
        if (l.supprime) await table.delete(l.cle)
        else {
          await table.put({ ...l.valeur, _modifie: l.modifie_le, _recu: true })
          recus.add(`${l.table_nom}|${l.cle}`)
        }
        // Une modification faite ensuite ici sera datée après celle reçue (téléphone en retard sur l'autre appareil)
        noterHorodatage(l.modifie_le)
      }
    })

    if (lignes.length) {
      const derniere = lignes[lignes.length - 1]
      curseurs.recu = derniere.synchro_le
      if (colonneSeq && derniere.seq !== undefined) curseurs.recuSeq = derniere.seq
      ecrireCurseurs(userId, curseurs)
    }
    if (lignes.length < PAGE) return
  }
}

/**
 * Envoie les lignes modifiées (ou supprimées) localement depuis le dernier envoi.
 * `tout` : renvoie aussi les lignes reçues du serveur, pour reconstruire la copie en ligne
 * (ex. compte supprimé puis recréé : le serveur est vide, l'appareil a tout).
 */
const cleRefus = (userId: string) => `coach-synchro-refus-${userId}`
function lireRefus(userId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(cleRefus(userId)) ?? '[]')
  } catch {
    return []
  }
}
function ecrireRefus(userId: string, refus: string[]) {
  try {
    if (refus.length) localStorage.setItem(cleRefus(userId), JSON.stringify(refus))
    else localStorage.removeItem(cleRefus(userId))
  } catch {
    /* stockage indisponible */
  }
}

/** Lignes refusées au dernier envoi : retentées à chaque synchro, sans bloquer les autres. */
let refusesDernierEnvoi = 0

async function envoyer(userId: string, curseurs: Curseurs, tout: boolean, recus = new Set<string>()) {
  const aEnvoyer: Omit<LigneServeur, 'synchro_le'>[] = []
  const depuis = curseurs.envoye ?? ''
  // Date de coupure prise AVANT de lire (audit du 14/11/2026) : une écriture faite pendant la lecture des tables sera
  // plus récente que la coupure et partira la fois suivante (avant, elle pouvait passer pour « déjà envoyée »)
  // Prise sur l'horloge des écritures (18/11/2026) : toute écriture faite ensuite est datée strictement après la coupure,
  // donc aucune ne peut avoir la même milliseconde qu'elle (revue de code : elle passait pour envoyée à la déconnexion)
  const coupure = horodatage()
  // Lignes refusées la dernière fois : on les renvoie quelle que soit leur date
  const refusAvant = new Set(lireRefus(userId))

  for (const table of TABLES_DONNEES()) {
    for (const ligne of (await table.toArray()) as (Horodate & Record<string, unknown>)[]) {
      // Une ligne sans date (créée avant la synchro) est envoyée, datée de maintenant
      if (!ligne._modifie) {
        ligne._modifie = coupure
        await table.put(ligne)
      }
      const k = `${table.name}|${cleDe(table, ligne)}`
      // Première synchro : ce qui vient d'arriver du serveur n'y repart pas (audit du 14/12/2026 : tout le compte était renvoyé)
      if (tout && recus.has(k)) continue
      if (!tout && !refusAvant.has(k) && (ligne._recu || ligne._modifie < depuis)) continue  // « < » : une écriture faite à la même milliseconde que la coupure repart (sans risque : l'envoi est idempotent)
      const { _modifie, _recu, ...valeur } = ligne
      aEnvoyer.push({ table_nom: table.name, cle: cleDe(table, ligne), valeur, supprime: false, modifie_le: _modifie })
    }
  }
  const suppressionsEnvoyees = await db.suppressions.toArray()
  for (const s of suppressionsEnvoyees) {
    aEnvoyer.push({ table_nom: s.table, cle: s.cle, valeur: null, supprime: true, modifie_le: s._modifie })
  }
  if (!aEnvoyer.length) {
    ecrireRefus(userId, [])
    refusesDernierEnvoi = 0
    return
  }

  // Une même ligne ne doit figurer qu'une fois dans l'envoi (ex. supprimée puis recréée) : on garde la version la plus récente
  const parCle = new Map<string, (typeof aEnvoyer)[number]>()
  for (const l of aEnvoyer) {
    const k = `${l.table_nom}|${l.cle}`
    const deja = parCle.get(k)
    if (!deja || l.modifie_le >= deja.modifie_le) parCle.set(k, l)
  }

  const lignes = [...parCle.values()].map((l) => ({ ...l, user_id: userId }))
  const refus: string[] = []
  const { error } = await supabase.from('donnees').upsert(lignes, { onConflict: 'user_id,table_nom,cle' })
  if (error) {
    // Pas de code d'erreur du serveur : c'est le réseau (ex. « Load failed » de Safari), pas un refus
    if (estErreurReseau(error.message) || !(error as { code?: string }).code) throw error
    // Envoi groupé refusé : coupé en deux jusqu'à isoler les lignes refusées (revue de code du 18/11/2026 : ligne par ligne,
    // une première synchro de milliers de lignes faisait des milliers de requêtes) ; une ligne refusée est mise de côté
    const essayer = async (paquet: typeof lignes): Promise<void> => {
      const r = await supabase.from('donnees').upsert(paquet, { onConflict: 'user_id,table_nom,cle' })
      if (!r.error) return
      if (estErreurReseau(r.error.message)) throw r.error
      if (paquet.length === 1) {
        refus.push(`${paquet[0].table_nom}|${paquet[0].cle}`)
        return
      }
      const m = Math.ceil(paquet.length / 2)
      await essayer(paquet.slice(0, m))
      await essayer(paquet.slice(m))
    }
    const m = Math.ceil(lignes.length / 2)
    if (lignes.length === 1) refus.push(`${lignes[0].table_nom}|${lignes[0].cle}`)
    else {
      await essayer(lignes.slice(0, m))
      await essayer(lignes.slice(m))
    }
  }

  // Suppressions : on n'efface que celles réellement envoyées et inchangées depuis (une suppression faite pendant
  // l'envoi reste en attente pour la prochaine fois)
  await db.transaction('rw', db.suppressions, async () => {
    for (const s of suppressionsEnvoyees) {
      if (refus.includes(s.id)) continue
      const actuelle = await db.suppressions.get(s.id)
      if (actuelle && actuelle._modifie === s._modifie) await db.suppressions.delete(s.id)
    }
  })
  ecrireRefus(userId, refus)
  refusesDernierEnvoi = refus.length
  curseurs.envoye = coupure > depuis ? coupure : depuis
  ecrireCurseurs(userId, curseurs)
  // Horloge : les écritures suivantes seront toujours datées après cet envoi, même si l'heure du téléphone recule
  noterHorodatage(curseurs.envoye)
}

// Safari dit « Load failed », Chrome « Failed to fetch » ; un délai dépassé donne « timeout » ou « aborted »
const estErreurReseau = (message?: string) => !navigator.onLine || /fetch|network|réseau|load failed|typeerror|timeout|abort/i.test(message ?? '')

/** Reste-t-il sur cet appareil des modifications pas encore acceptées par le serveur ? */
export async function resteAEnvoyer(): Promise<boolean> {
  const userId = etat.session?.user.id
  if (!userId) return false
  if ((await db.suppressions.count()) > 0 || lireRefus(userId).length > 0) return true
  const depuis = lireCurseurs(userId).envoye ?? ''
  for (const table of TABLES_DONNEES()) {
    const enAttente = await table.filter((l: Horodate) => !l._recu && (!l._modifie || l._modifie > depuis)).count()
    if (enAttente) return true
  }
  return false
}

// Première synchro réussie depuis l'ouverture : les tâches de démarrage (migrations) l'attendent, pour ne jamais
// recalculer sur une vieille copie de l'appareil qui écraserait ensuite la version du serveur (audit du 14/11/2026)
let premiereFaite: () => void = () => {}
const premiere = new Promise<void>((ok) => { premiereFaite = ok })
export const apresPremiereSynchro = () => premiere

let enCours: Promise<void> | null = null
let aRefaire = false

/** Lance une synchronisation complète (sans effet si déconnecté). */
export async function synchroniser(): Promise<void> {
  const userId = etat.session?.user.id
  if (!userId) return
  // Les données de l'appareil sont-elles bien à ce compte ? (changement de compte en cours : on attend)
  try {
    const proprio = localStorage.getItem(CLE_PROPRIETAIRE)
    if (proprio && proprio !== userId) return
  } catch { /* stockage indisponible */ }
  if (enCours) {
    aRefaire = true // une écriture est arrivée pendant la synchro : on repassera
    return enCours
  }
  if (!navigator.onLine) {
    majEtat({ statut: 'hors-ligne' })
    return
  }

  majEtat({ statut: 'en-cours', erreur: undefined })
  enCours = (async () => {
    try {
      const curseurs = lireCurseurs(userId)
      // Première synchro de ce compte sur cet appareil : on envoie tout ce qu'il contient
      const toutEnvoyer = !curseurs.recu && !curseurs.envoye
      const recus = new Set<string>()
      await recevoir(userId, curseurs, recus)
      await envoyer(userId, curseurs, toutEnvoyer, recus)
      if (refusesDernierEnvoi) majEtat({ statut: 'erreur', erreur: `${refusesDernierEnvoi} donnée${refusesDernierEnvoi > 1 ? 's' : ''} refusée${refusesDernierEnvoi > 1 ? 's' : ''} par le serveur (nouvel essai à la prochaine synchro)`, derniereSynchro: new Date().toISOString() })
      else majEtat({ statut: 'ok', derniereSynchro: new Date().toISOString() })
      premiereFaite()
    } catch (e) {
      const message = (e as Error).message ?? String(e)
      const reseau = estErreurReseau(message)
      majEtat({ statut: reseau ? 'hors-ligne' : 'erreur', erreur: reseau ? undefined : message })
    } finally {
      enCours = null
    }
  })()
  await enCours
  if (aRefaire) {
    aRefaire = false
    await synchroniser()
  }
}

// Après une écriture locale, on attend 2 s (regroupe les saisies rapides) puis on envoie
let minuterie: ReturnType<typeof setTimeout> | undefined
function planifier() {
  clearTimeout(minuterie)
  minuterie = setTimeout(() => synchroniser(), 2000)
}

// ---------- Compte ----------

/** Connexion avec un compte existant ; en cas de succès, la synchro démarre. */
export async function seConnecter(email: string, motDePasse: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: motDePasse })
  if (error) throw new Error(traduire(error.message))
  // Une seule session active à la fois, appli par appli (3/12/2026) : la dernière connexion à Cycle ferme les autres
  // Cycle, celle à Budget les autres Budget, mais Cycle et Budget ne se ferment plus l'un l'autre (avant, la fermeture
  // passait par Supabase, qui ne distingue pas les applis). Évite que deux appareils s'écrasent leurs réglages.
  const id = idSession(data.session?.access_token)
  if (id) await supabase.from('donnees').upsert({ table_nom: 'sessions', cle: NOM_SESSION, valeur: { id }, supprime: false, modifie_le: new Date().toISOString() },
    { onConflict: 'user_id,table_nom,cle' }).then(() => {}, () => {})
}

/** Clé de la session de cette appli sur le serveur (table « sessions », ignorée par la synchro des données). */
const NOM_SESSION = APPLI_BUDGET ? 'budget' : 'cycle'
/** Numéro de session Supabase, lu dans le jeton (session_id). */
function idSession(jeton?: string): string | undefined {
  try {
    const charge = jeton?.split('.')[1]
    return charge ? (JSON.parse(atob(charge.replace(/-/g, '+').replace(/_/g, '/'))) as { session_id?: string }).session_id : undefined
  } catch {
    return undefined
  }
}

/** Compte à qui appartiennent les données de cet appareil (un appareil déconnecté à distance les garde). */
const CLE_PROPRIETAIRE = 'coach-proprietaire'
async function verifierProprietaire(userId: string) {
  let avant: string | null = null
  try {
    avant = localStorage.getItem(CLE_PROPRIETAIRE)
  } catch {
    return
  }
  // Un autre compte se connecte sur un appareil qui garde encore les données du précédent : on repart d'une base vide
  // (sinon elles partiraient sur le mauvais compte). Le nouveau propriétaire n'est noté qu'après : d'ici là, aucune
  // synchro ne part pour lui (audit du 14/11/2026)
  if (avant && avant !== userId) {
    // Audit du 18/11/2026 : les saisies du compte précédent pas encore envoyées sont mises de côté (elles repartent à sa
    // prochaine connexion sur cet appareil), au lieu d'être perdues
    const depuis = lireCurseurs(avant).envoye ?? ''
    const attente: Record<string, unknown[]> = {}
    for (const t of TABLES_DONNEES()) {
      const l = await t.filter((x: Horodate) => !x._recu && (!x._modifie || x._modifie >= depuis)).toArray()
      if (l.length) attente[t.name] = l
    }
    const suppressions = await db.suppressions.toArray()
    if (suppressions.length) attente.suppressions = suppressions
    try {
      if (Object.keys(attente).length) localStorage.setItem(cleAttente(avant), JSON.stringify(attente))
    } catch { /* trop gros ou stockage indisponible */ }
    await db.transaction('rw', [...TABLES_DONNEES(), db.suppressions], async () => {
      for (const t of [...TABLES_DONNEES(), db.suppressions]) await t.clear()
    })
  }
  // Base vide (autre compte avant, ou Safari qui l'a effacée) : on relit tout le compte depuis le début, sinon la synchro
  // ne recevait que les changements récents et l'historique ne revenait jamais
  if ((avant && avant !== userId) || (await db.reglages.count()) === 0) {
    const c = lireCurseurs(userId)
    ecrireCurseurs(userId, { ...c, recu: undefined, recuSeq: undefined } as Curseurs)
  }
  // Saisies de ce compte mises de côté lors d'un changement de compte : remises avant la synchro
  try {
    const brut = localStorage.getItem(cleAttente(userId))
    if (brut) {
      const attente = JSON.parse(brut) as Record<string, (Horodate & Record<string, unknown>)[]>
      for (const t of [...TABLES_DONNEES(), db.suppressions]) for (const l of attente[t.name] ?? []) await t.put(l)
      localStorage.removeItem(cleAttente(userId))
    }
  } catch { /* rien à remettre */ }
  try { localStorage.setItem(CLE_PROPRIETAIRE, userId) } catch { /* stockage indisponible */ }
}
const cleAttente = (userId: string) => `coach-en-attente-${userId}`

/**
 * Déconnexion : dernière synchro, puis effacement des données de cet appareil
 * (elles restent sur le serveur et reviendront à la prochaine connexion).
 */
export async function seDeconnecter() {
  await synchroniser()
  // Jamais d'effacement tant que tout n'est pas parti : hors ligne ou en erreur, les saisies seraient perdues
  if (etat.statut !== 'ok' || (await resteAEnvoyer()))
    throw new Error(etat.statut === 'hors-ligne'
      ? 'Pas de réseau : des saisies ne sont pas encore envoyées. Reconnecte-toi à internet puis réessaie.'
      : 'Des saisies ne sont pas encore envoyées sur ton compte. Réessaie dans un moment (Synchroniser maintenant).')
  const userId = etat.session?.user.id
  // Plus de rappels sur ce téléphone une fois déconnecté (audit du 14/12/2026)
  await (await import('./notifications')).desactiverRappels().catch(() => {})
  await supabase.auth.signOut()
  if (userId) {
    localStorage.removeItem(cleCurseurs(userId))
    localStorage.removeItem(cleRefus(userId))
  }
  // La base d'abord, la marque du propriétaire ensuite (audit du 16/12/2026) : appli tuée entre les deux, les données de
  // ce compte ne restent plus sans propriétaire noté (elles seraient parties sur le compte suivant)
  await db.transaction('rw', [...TABLES_DONNEES(), db.suppressions], async () => {
    for (const t of [...TABLES_DONNEES(), db.suppressions]) await t.clear()
  })
  localStorage.removeItem(CLE_PROPRIETAIRE)
}

function traduire(message: string) {
  if (/invalid login credentials/i.test(message)) return 'Email ou mot de passe incorrect.'
  if (/already registered|already exists/i.test(message)) return 'Un compte existe déjà avec cet email : utilise « Se connecter ».'
  if (/at least|password should/i.test(message)) return 'Mot de passe trop court (8 caractères minimum).'
  if (/email not confirmed/i.test(message)) return 'Ce compte n’est pas encore activé : ouvre le lien d’invitation reçu de ton entraîneur.'
  if (/rate limit|security purposes/i.test(message)) return 'Trop de tentatives : patiente quelques minutes.'
  if (/fetch|network/i.test(message)) return 'Pas de connexion internet.'
  return message
}

/** À appeler une fois au démarrage de l'appli. */
/** Une session est-elle enregistrée sur cet appareil, pour le compte à qui appartiennent ses données ? */
function sessionEnregistree() {
  try {
    if (!localStorage.getItem(CLE_PROPRIETAIRE)) return false
    for (let i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i) ?? '')) return true
  } catch { /* stockage indisponible */ }
  return false
}

export function demarrerSynchro() {
  // Hors ligne avec un jeton expiré, Supabase réessaie ~25 s puis répond « pas de session » (écran noir, puis écran de
  // connexion) : si une session est enregistrée, l'appli s'ouvre tout de suite sur les données de l'appareil
  if (sessionEnregistree()) majEtat({ pret: true, local: true, statut: navigator.onLine ? etat.statut : 'hors-ligne' })
  supabase.auth.onAuthStateChange((evenement, session) => {
    // Pas de session mais toujours enregistrée (renouvellement impossible hors ligne) : on reste en mode local
    const local = !session && sessionEnregistree()
    const retourEnLigne = etat.local && !!session
    majEtat({ session, local, statut: session ? etat.statut : local ? 'hors-ligne' : 'deconnecte', pret: true })
    // Synchro à l'ouverture de session (sans bloquer le rappel de Supabase), et quand le jeton est enfin renouvelé
    // après un passage en mode local
    if (session && (evenement === 'INITIAL_SESSION' || evenement === 'SIGNED_IN' || retourEnLigne))
      setTimeout(() => verifierProprietaire(session.user.id).then(() => synchroniser()), 0)
  })
  surEcriture(planifier)
  window.addEventListener('online', () => {
    // De retour en ligne en mode local : on relance le renouvellement de la session
    if (!etat.session && etat.local) supabase.auth.refreshSession().catch(() => {})
    synchroniser()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      synchroniser()
      verifierSessionActive()
    }
  })
  setInterval(verifierSessionActive, 5 * 60 * 1000)
}

/** Message à montrer sur l'écran de connexion quand une session a été fermée par un autre appareil. */
export const CLE_SESSION_FERMEE = 'coach-session-fermee'

/**
 * Session fermée sur le serveur : on demande au serveur, au retour dans l'appli et toutes les 5 minutes, si la session
 * existe encore ; sinon, déconnexion de cet appareil (ses saisies non envoyées restent ici et partiront à la prochaine
 * connexion du même compte). Depuis le 3/12/2026, une connexion ne ferme que les sessions de la même appli (Cycle ou Budget).
 */
async function verifierSessionActive() {
  if (!etat.session || !navigator.onLine) return
  const { error } = await supabase.auth.getUser()
  const code = (error as { code?: string } | null)?.code
  // Session vraiment fermée sur le serveur. Avant (jusqu'au 3/12/2026), un simple 401/403 déconnectait : au retour
  // dans l'appli, le jeton expiré pendant la nuit n'était pas encore renouvelé, et l'appli se déconnectait
  let fermee = code === 'session_not_found' || code === 'refresh_token_not_found'
  // Ou : la même appli s'est connectée ailleurs depuis (Cycle sur un autre téléphone, par exemple)
  if (!error && etat.session) {
    const moi = idSession(etat.session.access_token)
    const { data } = await supabase.from('donnees').select('valeur').eq('table_nom', 'sessions').eq('cle', NOM_SESSION).maybeSingle()
    const derniere = (data?.valeur as { id?: string } | undefined)?.id
    if (moi && derniere && derniere !== moi) fermee = true
  }
  if (fermee) {
    try { sessionStorage.setItem(CLE_SESSION_FERMEE, '1') } catch { /* stockage indisponible */ }
    // Plus de notifications de ce compte sur ce téléphone (audit du 16/12/2026 : l'ancien téléphone recevait encore
    // les messages de l'entraîneur sur l'écran verrouillé)
    await (await import('./notifications')).desactiverRappels().catch(() => {})
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  }
}
