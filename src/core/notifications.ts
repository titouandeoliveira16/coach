import { APPLI_BUDGET, NOM_APPLI } from '../app/appli'
import { CLE_PUBLIQUE, URL_SUPABASE, supabase } from './supabase'

/**
 * Rappels par notification (Web Push), envoyés par la fonction serveur « rappels ».
 * Sur iPhone : seulement dans l'appli installée sur l'écran d'accueil (iOS 16.4 ou plus).
 */

/**
 * Rappels : chaque matin à 8 h 30 ; pesée à 7 h (heure fixée dans la fonction « rappels », seulement pour un objectif de
 * perte de poids). Jours de pesée : ceux du compte (réglage synchronisé « rappels-pesee », 0 = dimanche), sinon le lundi
 * (audit du 16/12/2026 : avant, tous les comptes recevaient les mêmes jours).
 */
export const RAPPELS = { heure: '08:30', peseeDates: [] as string[] }
const PESEE_DEFAUT = [1]
const reglagesRappels = async () => {
  const { db } = await import('./db')
  const jours = (await db.reglages.get('rappels-pesee'))?.valeur
  return { ...RAPPELS, peseeJours: Array.isArray(jours) ? (jours as number[]) : PESEE_DEFAUT }
}
/** À changer quand RAPPELS change : l'appareil renvoie alors ses réglages au serveur tout seul. */
// 3 (3/12/2026) : l'appli (Cycle ou Budget) est envoyée avec l'abonnement ; 4 (16/12/2026) : jours de pesée du compte
const VERSION_RAPPELS = '4'

export const notificationsPossibles = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function appeler<T>(route: string, corps?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Connecte-toi d’abord à ton compte (Réglages → L’appli → Compte).')
  const r = await fetch(`${URL_SUPABASE}/functions/v1/rappels/${route}`, {
    // Délai maximum (audit du 16/12/2026) : « Se déconnecter » ne tourne plus sans fin sur un mauvais réseau
    ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(20_000) } : {}),
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps ?? {}),
  }).catch(() => {
    throw new Error('Pas de connexion internet : réessaie plus tard.')
  })
  const json = await r.json().catch(() => ({}))
  if (r.status === 404 && !json.erreur) throw new Error('Les rappels ne répondent pas pour l’instant. Réessaie plus tard.')
  if (!r.ok) throw new Error(json.erreur ?? 'Les rappels ne répondent pas pour l’instant. Réessaie plus tard.')
  return json as T
}

const versOctets = (b64url: string) => {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/** Abonnement de cet appareil (s'il existe). */
export async function abonnementActuel() {
  if (!notificationsPossibles()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Demande l'autorisation, abonne cet appareil et l'enregistre sur le serveur (à appeler depuis un bouton). */
export async function activerRappels() {
  if (!notificationsPossibles()) throw new Error("Notifications indisponibles ici. Sur iPhone : ouvre l'appli depuis l'écran d'accueil (iOS 16.4 ou plus).")
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error(`Notifications refusées. Réglages de l’iPhone → Notifications → ${NOM_APPLI} → Autoriser.`)
  const { cle } = await appeler<{ cle: string }>('cle')
  const reg = await navigator.serviceWorker.ready
  const abonnement = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versOctets(cle) }))
  await appeler('abonner', { abonnement: abonnement.toJSON(), fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(await reglagesRappels()), appli: APPLI_BUDGET ? 'budget' : 'cycle' })
  try { localStorage.setItem('rappels-version', VERSION_RAPPELS) } catch { /* stockage indisponible */ }
}

export async function desactiverRappels() {
  try { localStorage.removeItem('rappels-version') } catch { /* stockage indisponible */ }
  const abonnement = await abonnementActuel()
  if (!abonnement) return
  await appeler('desabonner', { endpoint: abonnement.endpoint }).catch(() => {})
  await abonnement.unsubscribe()
}

/**
 * Au démarrage, au plus une fois par jour, si les rappels ont été activés sur cet appareil : l'abonnement est renvoyé au
 * serveur (réglages changés, ou abonnement effacé par le serveur après un refus), et refait s'il a disparu de l'iPhone
 * (iOS en supprime parfois après une mise à jour ; audit du 18/11/2026 : les rappels s'arrêtaient sans prévenir).
 */
export async function synchroniserRappels() {
  const cle = 'rappels-version'
  try {
    const active = localStorage.getItem(cle)
    const jour = new Date().toISOString().slice(0, 10)
    if (!active || !notificationsPossibles() || Notification.permission !== 'granted') return
    if (active === VERSION_RAPPELS && localStorage.getItem('rappels-verifie') === jour) return
    const reg = await navigator.serviceWorker.ready
    let abonnement = await reg.pushManager.getSubscription()
    if (!abonnement) {
      const { cle: publique } = await appeler<{ cle: string }>('cle')
      abonnement = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versOctets(publique) })
    }
    await appeler('abonner', { abonnement: abonnement.toJSON(), fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(await reglagesRappels()), appli: APPLI_BUDGET ? 'budget' : 'cycle' })
    localStorage.setItem(cle, VERSION_RAPPELS)
    localStorage.setItem('rappels-verifie', jour)
  } catch {
    // Pas connecté, pas de réseau ou stockage indisponible : on réessaiera au prochain démarrage
  }
}

export const testerRappels = () => appeler<{ envoyes: number }>('tester')
