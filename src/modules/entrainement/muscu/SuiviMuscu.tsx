import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { Carte } from '../../../core/ui/Carte'
import type { SeancePrevue } from '../types'
import { evolutionExo, TOUS_EXOS, type ExoForce } from './force'

/** Une fois où l'exercice a été fait : date, charge, répétitions de chaque série. */
export interface FoisExo { date: string; charge?: number; reps: number[] }

export const exoParId = (id: string): ExoForce | undefined => TOUS_EXOS.find((e) => e.id === id)
/** « 8-8-8 rép. » ou « 40-40-40 s » (gainage) */
export const texteReps = (reps: number[], secondes?: boolean) => `${reps.join('-')}${secondes ? ' s' : ' rép.'}`

/** Historique des charges par exercice (3/12/2026), du plus ancien au plus récent, à partir des séances faites. */
export function historiqueMuscu(prevues: SeancePrevue[]): Map<string, FoisExo[]> {
  const res = new Map<string, FoisExo[]>()
  for (const p of [...prevues].sort((a, b) => a.date.localeCompare(b.date))) {
    if (p.statut !== 'faite' || !p.muscuFaite) continue
    for (const f of p.muscuFaite) {
      if (!f.reps.length) continue
      res.set(f.id, [...(res.get(f.id) ?? []), { date: p.date, charge: f.charge, reps: f.reps }])
    }
  }
  return res
}

export const useHistoriqueMuscu = () => useLiveQuery(async () => historiqueMuscu(await db.prevues.filter((p) => !!p.muscuFaite).toArray()))

const jourCourt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const kg = (x?: number) => (x === undefined ? '–' : `${formatNombre(x, x % 1 ? 1 : 0)} kg`)

/** Les dernières fois d'un exercice, dans la page de la séance : « 26 nov. 60 kg · 5-5-5-5 ». */
export function DernieresFois({ fois, sansCharge, secondes }: { fois: FoisExo[] | undefined; sansCharge?: boolean; secondes?: boolean }) {
  if (!fois?.length) return null
  return (
    <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px]">
      <p className="font-semibold text-texte-2">Les dernières fois</p>
      <ul className="mt-1 space-y-0.5">
        {fois.slice(-4).reverse().map((f) => (
          <li key={f.date} className="flex justify-between gap-2 text-texte-2">
            <span>{jourCourt(f.date)}</span>
            <span>{!sansCharge && <b className="text-texte">{kg(f.charge)}</b>}{!sansCharge && ' · '}{texteReps(f.reps, secondes)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Petite courbe des charges (une valeur par séance). */
function MiniCourbe({ valeurs }: { valeurs: number[] }) {
  if (valeurs.length < 2) return null
  const min = Math.min(...valeurs)
  const max = Math.max(...valeurs)
  const L = 84
  const H = 26
  const pts = valeurs.map((v, i) => `${(i / (valeurs.length - 1)) * L},${max === min ? H / 2 : H - 3 - ((v - min) / (max - min)) * (H - 6)}`)
  return (
    <svg width={L} height={H} viewBox={`-3 0 ${L + 6} ${H}`} aria-hidden className="shrink-0">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--color-muscu)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.at(-1)!.split(',')[0]} cy={pts.at(-1)!.split(',')[1]} r={3} fill="var(--color-muscu)" />
    </svg>
  )
}

/** Carte « Ma muscu » de Progrès : par exercice, la dernière charge, l'écart depuis le début et la courbe. */
export function CarteSuiviMuscu() {
  const h = useHistoriqueMuscu()
  if (!h || !h.size) return null
  const lignes = [...h].map(([id, fois]) => ({ exo: exoParId(id), fois })).filter((l) => l.exo)
  return (
    <Carte titre="Ma muscu">
      <ul className="space-y-2.5">
        {lignes.map(({ exo, fois }) => {
          const charges = fois.map((f) => f.charge).filter((c): c is number => c !== undefined).slice(-12)
          const der = fois.at(-1)!
          const ecart = charges.length >= 2 ? charges.at(-1)! - charges[0] : 0
          return (
            <li key={exo!.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <b className="block text-sm">{exo!.nom}</b>
                <span className="block text-xs text-texte-2">
                  {exo!.sansCharge ? texteReps(der.reps, exo!.secondes) : <><b className="text-texte">{kg(der.charge)}</b> · {texteReps(der.reps)}</>} · {jourCourt(der.date)}
                  {ecart > 0 && <span className="font-semibold text-bon"> · +{formatNombre(ecart, ecart % 1 ? 1 : 0)} kg</span>}
                </span>
              </span>
              <MiniCourbe valeurs={charges} />
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-texte-3">Une valeur par séance faite. La charge monte quand toutes les répétitions passent.</p>
    </Carte>
  )
}

/**
 * Bilan des séries de travail (5/12/2026) : par exercice, la charge et les répétitions, et l'évolution depuis la fois
 * d'avant (force estimée de la meilleure série ; répétitions au poids du corps). En fin de séance et sur Aujourd'hui.
 */
export function BilanMuscu({ faite, date, historique }: { faite: { id: string; charge?: number; reps: number[] }[]; date: string; historique: Map<string, FoisExo[]> | undefined }) {
  const lignes = faite.filter((f) => f.reps.length).map((f) => {
    const exo = exoParId(f.id)
    const avant = historique?.get(f.id)?.filter((x) => x.date < date).at(-1)
    return { f, exo, evo: evolutionExo(f, avant, exo?.sansCharge), premiere: !avant }
  }).filter((l) => l.exo)
  if (!lignes.length) return null
  return (
    <ul className="mt-1.5 space-y-1 text-sm">
      {lignes.map(({ f, exo, evo, premiere }) => (
        <li key={f.id} className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate"><b>{exo!.nom}</b> <span className="text-texte-2">· {!exo!.sansCharge && f.charge !== undefined ? `${kg(f.charge)} · ` : ''}{f.reps.join('-')}{exo!.secondes ? ' s' : ''}</span></span>
          <span className="shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: evo === undefined ? 'var(--color-texte-3)' : evo > 0 ? 'var(--color-bon)' : evo < 0 ? 'var(--color-attention)' : 'var(--color-texte-2)' }}>
            {evo === undefined ? (premiere ? '1re fois' : '–') : `${evo > 0 ? '+' : ''}${evo} %`}
          </span>
        </li>
      ))}
    </ul>
  )
}
