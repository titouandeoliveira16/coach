import type { ReactNode } from 'react'

/** Titre de page, collé en haut et sous l'encoche de l'iPhone. */
export function EnTete({ titre, aDroite, children }: { titre: string; aDroite?: ReactNode; children?: ReactNode }) {
  return (
    <header data-entete className="pt-sur entete-lueur sticky top-0 z-10 px-4 pb-2">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h1 className="titre-ecran min-w-0 truncate text-[23px]" style={{ fontStretch: "112%" }}>{titre}</h1>
        {aDroite && <span className="shrink-0 whitespace-nowrap text-sm text-texte-2">{aDroite}</span>}
      </div>
      {children}
    </header>
  )
}
