import { Link } from 'react-router-dom'
import { IconeReglages } from '../core/ui/icones'

/**
 * En haut à droite de chaque module : la date (onglet Aujourd'hui) et les réglages. Plus de bouton Accueil depuis le
 * 3/12/2026 : Cycle n'a que l'Entraînement, l'appli Budget que le Budget.
 */
export function BoutonsHaut({ chemin, date }: { chemin: string; date?: string }) {
  return (
    <span className="flex items-center gap-0.5">
      {date && <span className="mr-1.5 text-sm text-texte-2">{date}</span>}
      <Link to={`${chemin}/reglages`} aria-label="Réglages" data-visite="barre-reglages" className="presse flex h-10 w-10 items-center justify-center rounded-full text-texte-2"><IconeReglages className="h-[22px] w-[22px]" /></Link>
    </span>
  )
}
