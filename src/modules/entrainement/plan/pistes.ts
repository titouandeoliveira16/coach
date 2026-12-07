

/** Ce que change le conseil de Saison (13/11/2026) : un jour de vélo, des sorties plus longues ou plus de temps par semaine. */
export type Changement =
  | { levier: 'jour'; jour: number }
  | { levier: 'semaine'; minutes: number }
  | { levier: 'longue'; minutes: number }
  | { levier: 'heures' }
