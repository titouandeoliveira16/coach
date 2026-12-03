import { Link } from 'react-router-dom'
import { IconeAccueil, IconeReglages } from '../core/ui/icones'
import { useReglage } from '../core/reglages'
import type { ReglageCompte } from '../core/inscription'
import { APPLI_BUDGET } from './appli'

/**
 * Accueil et réglages, en haut à droite de chaque module (3/12/2026, une seule barre en bas). Pas d'accueil pour un
 * compte invité (un seul module) ni dans l'appli Budget (elle n'a que le Budget).
 */
export function BoutonsHaut({ chemin, date }: { chemin: string; date?: string }) {
  const [compte] = useReglage<ReglageCompte>('compte', {})
  const bouton = 'presse flex h-10 w-10 items-center justify-center rounded-full text-texte-2'
  return (
    <span className="flex items-center gap-0.5">
      {date && <span className="mr-1.5 text-sm text-texte-2">{date}</span>}
      {!compte.invite && !APPLI_BUDGET && <Link to="/" aria-label="Accueil" className={bouton}><IconeAccueil className="h-[22px] w-[22px]" /></Link>}
      <Link to={`${chemin}/reglages`} aria-label="Réglages" data-visite="barre-reglages" className={bouton}><IconeReglages className="h-[22px] w-[22px]" /></Link>
    </span>
  )
}
