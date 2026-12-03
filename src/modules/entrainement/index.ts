import { lazy } from 'react'
import type { ModuleApp } from '../../app/modules'
import { IconeEntrainement } from '../../core/ui/icones'
// Chargés à la demande (3/12/2026) : l'appli Budget et l'accueil n'embarquent plus tout l'Entraînement
const EcranEntrainement = lazy(() => import('./EcranEntrainement').then((x) => ({ default: x.EcranEntrainement })))
const SectionReglagesEntrainement = lazy(() => import('./reglages/SectionReglages').then((x) => ({ default: x.SectionReglagesEntrainement })))

const ModeEmploiEntrainement = lazy(() => import('./ModeEmploi').then((x) => ({ default: x.ModeEmploi })))

/** Déclaration du module Entraînement auprès de l'appli. */
export const moduleEntrainement: ModuleApp = {
  id: 'entrainement',
  nom: 'Entraînement',
  description: 'Vélo, forme du jour',
  chemin: '/entrainement',
  couleur: 'var(--color-entrainement)',
  Icone: IconeEntrainement,
  Ecran: EcranEntrainement,
  SectionReglages: SectionReglagesEntrainement,
  // Mode d'emploi : en haut des Réglages, comme les autres modules (retiré de la barre du bas le 5/11/2026)
  ModeEmploi: ModeEmploiEntrainement,
}
