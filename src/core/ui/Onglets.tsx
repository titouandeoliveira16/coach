import { Fragment, type ComponentType, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

export interface Onglet {
  libelle: string
  /** Chemin complet de l'onglet */
  vers: string
  Icone?: ComponentType<{ className?: string; strokeWidth?: number }>
  /** Pastille rouge sur l'icône (messages pas lus) */
  pastille?: number
}

/** Onglet affiché (pour le titre de l'en-tête). */
export function useOngletActif(onglets: Onglet[]) {
  const { pathname } = useLocation()
  return onglets.find((o) => pathname === o.vers || pathname.startsWith(`${o.vers}/`))
}

/**
 * Barre d'onglets du module, seule barre en bas de l'écran (rapport designer du 3/12/2026 : avant, les onglets
 * flottaient au-dessus d'une 2e barre Accueil · module · Réglages ; l'accueil et les réglages sont maintenant en haut).
 * Le glissement entre les pages est géré par le Pager (core/ui/Pager.tsx).
 */
/** `action` : bouton posé au milieu de la barre (le « + » du Budget, 3/12/2026 : flottant, il cachait des montants). */
export function Onglets({ onglets, action }: { onglets: Onglet[]; action?: ReactNode }) {
  const actif = useOngletActif(onglets)
  return (
    <nav data-barre-bas data-onglets data-visite="onglets" className="pb-barre fixed inset-x-0 bottom-0 z-20 border-t border-bordure bg-fond">
      <ul className="mx-auto flex max-w-lg">
        {onglets.map((o, i) => {
          const estActif = o === actif
          return (
            <Fragment key={o.vers}>
            {action && i === Math.ceil(onglets.length / 2) && <li className="flex w-16 shrink-0 items-start justify-center pt-1.5">{action}</li>}
            <li className="flex-1">
              <NavLink to={o.vers} end aria-current={estActif ? 'page' : undefined}
                className={`presse flex flex-col items-center gap-1 pt-2 pb-1 text-[11px] font-semibold transition-colors ${estActif ? 'text-accent' : 'text-texte-3'}`}>
                {o.Icone && (
                  <span className={`relative flex h-7 w-14 items-center justify-center rounded-full transition-colors ${estActif ? 'bg-accent/15' : ''}`}>
                    <o.Icone className="h-[22px] w-[22px]" strokeWidth={estActif ? 2.3 : 1.9} />
                    {!!o.pastille && <span aria-label={`${o.pastille} non lu${o.pastille > 1 ? 's' : ''}`} className="absolute -top-1 left-[34px] min-w-[18px] rounded-full bg-mauvais px-1 text-center text-[11px] leading-[18px] font-bold text-white">{o.pastille > 9 ? '9+' : o.pastille}</span>}
                  </span>
                )}
                {o.libelle}
              </NavLink>
            </li>
            </Fragment>
          )
        })}
      </ul>
    </nav>
  )
}
