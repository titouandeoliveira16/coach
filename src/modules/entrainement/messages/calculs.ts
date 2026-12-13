import { decalerJour } from '../../../core/dates'
import type { QuestionnaireEnvoye } from '../arrivee/questions'

/** Messages entre l'entraîneur et ses coachés (7/12/2026) : formes des données et calculs purs (testés). */

/** Une paire entraîneur / coaché (table coaching, sql/14). */
export interface Lien {
  coach_id: string
  athlete_id: string
  nom_coach: string
  nom_athlete: string
  etat?: EtatCoache | null
  etat_le?: string | null
}

/** Ce que l'appli du coaché publie pour son entraîneur : rien d'autre ne sort de son compte. */
export interface EtatCoache {
  /** Jour du calcul (AAAA-MM-JJ) */
  jour: string
  /** Feu du jour ; absent tant que le matin n'est pas rempli */
  feu?: 'vert' | 'orange' | 'rouge'
  /** Séances vélo de la semaine : faites / prévues */
  faites: number
  prevues: number
}

export interface Message {
  id: string
  coach_id: string
  athlete_id: string
  de: string
  texte: string
  seance?: { date: string; titre: string } | null
  question?: { choix: { titre: string; detail?: string }[] } | null
  reponse?: { choix: string; le: string } | null
  /** Questionnaire d'arrivée d'un nouvel élève (13/12/2026, sql/16) */
  questionnaire?: QuestionnaireEnvoye | null
  cree_le: string
  lu_le?: string | null
  /** Seulement sur l'appareil : message en cours d'envoi, ou pas parti (pas de réseau) */
  envoi?: 'en-cours' | 'echec'
}

/** Les deux d'une paire ont la même clé de conversation. */
export const cleLien = (l: { coach_id: string; athlete_id: string }) => `${l.coach_id}|${l.athlete_id}`

/** Messages reçus pas encore lus. */
export const nonLus = (messages: Message[], moi: string) => messages.filter((m) => m.de !== moi && !m.lu_le && !m.envoi).length

/** Nom de l'autre personne de la conversation. */
export const nomAutre = (l: Lien, moi: string) => (l.coach_id === moi ? l.nom_athlete : l.nom_coach)

/** Jour local d'un horodatage serveur. */
export const jourLocal = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Les messages, du plus ancien au plus récent, regroupés par jour. */
export function parJour(messages: Message[]) {
  const tries = [...messages].sort((a, b) => a.cree_le.localeCompare(b.cree_le))
  const groupes: { jour: string; messages: Message[] }[] = []
  for (const m of tries) {
    const jour = jourLocal(m.cree_le)
    if (groupes.at(-1)?.jour !== jour) groupes.push({ jour, messages: [] })
    groupes.at(-1)!.messages.push(m)
  }
  return groupes
}

const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** « Lu à 18:42 », « Lu hier », « Envoyé » : sous ton dernier message, s'il est le dernier de la conversation ou presque. */
export function accuse(messages: Message[], moi: string, aujourdhui: string): { id: string; texte: string } | undefined {
  const miens = messages.filter((m) => m.de === moi && !m.envoi).sort((a, b) => a.cree_le.localeCompare(b.cree_le))
  const dernier = miens.at(-1)
  if (!dernier) return undefined
  if (!dernier.lu_le) return { id: dernier.id, texte: 'Envoyé' }
  const jour = jourLocal(dernier.lu_le)
  const texte = jour === aujourdhui ? `Lu à ${heure(dernier.lu_le)}` : jour === decalerJour(aujourdhui, -1) ? 'Lu hier' : `Lu le ${new Date(dernier.lu_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
  return { id: dernier.id, texte }
}

/** Titre d'un jour dans la conversation. */
export function titreJour(jour: string, aujourdhui: string) {
  if (jour === aujourdhui) return 'Aujourd’hui'
  if (jour === decalerJour(aujourdhui, -1)) return 'Hier'
  return new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** Ligne d'état d'un coaché chez l'entraîneur : « Feu vert aujourd’hui · 3/5 séances cette semaine ». */
export function ligneEtat(e: EtatCoache | null | undefined, aujourdhui: string) {
  if (!e) return 'Pas encore de nouvelles de son appli'
  if (e.jour !== aujourdhui) {
    const jours = Math.round((new Date(`${aujourdhui}T12:00:00`).getTime() - new Date(`${e.jour}T12:00:00`).getTime()) / 86_400_000)
    return jours === 1 ? 'Appli pas ouverte aujourd’hui (hier)' : `Appli pas ouverte depuis ${jours} jours`
  }
  const feu = e.feu ? `Feu ${e.feu} aujourd’hui` : 'Matin pas encore rempli'
  return e.prevues ? `${feu} · ${e.faites}/${e.prevues} séances cette semaine` : feu
}

/** Heure d'un message (dans sa bulle). */
export const heureMessage = (m: Message) => heure(m.cree_le)
