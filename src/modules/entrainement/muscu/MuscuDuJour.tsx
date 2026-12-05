import { useNavigate } from 'react-router-dom'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { useReglage } from '../../../core/reglages'
import { enregistrer } from '../../../core/stockage'
import type { SeancePrevue } from '../types'
import { useHistoriqueMuscu } from './SuiviMuscu'
import { chargeProposee, dureeForce, exosDe, FORCE_DEFAUT, repsDe, repsVisees, semainesApprentissage, seriesDe, type ReglagesForce } from './force'

const NOMS: Record<string, string> = { souleve: 'Soulevé roumain', souleve1: 'Soulevé roumain à une jambe', mollets1: 'Mollets lestés', planche: 'Gainage' }

/** La muscu du jour dans la carte « Séance du jour » (maquette M1 validée le 13/11/2026). */
export function MuscuDuJour({ p, couleur }: { p: SeancePrevue; couleur: 'vert' | 'orange' | 'rouge' }) {
  const navigate = useNavigate()
  const [force, modifier] = useReglage<ReglagesForce>('force', FORCE_DEFAUT)
  const s = p.muscu!
  const historique = useHistoriqueMuscu()
  const exos = exosDe(s, force.pasHalteres)
  const fixe = !!s.liste
  const changerLieu = async () => {
    const lieu = s.lieu === 'salle' ? 'maison' : 'salle'
    await modifier({ lieu })
    await enregistrer(db.prevues, { ...p, dureeMin: dureeForce({ ...s, lieu }), muscu: { ...s, lieu } })
  }
  return (
    <>
      <p className="mt-0.5 text-[22px] font-bold leading-tight">{p.titre}</p>
      <p className="mt-0.5 text-[13px] text-muscu">
        {fixe ? `${exos.length} exercices${s.legere ? ' · léger' : ''} · ~${p.dureeMin} min` : <>{s.periode === 'lourd' ? `Semaine ${s.semaine} sur 12 · ` : s.periode === 'apprentissage' ? `Semaine ${s.semaine} sur ${semainesApprentissage(force.experience)} · ` : ''}{couleur === 'orange' && s.series > 1 ? `${s.series - 1} × ${s.reps} (feu orange)` : `${s.series} × ${s.reps}`}{s.legere ? ' légères' : ''} + prévention · ~{p.dureeMin} min{s.facteur ? ` · reprise ${Math.round(s.facteur * 100)} %` : ''}{s.soir ? ' · le soir, 3 h après le vélo' : ''}</>}
      </p>
      {couleur !== 'vert' && (
        <p className="mt-1 text-[13px] text-attention">{couleur === 'rouge' ? (fixe ? 'Feu rouge : pas de muscu lourde aujourd’hui, tu passes cette séance.' : 'Feu rouge : pas de muscu lourde aujourd’hui, décale-la à un autre jour.') : s.series > 1 ? 'Feu orange : une série de moins par exercice, mêmes charges.' : 'Feu orange : séance gardée telle quelle (une seule série par exercice).'}</p>
      )}
      {/* La liste des exercices avec ce qui est prévu (audit du 5/12/2026, maquette B) */}
      <ul className="mt-2 space-y-1 text-[14px]">
        {exos.map((e) => {
          // Où tu en es : le réglage, sinon ta dernière fois (comme dans la page de la séance)
          const der = historique?.get(e.id)?.filter((f) => f.date < p.date && f.charge).at(-1)
          const etat = force.exos[e.id] ?? (der ? { charge: der.charge, repsRef: Math.max(...der.reps) } : undefined)
          const ch = chargeProposee(e, etat, repsDe(s, e.id), s.facteur)
          const series = Math.max(1, seriesDe(s, e.id) - (couleur === 'orange' && seriesDe(s, e.id) > 1 ? 1 : 0))
          const reps = repsVisees(s, e.id, etat) + (e.sansCharge ? force.exos[e.id]?.repsEnPlus ?? 0 : 0)
          return (
            <li key={e.id} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">{NOMS[e.id] ?? e.nom}</span>
              <span className="shrink-0 tabular-nums text-texte-2">{series} × {reps}{e.secondes ? ' s' : ''}{ch ? <> · <b className="text-texte">{formatNombre(ch, 1)} kg</b></> : ''}</span>
            </li>
          )
        })}
      </ul>
      <div aria-hidden className="min-h-2 flex-1" />
      <button type="button" onClick={() => navigate(`/entrainement/muscu/${p.id}`)} className="mt-2 min-h-12 w-full shrink-0 rounded-xl bg-muscu text-base font-bold text-encre">Commencer la séance</button>
      <div className="mt-1.5 flex shrink-0 justify-between text-[13px]">
        {fixe ? <span /> : <button type="button" onClick={changerLieu} className="py-1 text-texte-2">{s.lieu === 'salle' ? 'Salle' : 'Maison'} · <u>{s.lieu === 'salle' ? 'à la maison' : 'en salle'}</u></button>}
        <button type="button" onClick={() => enregistrer(db.prevues, { ...p, statut: 'non-faite' })} className="py-1 text-texte-3">Pas aujourd’hui</button>
      </div>
    </>
  )
}

/** Muscu le soir d'une séance de vélo : une ligne en bas de la carte. */
export function MuscuDuSoir({ p }: { p: SeancePrevue }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(`/entrainement/muscu/${p.id}`)} className="mt-2 flex w-full shrink-0 items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-left text-[13px]">
      {p.muscu?.liste ? <span><b className="text-muscu">Après le vélo</b> · {p.titre.replace(/ \(après la Z2\)$/, '')} · {p.muscu.liste.length} exercices</span>
        : <span><b className="text-muscu">Ce soir</b> · {p.titre} · {p.muscu?.series} × {p.muscu?.reps} (3 h après le vélo au moins)</span>}
      <span className="font-semibold text-muscu">Commencer ›</span>
    </button>
  )
}
export const estMuscu = (p: SeancePrevue) => !!p.muscu
