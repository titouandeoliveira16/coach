import { ChevronRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { IconeAide } from '../core/ui/icones'
import { EnTete } from '../core/ui/EnTete'
import type { ModuleApp } from './modules'
import { SectionsAppli } from './ReglagesGeneraux'
import { Groupe } from '../core/ui/Groupe'


/**
 * Un seul écran Réglages par module (rapport designer du 3/12/2026) : ce qui concerne le module (groupes posés par
 * sa section), puis « L'appli » (compte, notifications, import, état). Avant, le compte était sur un 2e écran.
 */
export function Reglages({ module }: { module: ModuleApp }) {
  return (
    <>
      <EnTete titre="Réglages" aDroite={<Link to={module.chemin} className="inline-block py-2 pl-4 text-base text-texte">‹ Retour</Link>} />
      <div className="space-y-3 px-4" style={{ '--accent': module.couleur, '--color-accent': module.couleur } as CSSProperties}>
        {/* Mode d'emploi : ici plutôt que dans la barre du bas (place gardée pour ce qui sert tous les jours) */}
        {module.ModeEmploi && (
          <Link to={`${module.chemin}/aide`} className="presse flex items-center gap-3 rounded-[14px] bg-surface p-4">
            <span className="shrink-0" style={{ color: module.couleur }}><IconeAide className="h-5 w-5" /></span>
            <span className="flex-1 font-semibold">Mode d'emploi</span>
            <ChevronRight className="h-5 w-5 text-texte-3" strokeWidth={1.8} />
          </Link>
        )}
        {module.SectionReglages && <module.SectionReglages />}
        <Groupe titre="L'appli" />
        <SectionsAppli />
      </div>
    </>
  )
}
