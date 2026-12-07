import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { palierApres, type CasVentre, type PriseEffort, type Ventre } from '../../../metrics/nutritionSeance'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import { useConseilsSeance } from '../plan/NutritionSeance'
import type { Seance } from '../types'

const VENTRES: [Ventre, string, string][] = [
  ['ok', 'Aucun souci', 'var(--color-bon)'],
  ['moy', 'Un peu gêné', 'var(--color-attention)'],
  ['mal', 'Mal au ventre', 'var(--color-mauvais)'],
]

const VERDICTS: Record<CasVentre, { titre: string; texte: string; couleur: string }> = {
  monte: { titre: 'Ton ventre suit.', texte: '', couleur: 'var(--color-bon)' },
  reste: { titre: 'Plan tenu.', texte: 'Ton ventre suit bien.', couleur: 'var(--color-bon)' },
  gene: { titre: 'Ton ventre s’habitue.', texte: '', couleur: 'var(--color-attention)' },
  mal: { titre: 'Mal au ventre.', texte: 'Change de produit, ou prends-en plus en boisson.', couleur: 'var(--color-mauvais)' },
  court: { titre: 'Un peu court.', texte: 'Commence à manger dès la 20e minute.', couleur: 'var(--color-attention)' },
  rien: { titre: 'Sortie sans glucides.', texte: 'Sur une longue sortie, manger t’aide aussi à mieux rouler le lendemain.', couleur: 'var(--color-texte-3)' },
}

/** « on reste à 60 g/h », « on passe à 70 g/h », « on redescend à 50 g/h » (la flèche seulement pour un vrai changement). */
function prochaine(avant: number, apres: number) {
  if (apres > avant) return <>on passe à <b className="whitespace-nowrap" style={{ color: 'var(--color-bon)' }}>{apres} g/h</b></>
  if (apres < avant) return <>on redescend à <b className="whitespace-nowrap" style={{ color: 'var(--color-mauvais)' }}>{apres} g/h</b></>
  return <>on reste à <b className="whitespace-nowrap">{apres} g/h</b></>
}

/**
 * Fin de séance (6/12/2026, demande de Titouan) : les glucides vraiment pris (tapés à la main) et le ventre en 3 choix ;
 * le palier de ventre avance pas à pas (`palierApres`). Seulement quand la séance prévoyait des glucides.
 */
export function GlucidesPris({ s }: { s: Seance }) {
  const prevue = useLiveQuery(async () => (s.prevueId ? (await db.prevues.get(s.prevueId)) ?? null : null), [s.prevueId])
  const c = useConseilsSeance(prevue ?? undefined, s.id)
  const [edition, setEdition] = useState(false)
  const [texte, setTexte] = useState('')
  const [ventre, setVentre] = useState<Ventre>()
  if (!prevue || !c || (!c.glucides && !s.glucidesEffort)) return null
  const prise = s.glucidesEffort

  const valider = async (pris: number, v?: Ventre) => {
    const p: PriseEffort = { prevus: c.glucides, ...(c.gph !== undefined ? { gph: c.gph } : {}), pris, ...(pris && v ? { ventre: v } : {}) }
    await enregistrer(db.seances, { ...s, glucidesEffort: p })
    setEdition(false)
  }

  if (prise && !edition) {
    const { palier, cas } = palierApres(c.palier, prise)
    const v = VERDICTS[cas]
    const heures = Math.max(s.dureeSec / 3600 - 1 / 3, 0.5)
    return (
      <>
        <button type="button" onClick={() => { setTexte(String(prise.pris)); setVentre(prise.ventre); setEdition(true) }}
          className="flex w-full items-baseline justify-between gap-3 py-1 text-left text-sm">
          <span className="text-texte-2">Glucides</span>
          <span className="whitespace-nowrap tabular-nums"><b>{prise.pris} g</b> sur {prise.prevus}{prise.gph && prise.pris ? ` · ${Math.round(prise.pris / heures)} g/h` : ''}</span>
        </button>
        <p className="mt-1.5 rounded-r-lg border-l-[3px] px-3 py-2 text-sm leading-snug" style={{ borderColor: v.couleur, background: `color-mix(in srgb, ${v.couleur} 10%, transparent)` }}>
          <b style={{ color: v.couleur }}>{v.titre}</b>{v.texte && ` ${v.texte}`}
          {(prise.gph !== undefined || cas === 'mal') && <> Prochaine sortie longue : {prochaine(c.palier, palier)}.</>}
          <Aide titre="Ton ventre" texte={AIDES.ventre} />
        </p>
      </>
    )
  }

  const g = Number(texte.replace(',', '.'))
  const ok = texte.trim() !== '' && Number.isFinite(g) && g >= 0 && g <= 600 && (g === 0 || !!ventre)
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold">Glucides pris <span className="font-normal text-texte-3">· prévu {c.glucides} g</span></p>
      <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) valider(Math.round(g), ventre) }}>
        <label className="flex h-11 flex-1 items-center rounded-xl border border-piste bg-surface-2 px-3">
          <input inputMode="numeric" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="0" aria-label="Glucides pris en grammes"
            className="w-full bg-transparent text-lg font-bold outline-none" />
          <span className="text-texte-3">g</span>
        </label>
        <button type="submit" disabled={!ok} className="presse h-11 rounded-xl px-4 font-bold text-encre disabled:opacity-40" style={{ background: 'var(--color-z4)' }}>Valider</button>
      </form>
      <button type="button" onClick={() => valider(0)} className="mt-1.5 text-[13px] text-texte-3 underline underline-offset-2">Je n’ai rien pris</button>
      <p className="mt-3 text-sm font-semibold">Ton ventre ?</p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {VENTRES.map(([v, nom, coul]) => (
          <button key={v} type="button" onClick={() => setVentre(v)} aria-pressed={ventre === v}
            className="presse min-h-11 rounded-xl border-[1.5px] px-1 text-sm font-bold"
            style={ventre === v ? { background: coul, borderColor: coul, color: '#000' } : { borderColor: coul, color: coul }}>{nom}</button>
        ))}
      </div>
    </div>
  )
}
