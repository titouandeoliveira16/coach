import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { analyser } from '../analyse/donnees'
import { QUESTIONS } from '../forme/donnees'
import type { EtatCoache } from './calculs'

/** État publié pour l'entraîneur : feu du jour (si le matin est rempli) et séances vélo faites / prévues de la semaine. */
export async function etatDuJour(): Promise<EtatCoache> {
  const jour = aujourdhui()
  const lundi = decalerJour(jour, -((new Date(`${jour}T12:00:00`).getDay() + 6) % 7))
  const prevues = (await db.prevues.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray())
    .filter((p) => p.sport === 'velo' && p.statut !== 'abandonnee' && p.statut !== 'reportee')
  const matin = await db.mesures.get(jour)
  const complet = !!matin && QUESTIONS.some((q) => matin[q.cle] !== undefined)
  const feu = complet ? (await analyser(jour)).signal.couleur : undefined
  return { jour, ...(feu ? { feu } : {}), faites: prevues.filter((p) => p.statut === 'faite').length, prevues: prevues.length }
}
