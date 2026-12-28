import { useLiveQuery } from 'dexie-react-hooks'
import { WatchIcon } from 'lucide-react'
import { db } from '../../../core/db'
import { mesuresRecentes } from './donnees'

/**
 * Pas de montre la nuit (13/12/2026, maquette 9) : aucune VFC ni pouls au repos depuis 7 jours. Le feu ne tient alors qu'au
 * ressenti du matin, et l'appli adapte moins bien la séance (son but). Le message part dès qu'une nuit arrive.
 */
export function NoteSansMontre() {
  const sans = useSansMontre()
  if (!sans) return null
  return (
    <div className="mt-3 flex gap-2.5 rounded-[14px] bg-surface-2 px-3 py-2.5 text-[13.5px] leading-snug">
      <WatchIcon className="mt-0.5 size-5 shrink-0 text-texte-2" strokeWidth={2.2} />
      <p><b>Sans montre la nuit,</b> ton feu suit ton ressenti, la durée de ta nuit et ton pouls au réveil si tu le prends : réponds bien aux questions du matin.</p>
    </div>
  )
}

/**
 * Compte sans montre la nuit (28/12/2026) : aucune VFC depuis 14 jours. L'appli ne parle alors ni de VFC, ni de « nuit
 * sans montre », ni de mesure qui n'arrive pas ; le feu suit le ressenti, la nuit tapée et le pouls pris au réveil.
 */
export function useSansMontre() {
  return useLiveQuery(async () => {
    // « Oui, je dors avec ma montre » au questionnaire d'arrivée : on attend ses premières nuits
    const q = (await db.reglages.get('questionnaire'))?.valeur as { reponses?: { montreNuit?: string } } | undefined
    if (q?.reponses?.montreNuit === 'Oui') return false
    return !(await mesuresRecentes(14)).some((x) => x.vfcMs !== undefined)
  })
}
