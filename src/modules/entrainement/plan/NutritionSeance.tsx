import { conseilsSeance, palierVentre, type PriseEffort } from '../../../metrics/nutritionSeance'
import { epreuveDe } from '../../../metrics/programme'
import { useProfil } from '../../../core/profil'
import { formatNombre } from '../../../core/format'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../core/db'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import { programmeDe, useReglagesEntrainement } from '../reglagesEntrainement'
import type { SeancePrevue, Seance } from '../types'

/** Séances où tu as noté tes glucides, dans l'ordre (les plus anciennes d'abord). */
export const seancesNotees = async () =>
  (await db.seances.toArray()).filter((s) => s.glucidesEffort)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.debut ?? '').localeCompare(b.debut ?? ''))

/** Palier de ventre avant une date (ou avant une séance faite : les séances notées avant elle). */
export function palierAvant(notees: Seance[], date: string, seanceId?: string) {
  const i = seanceId ? notees.findIndex((s) => s.id === seanceId) : -1
  const avant = i >= 0 ? notees.slice(0, i) : notees.filter((s) => s.date < date)
  return palierVentre(avant.map((s) => s.glucidesEffort as PriseEffort))
}

/** Repères de glucides d'une séance prévue (cible, eau), avec ton palier de ventre à sa date. */
export function useConseilsSeance(p: SeancePrevue | undefined, seanceId?: string) {
  const [r] = useReglagesEntrainement()
  const [profil] = useProfil()
  return useLiveQuery(async () => {
    if (!p) return undefined
    const prog = programmeDe(r.programme)
    const course = prog.competitions.find((c) => c.date === p.date)
    const epreuve = p.velo?.famille === 'course' || p.velo?.famille === 'simulation-xco'
      ? course?.epreuve ?? epreuveDe(prog.discipline ?? 'route', prog.typeCourse)
      : undefined
    // Une autre séance dure (ou une course) le même jour : recharge rapide (moins de 8 h entre les deux)
    const memeJour = await db.prevues.where('date').equals(p.date).toArray()
    const rechargeRapide = memeJour.some((x) => x.id !== p.id && (x.statut === 'prevue' || x.statut === 'faite') && (x.intensite !== 'basse' || x.velo?.famille === 'course'))
    const palier = palierAvant(await seancesNotees(), p.date, seanceId)
    return {
      palier,
      ...conseilsSeance({
        sport: p.sport, dureeMin: p.dureeMin, intensite: p.intensite, test: p.velo?.famille === 'test', epreuve, palier,
        // Séances sur le terrain (VTT technique, spéciales, course) : dehors, pas de consigne de home trainer (18/11/2026)
        homeTrainer: !(p.velo && ['vtt-terrain', 'vtt-speciales', 'course'].includes(p.velo.famille)),
        kg: profil.poidsKg, rechargeRapide,
      }),
    }
  }, [p?.id, p?.dureeMin, p?.intensite, p?.date, seanceId, r.programme, profil.poidsKg])
}

const litres = (l: number) => `${formatNombre(l, l % 1 ? 1 : 0)} L`

/** Pendant la séance (6/12/2026, maquette A choisie par Titouan) : les glucides et la boisson, deux chiffres. */
export function NutritionSeance({ p }: { p: SeancePrevue }) {
  const c = useConseilsSeance(p)
  if (!c) return null
  return (
    <div className="mt-2 rounded-[10px] bg-surface-2 p-3">
      <p className="text-xs font-semibold text-texte-2">Pendant la séance<Aide titre="Nutrition de la séance" texte={AIDES.nutritionSeance} /></p>
      <div className="mt-1.5 grid grid-cols-2 gap-2 text-center">
        <div>
          <p className="text-2xl font-extrabold tabular-nums" style={{ color: 'var(--color-z4)' }}>{c.glucides} g</p>
          <p className="text-xs text-texte-3">{c.glucides ? (c.gph ? `glucides · ${c.gph} g/h` : 'glucides') : 'de l’eau suffit'}</p>
        </div>
        <div>
          <p className="text-2xl font-extrabold tabular-nums" style={{ color: 'var(--color-z2)' }}>{c.eauL ? litres(c.eauL) : '·'}</p>
          <p className="text-xs text-texte-3">{c.eauL ? `à boire${c.sel ? ' avec du sel' : ''}` : 'selon ta soif'}</p>
        </div>
      </div>
      {c.glucides > 0 && <p className="mt-1.5 text-center text-xs text-texte-3">{c.pendant}</p>}
      {c.fructose && <p className="text-center text-xs text-texte-3">Glucose + fructose.</p>}
      {c.gph !== undefined && c.gph >= c.palier && c.palier < 90 && <p className="mt-0.5 text-center text-xs text-texte-3">Ton ventre : {c.palier} g/h, vers {c.palier + 10} g/h<Aide titre="Ton ventre" texte={AIDES.ventre} /></p>}
    </div>
  )
}
