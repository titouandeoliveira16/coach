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

const VERDICTS: Record<CasVentre, { titre: string; texte: string; couleur?: string }> = {
  monte: { titre: 'Ton ventre suit', texte: 'On monte d’un cran la prochaine fois.', couleur: 'var(--color-bon)' },
  reste: { titre: 'Plan tenu', texte: 'Ton ventre suit bien.', couleur: 'var(--color-bon)' },
  gene: { titre: 'On reste à ce niveau', texte: 'Ton ventre s’habitue : même quantité la prochaine fois.', couleur: 'var(--color-attention)' },
  mal: { titre: 'On redescend', texte: 'Moins la prochaine fois. Change aussi de produit ou de façon de prendre (plus de boisson, moins de solide).', couleur: 'var(--color-mauvais)' },
  court: { titre: 'Un peu court', texte: 'Ton ventre n’a pas été testé à cette quantité : on garde la même cible. Pense à manger dès la 20e minute.' },
  rien: { titre: 'Sortie sans glucides', texte: 'Rien ne change pour ton ventre. Sur une longue sortie, manger t’aide aussi à mieux rouler le lendemain.' },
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
      <div className="mt-2 rounded-[10px] bg-surface-2 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-texte-2">Glucides pris{prise.gph ? ` · ${Math.round(prise.pris / heures)} g/h` : ''}</p>
          <p className="whitespace-nowrap text-sm font-bold"><span style={{ color: 'var(--color-z4)' }}>{prise.pris} g</span> / {prise.prevus} g</p>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded bg-bordure">
          <div className="h-full" style={{ width: `${Math.min(100, (prise.pris / Math.max(prise.prevus, 1)) * 100)}%`, background: 'var(--color-z4)' }} />
        </div>
        <div className="mt-2 rounded-lg px-3 py-2 text-sm" style={{ background: v.couleur ? `color-mix(in srgb, ${v.couleur} 16%, transparent)` : 'var(--color-surface)' }}>
          <b className="block">{v.titre}</b>
          <span className="text-texte-2">{v.texte}</span>
        </div>
        {(prise.gph !== undefined || cas === 'mal') && (
          <p className="mt-1.5 text-sm text-texte-2">
            Prochaine sortie longue : <b className="whitespace-nowrap text-texte">{c.palier} → <span style={{ color: palier > c.palier ? 'var(--color-bon)' : palier < c.palier ? 'var(--color-mauvais)' : undefined }}>{palier} g/h</span></b>
            <Aide titre="Ton ventre" texte={AIDES.ventre} />
          </p>
        )}
        <button type="button" onClick={() => { setTexte(String(prise.pris)); setVentre(prise.ventre); setEdition(true) }} className="mt-1 text-sm text-texte-3 underline">modifier</button>
      </div>
    )
  }

  const g = Number(texte.replace(',', '.'))
  const ok = texte.trim() !== '' && Number.isFinite(g) && g >= 0 && g <= 600 && (g === 0 || !!ventre)
  return (
    <div className="mt-2 rounded-[10px] bg-surface-2 p-3">
      <p className="text-xs font-semibold text-texte-2">Glucides pris pendant la séance <span className="font-normal text-texte-3">· prévu {c.glucides} g</span></p>
      <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) valider(Math.round(g), ventre) }}>
        <label className="flex h-11 flex-1 items-center rounded-xl border border-bordure bg-surface px-3">
          <input inputMode="numeric" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="0" aria-label="Glucides pris en grammes"
            className="w-full bg-transparent text-lg font-bold outline-none" />
          <span className="text-texte-3">g</span>
        </label>
        <button type="submit" disabled={!ok} className="presse h-11 rounded-xl px-4 font-bold text-encre disabled:opacity-40" style={{ background: 'var(--color-z4)' }}>Valider</button>
      </form>
      <button type="button" onClick={() => valider(0)} className="mt-1.5 text-sm text-texte-2 underline">Je n’ai rien pris</button>
      <p className="mt-2 text-xs font-semibold text-texte-2">Ton ventre</p>
      <div className="mt-1 grid grid-cols-3 gap-1.5">
        {VENTRES.map(([v, nom, coul]) => (
          <button key={v} type="button" onClick={() => setVentre(v)} aria-pressed={ventre === v}
            className="presse min-h-11 rounded-xl border-[1.5px] px-1 text-sm font-bold"
            style={ventre === v ? { background: coul, borderColor: coul, color: '#000' } : { borderColor: coul, color: coul }}>{nom}</button>
        ))}
      </div>
    </div>
  )
}
