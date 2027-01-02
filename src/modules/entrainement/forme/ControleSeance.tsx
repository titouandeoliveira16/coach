import { Check, X } from 'lucide-react'
import { MAX_AU_DESSUS_SEUIL1, type Controle, type LigneControle } from '../../../metrics/controle'
import type { Seance } from '../types'

/**
 * « Tes watts » (7/12/2026 ; tableau de la maquette C le 16/12/2026) : une ligne par bloc, colonnes alignées
 * nom · jauge · plage · W · bpm · coche. La jauge : la bande est la plage du bloc, le point ce que tu as tenu.
 * Le comment des moyennes (tours, fichier recalé, arrêts) est dans le « ? » du contrôle (AIDES.controleSeance).
 */
export function ControleSeance({ s }: { s: Seance & { controle: Controle } }) {
  const c = s.controle
  // Cœur de chaque bloc (11/12/2026 sur la Z2 et le 1er seuil ; 26/12/2026 sur tous les blocs, « Bloc 1 » compris,
  // demande de Titouan), sauf les efforts à fond
  const bpm = (l: LigneControle) => (!l.aFond && l.fc ? l.fc : undefined)
  const avecBpm = c.lignes.some((l) => bpm(l))
  const avecPlage = c.lignes.some((l) => !l.aFond)
  const colonnes = `fit-content(5.25rem) minmax(2.5rem,1fr) ${avecPlage ? '3.5rem ' : ''}2.75rem ${avecBpm ? '2.5rem ' : ''}1rem`
  return (
    <div>
      <div className="grid items-center gap-x-2 tabular-nums" style={{ gridTemplateColumns: colonnes }}>
        {avecPlage && (
          <>
            <span className="col-span-2" />
            <span className="pb-1 text-right text-[11px] text-texte-3">plage</span>
            <span className="pb-1 text-right text-[11px] text-texte-3">W</span>
            {avecBpm && <span className="pb-1 text-right text-[11px] text-texte-3">bpm</span>}
            <span />
          </>
        )}
        {c.lignes.map((l, i) => <Ligne key={i} l={l} plage={avecPlage} bpm={avecBpm ? bpm(l) ?? null : undefined} />)}
      </div>
      {(c.auDessusSeuil1 ?? 0) >= MAX_AU_DESSUS_SEUIL1 && (
        <p className="pt-1 text-sm text-attention">Au-dessus du 1er seuil : {Math.round(c.auDessusSeuil1! / 60)} min (5 au maximum)</p>
      )}
    </div>
  )
}

/** `bpm` : undefined = pas de colonne, null = colonne vide pour cette ligne. */
function Ligne({ l, plage, bpm }: { l: LigneControle; plage: boolean; bpm?: number | null }) {
  const couleur = l.verdict === 'ok' || l.tenu ? 'var(--color-bon)' : 'var(--color-attention)'
  const nom = <span className="py-1.5 text-sm leading-tight text-texte-2">{l.libelle}</span>
  const colBpm = bpm !== undefined && <span className="text-right text-sm text-texte-2">{bpm ?? ''}</span>
  if (l.aFond) {
    return (
      <>
        {nom}
        <span className={`${plage ? 'col-span-2 ' : ''}text-right text-xs text-texte-3`}>{l.valeurs ? 'moyenne à fond' : 'à fond'}</span>
        <b className="text-right text-[15px] font-semibold">{l.w}</b>
        {colBpm}
        <Check className="h-4 w-4 text-bon" strokeWidth={3} aria-label="fait" />
      </>
    )
  }
  // Échelle de la jauge : la plage au milieu, avec de la marge des deux côtés (et le point toujours dedans)
  const ecart = Math.max(l.wMax - l.wMin, 10)
  const bas = Math.min(l.wMin, l.w) - ecart * 0.8
  const haut = Math.max(l.wMax, l.w) + ecart * 0.8
  const pos = (w: number) => ((w - bas) / (haut - bas)) * 100
  return (
    <>
      {nom}
      <span className="relative h-1 rounded-full bg-piste" aria-hidden>
        <span className="absolute -inset-y-px rounded-full" style={{ left: `${pos(l.wMin)}%`, right: `${100 - pos(l.wMax)}%`, background: 'color-mix(in srgb, var(--color-bon) 40%, transparent)' }} />
        <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${pos(l.w)}%`, background: couleur, boxShadow: '0 0 0 2px var(--color-surface)' }} />
      </span>
      <span className="whitespace-nowrap text-right text-xs text-texte-3">{l.wMin}-{l.wMax}</span>
      <b className="text-right text-[15px] font-semibold" style={l.tenu ? undefined : { color: couleur }}>{l.w}</b>
      {colBpm}
      {/* Coche verte si le bloc est tenu, croix sinon (9/12/2026, demande de Titouan) */}
      {l.tenu ? <Check className="h-4 w-4 text-bon" strokeWidth={3} aria-label="tenu" /> : <X className="h-4 w-4 text-attention" strokeWidth={3} aria-label="pas tenu" />}
    </>
  )
}
