import { useSyncExternalStore } from 'react'
import { signalerErreur } from '../../../core/erreurs'
import { CLE_PUBLIQUE, URL_SUPABASE, supabase } from '../../../core/supabase'
import { cleLien, nonLus, type EtatCoache, type Lien, type Message } from './calculs'
import type { QuestionnaireEnvoye } from '../arrivee/questions'

/**
 * Messagerie entraîneur ↔ coachés (7/12/2026). Les messages sont partagés entre deux comptes : ils ne passent donc pas
 * par la base locale synchronisée (chaque compte n'y voit que ses données), mais par les tables coaching et messages
 * (sql/14), lues à l'ouverture, au retour dans l'appli, à chaque notification reçue et toutes les 15 s quand la
 * conversation est ouverte. Une copie reste sur l'appareil pour s'afficher tout de suite (et hors ligne).
 */
interface EtatMessagerie {
  moi?: string
  liens: Lien[]
  messages: Message[]
}

const CLE_CACHE = 'cycle-messages'
function lireCache(): EtatMessagerie {
  try {
    const c = JSON.parse(localStorage.getItem(CLE_CACHE) ?? 'null') as EtatMessagerie | null
    if (c && Array.isArray(c.liens) && Array.isArray(c.messages)) return { ...c, messages: c.messages.filter((m) => m.envoi !== 'en-cours') }
  } catch { /* stockage indisponible */ }
  return { liens: [], messages: [] }
}

let etat: EtatMessagerie = lireCache()
const abonnes = new Set<() => void>()
function maj(e: Partial<EtatMessagerie>) {
  etat = { ...etat, ...e }
  try { localStorage.setItem(CLE_CACHE, JSON.stringify(etat)) } catch { /* stockage indisponible */ }
  pastilleIcone()
  abonnes.forEach((a) => a())
}

/** Hook : liens, messages et compte connecté, à jour en direct. */
export const useMessagerie = () =>
  useSyncExternalStore((a) => {
    abonnes.add(a)
    return () => abonnes.delete(a)
  }, () => etat)

/** Pastille sur l'icône de l'appli (écran d'accueil) : messages pas encore lus. */
function pastilleIcone() {
  const n = etat.moi ? nonLus(etat.messages, etat.moi) : 0
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  try {
    if (n) void nav.setAppBadge?.(n).catch(() => {})
    else void nav.clearAppBadge?.().catch(() => {})
  } catch { /* pas de pastille sur cet appareil */ }
}

let enCours: Promise<void> | undefined
/** Relit liens et messages sur le serveur (garde les messages pas encore partis). */
export function rafraichir() {
  enCours ??= (async () => {
    try {
      const { data } = await supabase.auth.getSession()
      const moi = data.session?.user.id
      if (!moi) {
        if (etat.moi) maj({ moi: undefined, liens: [], messages: [] })
        return
      }
      const [l, m] = await Promise.all([
        supabase.from('coaching').select('*'),
        supabase.from('messages').select('*').order('cree_le', { ascending: false }).limit(500),
      ])
      if (l.error || m.error) return
      const enAttente = etat.moi === moi ? etat.messages.filter((x) => x.envoi) : []
      maj({ moi, liens: l.data as Lien[], messages: [...(m.data as Message[]), ...enAttente] })
    } catch {
      // Pas de réseau : la copie de l'appareil reste affichée
    } finally {
      enCours = undefined
    }
  })()
  return enCours
}

/** Demande au serveur la notification du destinataire (au mieux : le message est parti même si elle échoue). */
async function notifier(id: string) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  await fetch(`${URL_SUPABASE}/functions/v1/rappels/message`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  }).catch(() => {})
}

const remplacer = (id: string, m: Message | null) =>
  maj({ messages: m ? etat.messages.map((x) => (x.id === id ? m : x)) : etat.messages.filter((x) => x.id !== id) })

/** Envoie un message (affiché tout de suite ; « pas parti » s'il n'y a pas de réseau). */
export async function envoyer(lien: Lien, texte: string, extra: Pick<Message, 'seance' | 'question'> = {}) {
  if (!etat.moi || !texte.trim()) return
  const brouillon: Message = {
    id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, coach_id: lien.coach_id, athlete_id: lien.athlete_id, de: etat.moi,
    texte: texte.trim().slice(0, 2000), seance: extra.seance ?? null, question: extra.question ?? null, cree_le: new Date().toISOString(), envoi: 'en-cours',
  }
  maj({ messages: [...etat.messages, brouillon] })
  await partir(brouillon)
}

