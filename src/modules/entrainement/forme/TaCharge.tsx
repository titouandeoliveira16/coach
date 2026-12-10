import { lireFraicheur } from '../../../metrics/charge'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import type { Analyse } from '../analyse/donnees'

/**
 * Ta charge dans le détail du feu (10/12/2026, choix de Titouan) : en mots simples, pour info ; elle ne change jamais la
 * couleur du feu.
 */
export function TaCharge({ a }: { a: Analyse }) {
  const n = a.forme.length
  const p = a.forme[n - 1]
  if (!p || p.ctl < 1) return null
  if (a.amorcage) return (
    <p className="text-[13px] text-texte-3">🏋️ Ta charge d’entraînement s’affichera après quelques semaines de séances avec watts.<Aide titre="Charge" texte={AIDES.charge} /></p>
  )
  const fond = Math.round(p.ctl)
  const fatigue = Math.round(p.atl)
  const fraicheur = Math.round(p.ctl - p.atl)
  const avant = n > 28 ? a.forme[n - 29].ctl : undefined
  const evol = avant !== undefined ? Math.round(p.ctl - avant) : undefined
  const lecture = lireFraicheur(fraicheur)
  const hausse = a.ratioPic !== undefined && a.ratioPic > 1.3
  const tag = hausse ? { t: 'hausse brutale', c: 'var(--color-attention)' } : fraicheur < -20 ? { t: 'très chargé', c: 'var(--color-attention)' } : { t: 'bien dosée', c: 'var(--color-bon)' }
  // Curseur de la barre : de −30 (très chargé) à +20 (frais)
  const pos = Math.min(100, Math.max(0, ((fraicheur + 30) / 50) * 100))
  const ligne = 'flex items-baseline justify-between gap-3 border-t border-bordure py-1.5 text-[13px]'
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold">
        🏋️ Ta charge d’entraînement
        <span className="rounded-full px-2 py-0.5 text-[11px]" style={{ color: tag.c, background: `color-mix(in srgb, ${tag.c} 15%, transparent)` }}>{tag.t}</span>
        <Aide titre="Ta charge" texte={`${AIDES.charge} ${AIDES.chargeFeu}`} />
      </p>
      <p className="mt-1 text-[13px] leading-snug">Tu es <b>{lecture.mot}</b>. {lecture.phrase}</p>
      <div className="mt-1.5">
        <p className={ligne}><span className="text-texte-2">Ton fond, construit sur 6 semaines</span><span className="whitespace-nowrap"><b>{fond}</b>{evol !== undefined && evol !== 0 && <span className="ml-1 text-xs" style={{ color: evol > 0 ? 'var(--color-bon)' : 'var(--color-texte-3)' }}>{evol > 0 ? `↗ +${evol}` : `↘ ${evol}`} en 4 sem.</span>}</span></p>
        <p className={ligne}><span className="text-texte-2">Ce que pèsent tes 7 derniers jours</span><b>{fatigue}</b></p>
        {hausse && <p className={ligne}><span className="text-texte-2">Ta semaine par rapport à d’habitude</span><b style={{ color: 'var(--color-attention)' }}>{Math.round(a.ratioPic! * 100)} %</b></p>}
      </div>
      <div className="relative mt-2 flex h-2 gap-0.5">
        <span className="flex-[2] rounded-l-full" style={{ background: 'var(--color-attention)', opacity: 0.7 }} />
        <span className="flex-[2.5]" style={{ background: 'var(--color-bon)', opacity: 0.7 }} />
        <span className="flex-[1] rounded-r-full" style={{ background: 'var(--color-z2)', opacity: 0.7 }} />
        <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-texte" style={{ left: `${pos}%` }} />
      </div>
      <p className="mt-1 flex justify-between text-[11px] text-texte-3"><span>très chargé</span><span>équilibré</span><span>frais</span></p>
      <p className="mt-1 text-[11px] text-texte-3">Pour info : la charge ne change jamais la couleur du feu, c’est ton corps qui décide.</p>
    </div>
  )
}
