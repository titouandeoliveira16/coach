import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { useReglage } from '../../../core/reglages'
import { appliInterieur } from '../appareils'
import { envoyerSeance, signatureSeance, type Envoi } from '../import/envoi'
import type { ProfilSportif } from '../reglages/ProfilSportif'
import type { SeancePrevue } from '../types'

/** Séances qu'on peut envoyer à Zwift : vélo avec un déroulé, à venir (après aujourd'hui), pas sur le terrain. */
const pourZwift = (p: SeancePrevue, jour: string) =>
  p.sport === 'velo' && p.statut === 'prevue' && !!p.velo?.etapes?.length && p.date > jour && !['vtt-terrain', 'vtt-speciales'].includes(p.velo?.famille ?? '')

/**
 * « Envoyer la semaine à Zwift » (3/12/2026, demande de Titouan) : toutes les séances vélo de la semaine affichée partent
 * d'un coup dans le calendrier Intervals.icu, qui les transmet à Zwift. Une séance déjà envoyée et inchangée n'est pas
 * renvoyée ; une séance changée depuis est mise à jour. La séance du jour s'envoie depuis Aujourd'hui (elle suit le feu).
 */
export function EnvoiSemaine({ lundi }: { lundi: string }) {
  const [ps] = useReglage<Partial<ProfilSportif>>('profil-sportif', {})
  const jour = aujourdhui()
  const etat = useLiveQuery(async () => {
    const prevues = (await db.prevues.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray()).filter((p) => pourZwift(p, jour))
    const envois = ((await db.reglages.get('envois-intervals'))?.valeur as Record<string, Envoi> | undefined) ?? {}
    const aEnvoyer = prevues.filter((p) => envois[p.id]?.signature !== signatureSeance(p, p.velo!.etapes!))
    return { prevues, aEnvoyer }
  }, [lundi, jour])
  const [occupe, setOccupe] = useState(false)
  const [message, setMessage] = useState<string>()
  // Zwift, MyWhoosh ou les deux (20/12/2026) : même envoi « intérieur » par le calendrier Intervals
  const appli = appliInterieur(ps.appareils)
  if (!etat || !etat.prevues.length || !appli) return null
  const n = etat.aEnvoyer.length

  const envoyer = async () => {
    setOccupe(true)
    setMessage(undefined)
    let ok = 0
    try {
      // Une par une : Intervals n'aime pas les rafales, et une erreur s'arrête à la séance qui coince
      for (const p of etat.aEnvoyer) { await envoyerSeance(p, p.velo!.etapes!, 'zwift'); ok++ }
      setMessage(`✓ ${ok} séance${ok > 1 ? 's' : ''} envoyée${ok > 1 ? 's' : ''}. ${appli === 'MyWhoosh' ? 'Elles arrivent dans les entraînements de MyWhoosh (7 jours à l’avance).' : 'Dans Zwift : Workouts → Custom → Intervals.icu.'}`)
    } catch (e) {
      setMessage(`${ok ? `${ok} envoyée${ok > 1 ? 's' : ''}, puis échec` : 'Échec'} : ${(e as Error).message}`)
    } finally {
      setOccupe(false)
    }
  }

  return (
    <div className="rounded-xl bg-surface px-3 py-2.5">
      {n > 0 ? (
        <button type="button" disabled={occupe} onClick={envoyer}
          className="presse w-full rounded-xl border border-bordure bg-surface-2 py-2.5 text-sm font-semibold disabled:opacity-40">
          {occupe ? 'Envoi…' : `Envoyer la semaine à ${appli} (${n} séance${n > 1 ? 's' : ''})`}
        </button>
      ) : (
        <p className="text-center text-sm text-texte-2">✓ Séances de la semaine envoyées à {appli}</p>
      )}
      <p role="status" aria-live="polite" className="mt-1 text-xs text-texte-3">{message}</p>
    </div>
  )
}
