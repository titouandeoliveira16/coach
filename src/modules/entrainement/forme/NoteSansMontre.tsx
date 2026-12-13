import { useLiveQuery } from 'dexie-react-hooks'
import { WatchIcon } from 'lucide-react'
import { mesuresRecentes } from './donnees'

/**
 * Pas de montre la nuit (13/12/2026, maquette 9) : aucune VFC ni pouls au repos depuis 7 jours. Le feu ne tient alors qu'au
 * ressenti du matin, et l'appli adapte moins bien la séance (son but). Le message part dès qu'une nuit arrive.
 */
export function NoteSansMontre() {
  const sans = useLiveQuery(async () => {
    const m = await mesuresRecentes(7)
    return !m.some((x) => x.vfcMs !== undefined || x.fcRepos !== undefined)
  })
  if (!sans) return null
  return (
    <div className="mt-3 flex gap-2.5 rounded-[14px] bg-attention/15 px-3 py-2.5 text-[13.5px] leading-snug">
      <WatchIcon className="mt-0.5 size-5 shrink-0 text-attention" strokeWidth={2.2} />
      <p><b>Feu donné sur ton ressenti seulement.</b> Sans montre la nuit, l’appli ne voit ni ta VFC, ni ton pouls au repos, ni ton sommeil : elle adapte moins bien ta séance. Réponds bien aux questions du matin.</p>
    </div>
  )
}