async function partir(b: Message) {
  const { data, error } = await supabase.from('messages')
    .insert({ coach_id: b.coach_id, athlete_id: b.athlete_id, texte: b.texte, seance: b.seance, question: b.question }).select().single()
  if (error || !data) {
    if (navigator.onLine) signalerErreur(error ?? new Error('Message refusé'), 'messages')
    remplacer(b.id, { ...b, envoi: 'echec' })
    return
  }
  remplacer(b.id, data as Message)
  void notifier((data as Message).id)
}

/** Questionnaire d'arrivée (13/12/2026) : envoyé tout de suite, ou une erreur (pas de réseau) que l'écran affiche. */
export async function envoyerQuestionnaire(lien: Lien, texte: string, questionnaire: QuestionnaireEnvoye) {
  const { data, error } = await supabase.from('messages')
    .insert({ coach_id: lien.coach_id, athlete_id: lien.athlete_id, texte, questionnaire }).select().single()
  if (error || !data) {
    if (navigator.onLine) signalerErreur(error ?? new Error('Questionnaire refusé'), 'messages')
    throw new Error(navigator.onLine ? 'L’envoi a échoué : réessaie dans un moment.' : 'Pas de connexion internet : réessaie quand tu as du réseau.')
  }
  maj({ messages: [...etat.messages, data as Message] })
  void notifier((data as Message).id)
}

/** Message pas parti : on réessaie. */
export async function renvoyer(m: Message) {
  remplacer(m.id, { ...m, envoi: 'en-cours' })
  await partir({ ...m, cree_le: new Date().toISOString() })
}

/** Message pas parti : on l'abandonne. */
export const abandonner = (m: Message) => remplacer(m.id, null)

/** Conversation affichée : ses messages reçus passent en « lu » (l'autre le voit sous son message). */
export async function marquerLus(lien: Lien) {
  const moi = etat.moi
  if (!moi) return
  const cle = cleLien(lien)
  const ids = etat.messages.filter((m) => cleLien(m) === cle && m.de !== moi && !m.lu_le && !m.envoi).map((m) => m.id)
  if (!ids.length) return
  const le = new Date().toISOString()
  maj({ messages: etat.messages.map((m) => (ids.includes(m.id) ? { ...m, lu_le: le } : m)) })
  await supabase.from('messages').update({ lu_le: le }).in('id', ids)
}

/** Réponse à une question à choix de l'entraîneur. */
export async function repondre(m: Message, choix: string) {
  const reponse = { choix, le: new Date().toISOString() }
  remplacer(m.id, { ...m, reponse })
  const { error } = await supabase.from('messages').update({ reponse }).eq('id', m.id)
  if (error) remplacer(m.id, m)
}

/** Le coaché publie son état pour son entraîneur (feu du jour, séances de la semaine), seulement quand il change. */
export async function publierEtat(calculer: () => Promise<EtatCoache>) {
  const moi = etat.moi
  const liens = etat.liens.filter((l) => l.athlete_id === moi)
  if (!liens.length) return
  const e = await calculer()
  for (const l of liens) {
    if (JSON.stringify(l.etat) === JSON.stringify(e)) continue
    const { error } = await supabase.from('coaching').update({ etat: e, etat_le: new Date().toISOString() }).eq('coach_id', l.coach_id).eq('athlete_id', l.athlete_id)
    if (!error) maj({ liens: etat.liens.map((x) => (x === l ? { ...l, etat: e } : x)) })
  }
}

/** À l'ouverture de l'appli : lecture, puis au retour dans l'appli et à chaque notification de message. */
let demarree = false
export function demarrerMessagerie() {
  if (demarree) return
  demarree = true
  void rafraichir()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void rafraichir() })
  navigator.serviceWorker?.addEventListener('message', (e) => { if ((e.data as { type?: string })?.type === 'cycle-message') void rafraichir() })
  supabase.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT') void rafraichir() })
  setInterval(() => { if (document.visibilityState === 'visible') void rafraichir() }, 120_000)
}
