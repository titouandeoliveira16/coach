import { Check, X } from 'lucide-react'
import { MAX_AU_DESSUS_SEUIL1, type Controle, type LigneControle } from '../../../metrics/controle'
import type { Seance } from '../types'

/**
 * « Tes watts » (7/12/2026) : chaque bloc sur une petite barre, la zone verte est sa plage, le point ce que tu as tenu.
 * Le comment des moyennes (tours, fichier recalé, arrêts) est dans le « ? » du contrôle (AIDES.controleSeance).
 */
export function ControleSeance({ s }: { s: Seance & { controle: Controle } }) {
  const c = s.controle
  return (
    <ul className="space-y-1">
      {c.lignes.map((l, i) => <Ligne key={i} l={l} />)}
      {(c.auDessusSeuil1 ?? 0) >= MAX_AU_DESSUS_SEUIL1 && (
        <li className="pt-1 text-sm text-attention">Au-dessus du 1er seuil : {Math.round(c.auDessusSeuil1! / 60)} min (5 max)</li>
      )}
    </ul>
  )
}

function Ligne({ l }: { l: LigneControle }) {
  const couleur = l.verdict === 'ok' || l.tenu ? 'var(--color-bon)' : 'var(--color-attention)'
  if (l.aFond) {
    return (
      <li className="flex items-baseline justify-between gap-3 py-1 text-sm">
        <span className="text-texte-2">{l.libelle}</span>
        <span className="flex items-center gap-3 whitespace-nowrap tabular-nums"><span><b className="text-[15px]">{l.w} W</b> <span className="text-xs text-texte-3">{l.valeurs ? 'moyenne à fond' : 'à fond'}</span></span><Check className="h-4 w-4 text-bon" strokeWidth={3} aria-label="fait" /></span>
      </li>
    )
  }
  // Échelle de la barre : la plage au milieu, avec de la marge des deux côtés (et le point toujours dedans)
  const ecart = Math.max(l.wMax - l.wMin, 10)
  const bas = Math.min(l.wMin, l.w) - ecart * 0.8
  const haut = Math.max(l.wMax, l.w) + ecart * 0.8
  const pos = (w: number) => ((w - bas) / (haut - bas)) * 100
  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto_1rem] items-center gap-3 py-1">
      <span className="truncate text-sm text-texte-2">{l.libelle}</span>
      <span className="relative h-1.5 rounded-full bg-piste" aria-hidden>
        <span className="absolute inset-y-0 rounded-full" style={{ left: `${pos(l.wMin)}%`, right: `${100 - pos(l.wMax)}%`, background: 'color-mix(in srgb, var(--color-bon) 35%, transparent)' }} />
        <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${pos(l.w)}%`, background: couleur, boxShadow: '0 0 0 2px var(--color-surface)' }} />
      </span>
      <span className="whitespace-nowrap text-right tabular-nums">
        <b className="text-[15px]" style={l.tenu ? undefined : { color: couleur }}>{l.w} W</b>
        {/* Cœur du bloc sur la Z2 et le 1er seuil (11/12/2026, demande de Titouan) : là où il dit si ça dérive */}
        {l.fc && /^(Z2|1er seuil)/.test(l.libelle) && <span className="text-sm text-texte-2"> · {l.fc} bpm</span>}
        {l.tenu && l.verdict === 'bas'
          ? <span className="ml-1 text-xs text-attention">{l.wMin - l.w} W sous</span>
          : <span className="ml-1 text-xs text-texte-3">{l.wMin}-{l.wMax}</span>}
      </span>
      {/* Coche verte si le bloc est tenu, croix sinon (9/12/2026, demande de Titouan) */}
      {l.tenu ? <Check className="h-4 w-4 text-bon" strokeWidth={3} aria-label="tenu" /> : <X className="h-4 w-4 text-attention" strokeWidth={3} aria-label="pas tenu" />}
    </li>
  )
}
