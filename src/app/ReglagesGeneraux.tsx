import { APPLI_BUDGET } from './appli'
import { ReglageVerrou } from './Verrou'
import { Repliable } from '../core/ui/Repliable'
import { Carte } from '../core/ui/Carte'
import { SectionCompte } from './SectionCompte'
import { SectionImport } from './SectionImport'
import { SectionRappels } from './SectionRappels'
import { SectionErreurs } from './SectionErreurs'
import { useNavigate } from 'react-router-dom'
import { useVisite } from '../modules/entrainement/forme/VisiteGuidee'
import { useReglage } from '../core/reglages'
import type { ReglageCompte } from '../core/inscription'
import { resumeVitesse, type MesureVitesse } from '../core/vitesse'

/** Vrai si l'appli est lancée depuis l'écran d'accueil (et non dans Safari). */
function estInstallee() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // Propriété spécifique à Safari sur iPhone
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * Réglages communs à toute l'appli : compte, notifications, import, état. Depuis le 3/12/2026, ils sont en bas de
 * l'écran Réglages de chaque module (un seul écran Réglages, groupe « L'appli »).
 */
export function SectionsAppli() {
  const installee = estInstallee()
  const [compte] = useReglage<ReglageCompte>('compte', {})
  const [mesures] = useReglage<MesureVitesse[]>('vitesse', [])
  const vitesse = resumeVitesse(mesures)
  const [, modifierVisite] = useVisite()
  const naviguer = useNavigate()
  return (
    <>
      <div className="space-y-3">
        <SectionCompte />
        <SectionRappels />
        {APPLI_BUDGET && <ReglageVerrou />}
        {/* Le reste replié (audit visuel du 22/12/2026 : l'écran était long) */}
        <Repliable titre="Plus" libelle="Voir" resume={`Version ${__VERSION__.replace(/\.0$/, '')}${!compte.invite && !APPLI_BUDGET ? ' · importer un fichier · visite guidée' : ''}`}>
          <div className="space-y-3">
            {!compte.invite && !APPLI_BUDGET && <SectionErreurs />}
            {/* Import de fichiers préparés : propre au compte de Titouan */}
            {!compte.invite && !APPLI_BUDGET && <SectionImport />}
            <Carte titre="État de l'appli">
              <Ligne libelle="Installée sur l'écran d'accueil" valeur={installee ? 'Oui ✓' : 'Non'} ok={installee} />
              <Ligne libelle="Version" valeur={__VERSION__.replace(/\.0$/, '')} />
              {vitesse && <Ligne libelle={`Ouverture (${vitesse.n} dernières)`} valeur={`${(vitesse.mediane / 1000).toFixed(1).replace('.', ',')} s · la plus lente ${(vitesse.pire / 1000).toFixed(1).replace('.', ',')} s`} />}
              {!installee && (
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-texte-2">
                  <li>Ouvre cette page dans Safari</li>
                  <li>Touche le bouton Partager (carré avec une flèche)</li>
                  <li>Choisis « Sur l'écran d'accueil »</li>
                </ol>
              )}
            </Carte>
            {!APPLI_BUDGET && <button type="button" className="presse w-full rounded-[14px] bg-surface-2 p-4 text-left font-semibold"
              onClick={async () => { await modifierVisite({ faite: false }); naviguer('/entrainement/aujourdhui') }}>
              Revoir la visite guidée
            </button>}
          </div>
        </Repliable>
      </div>
    </>
  )
}

function Ligne({ libelle, valeur, ok }: { libelle: string; valeur: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-texte-2">{libelle}</span>
      <span className={ok ? 'font-semibold text-nutrition' : 'font-semibold'}>{valeur}</span>
    </div>
  )
}
