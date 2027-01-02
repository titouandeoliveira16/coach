import { formatNombre } from '../../../core/format'
import { disquesParCote, DISQUES, DISQUES_HALTERE } from './disques'

/** La barre (ou un haltère, la moitié de sa poignée) vue de face, un côté : les disques à glisser, dans l'ordre, et leur poids en clair. */
export function Disques({ total, barre, titre, haltere, possedes }: { total: number; barre: number; titre: string; haltere?: boolean; possedes?: number[] }) {
  const jeu = haltere ? DISQUES_HALTERE.filter((d) => !possedes?.length || possedes.includes(d.kg)) : DISQUES
  const { disques, reste } = disquesParCote(total, barre, jeu)
  const H = 58
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
      <svg width={30 + disques.reduce((t, d) => t + d.large + 1.5, 0) + 14} height={H} aria-hidden className="shrink-0">
        {/* manchon de la barre */}
        <rect x={0} y={H / 2 - 3} width={30 + disques.reduce((t, d) => t + d.large + 1.5, 0) + 14} height={6} rx={2} fill="#9aa0a8" />
        <rect x={22} y={H / 2 - 7} width={5} height={14} rx={1} fill="#7d838c" />
        {disques.reduce<{ x: number; el: React.ReactNode[] }>((a, d, i) => {
          const h = H * d.haut
          a.el.push(<rect key={i} x={a.x} y={(H - h) / 2} width={d.large} height={h} rx={2} fill={d.couleur} stroke="rgba(127,127,127,.55)" strokeWidth={0.8} />)
          return { x: a.x + d.large + 1.5, el: a.el }
        }, { x: 29, el: [] }).el}
      </svg>
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-texte-2">
        <span className="block">{titre} · <b className="text-texte">{formatNombre(total, 2)} kg</b>{haltere ? ' par haltère' : ''}</span>
        <span className="block">
          {disques.length
            ? <>De chaque côté : <b className="text-texte">{disques.map((d) => formatNombre(d.kg, 2)).join(' + ')}</b></>
            : haltere ? 'Poignée seule' : 'Barre seule'}
          {reste > 0 ? ` (+${formatNombre(reste, 2)} kg impossible)` : ''}
        </span>
      </span>
    </div>
  )
}
