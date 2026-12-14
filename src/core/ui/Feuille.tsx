import { useRef, type ReactNode } from 'react'
import { useBloquerFond } from './bloquerFond'
import { createPortal } from 'react-dom'

/** Feuille qui monte du bas de l'écran (formulaires courts, choix d'action). Posée sur la page elle-même
 *  (portail) : ouverte depuis une zone fixe (Aujourd'hui), elle passerait sinon sous la barre du bas.
 *  Se ferme d'un glissement vers le bas (3/12/2026), depuis le haut de la feuille, ou en touchant le fond. */
export function Feuille({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  // Tant que la feuille est ouverte, la page derrière ne défile plus
  useBloquerFond()
  const feuille = useRef<HTMLDivElement>(null)
  const depart = useRef<number | undefined>(undefined)
  const decalage = useRef(0)
  const poser = (dy: number, anime: boolean) => {
    const f = feuille.current
    if (!f) return
    f.style.transition = anime ? 'transform .2s ease-out' : 'none'
    f.style.transform = dy > 0 ? `translateY(${dy}px)` : ''
  }
  return createPortal(
    <div className="fixed inset-0 z-40 flex touch-none items-end bg-black/60" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label={titre} className="feuille pb-sur max-h-[90dvh] w-full touch-pan-y overflow-y-auto overscroll-contain rounded-t-3xl border-t border-bordure bg-surface p-5 pt-2.5" onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => { depart.current = (feuille.current?.scrollTop ?? 0) <= 0 ? e.touches[0].clientY : undefined; decalage.current = 0 }}
        onTouchMove={(e) => { if (depart.current === undefined) return; decalage.current = Math.max(0, e.touches[0].clientY - depart.current); poser(decalage.current, false) }}
        onTouchEnd={() => { if (depart.current === undefined) return; depart.current = undefined; if (decalage.current > 90) onFermer(); else poser(0, true) }}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-texte-3/50" aria-hidden />
        <div className="mb-3 flex items-center justify-between">
          <p className="text-lg font-bold">{titre}</p>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-2xl text-texte-3">×</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
