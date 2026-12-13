import { db } from './db'
import { CLE_PUBLIQUE, URL_SUPABASE, supabase } from './supabase'

/** Réglage « compte » : un compte créé avec un code n'a que l'Entraînement à l'accueil (Budget et CAPEPS sont à Titouan). */
export interface ReglageCompte {
  invite?: boolean
}

async function appeler<T>(route: string, corps: unknown, avecSession = false): Promise<T> {
  const entetes: Record<string, string> = { apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' }
  if (avecSession) {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('Connecte-toi d’abord.')
    entetes.Authorization = `Bearer ${data.session.access_token}`
  }
  const r = await fetch(`${URL_SUPABASE}/functions/v1/inscription/${route}`, { method: 'POST', headers: entetes, body: JSON.stringify(corps) })
    .catch(() => { throw new Error('Pas de connexion internet.') })
  const json = await r.json().catch(() => ({}))
  if (r.status === 404 && !json.erreur) throw new Error('La fonction « inscription » n’est pas encore installée sur Supabase.')
  if (!r.ok) throw new Error(json.erreur ?? json.message ?? `Erreur ${r.status}`)
  return json as T
}

/**
 * Supprime le compte et toutes ses données sur le serveur (RGPD : droit à l'effacement), puis cet appareil.
 * Irréversible.
 */
export async function supprimerMonCompte() {
  await appeler('supprimer-compte', {}, true)
  const { TABLES_DONNEES } = await import('./db')
  await db.transaction('rw', [...TABLES_DONNEES(), db.suppressions], async () => {
    for (const t of [...TABLES_DONNEES(), db.suppressions]) await t.clear()
  })
  for (const k of Object.keys(localStorage)) if (k.startsWith('coach-synchro')) localStorage.removeItem(k)
  await supabase.auth.signOut()
}

/** Toutes les données de cet appareil dans un fichier JSON (sauvegarde personnelle). */
export async function exporterToutesMesDonnees() {
  const { TABLES_DONNEES } = await import('./db')
  const contenu: Record<string, unknown[]> = {}
  for (const t of TABLES_DONNEES()) contenu[t.name] = await t.toArray()
  const blob = new Blob([JSON.stringify({ app: 'coach', exporteLe: new Date().toISOString(), tables: contenu }, null, 1)], { type: 'application/json' })
  const lien = document.createElement('a')
  lien.href = URL.createObjectURL(blob)
  lien.download = `coach-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`
  lien.click()
  setTimeout(() => URL.revokeObjectURL(lien.href), 5000)
}

/** Entraîneur : crée le compte d'un élève et rend le lien d'invitation à lui envoyer (13/12/2026). */
export const inviterEleve = (email: string, prenom: string) =>
  appeler<{ lien: string; jours: number }>('inviter', { email, prenom }, true)

/** Écran « Choisis ton mot de passe » : prénom et e-mail de l'invitation. */
export const infosInvitation = (code: string) => appeler<{ prenom: string; email: string }>('infos', { code })

/** L'élève pose son mot de passe (une seule fois par lien). */
export const activerInvitation = (code: string, motDePasse: string) => appeler<{ email: string }>('activer', { code, motDePasse })
