import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { enregistrer } from '../../../core/stockage'
import { valeursDouteuses, type ValeurDouteuse } from '../../../metrics/vfc'
import { apresChangementMontre } from '../analyse/donnees'
import { mesureUtile } from './donnees'

/** Valeur de la nuit très loin de ton habitude : « c'est bien la bonne ? » (31/12/2026). Sans réponse, elle compte. */
export function QuestionMesure() {
  const jour = aujourdhui()
  const doutes = useLiveQuery(async () => {
    const filtre = await apresChangementMontre()
    const brutes = (await db.mesures.where('date').between(decalerJour(jour, -60), jour, true, true).toArray()).filter(filtre)
    const matin = brutes.find((m) => m.date === jour)
    if (!matin || matin.sansMontre) return []
    return valeursDouteuses(brutes.map(mesureUtile), jour).filter((d) => matin.confirme?.[d.cle] !== d.valeur)
  }, [jour])
  if (!doutes?.length) return null
  const d = doutes[0]
  const repondre = async (bonne: boolean) => {
    const m = await db.mesures.get(jour)
    if (!m) return
    const champ = bonne ? 'confirme' : 'erreur'
    await enregistrer(db.mesures, { ...m, [champ]: { ...m[champ], [d.cle]: d.valeur }, modifieLe: new Date().toISOString() })
  }
  return (
    <div className="mt-3 rounded-xl border border-attention/50 bg-attention/10 p-3">
      <p className="text-[13px] leading-snug">{texte(d)} C'est bien la bonne&nbsp;?</p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => void repondre(true)} className="min-h-11 flex-1 rounded-xl border border-bordure px-2 text-[13px] font-semibold text-texte-2">Oui, c'est la bonne</button>
        <button type="button" onClick={() => void repondre(false)} className="min-h-11 flex-1 rounded-xl border border-attention bg-attention px-2 text-[13px] font-semibold text-encre">Non, erreur</button>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-texte-3">Erreur : elle ne compte ni dans le feu ni dans tes moyennes. Sans réponse, elle compte.</p>
    </div>
  )
}

function texte(d: ValeurDouteuse) {
  if (d.cle === 'fcRepos') return `💓 Ton pouls au repos est très haut ce matin (${d.valeur} bpm, contre ${d.habitude} d'habitude).`
  return `💓 Ta VFC est très ${d.valeur < d.habitude ? 'basse' : 'haute'} ce matin (${d.valeur} ms, contre ${d.habitude} d'habitude).`
}
