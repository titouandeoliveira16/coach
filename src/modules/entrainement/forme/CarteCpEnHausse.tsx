import { useLiveQuery } from 'dexie-react-hooks'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { AIDES } from '../aides'
import { alerteCp } from '../analyse/progres'

/**
 * Ta CP estimée dépasse nettement ta CP de test (7/12/2026, saison écrite à la main) : l'appli ne programme plus de test
 * elle-même, elle te dit d'en parler à ton entraîneur, qui décide d'avancer un test dans ta saison.
 */
export function CarteCpEnHausse() {
  const a = useLiveQuery(alerteCp)
  if (!a) return null
  const vu = () => enregistrer(db.reglages, { id: 'alerte-cp', valeur: { jusquau: decalerJour(aujourdhui(), 14) } })
  return (
    <Carte titre="CP peut-être plus haute">
      <p className="text-sm text-texte-2">
        D'après tes meilleurs efforts des 6 dernières semaines : <b className="text-texte">~{a.estimee} W</b>, contre {a.cpW} W à ton dernier test.
        <Aide titre="Estimation entre deux tests" texte={AIDES.cpEstimee} />
      </p>
      <p className="mt-2 font-semibold">Contacte ton entraîneur : il verra s'il faut avancer un test.</p>
      <button type="button" onClick={vu} className="mt-2 w-full rounded-xl border border-bordure py-2.5 font-semibold text-texte-2">Compris</button>
    </Carte>
  )
}
