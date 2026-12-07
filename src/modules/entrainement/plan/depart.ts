

/** Réglage « historique-kj » : kJ de vélo par semaine (lundi) sur 6 mois, importés une fois d'Intervals. */
export interface HistoriqueKj {
  semaines: Record<string, number>
  le: string
  /** 2 : sorties en double retirées (12/11/2026) */
  version?: number
  /** Dernière lecture (ISO) : relu au plus une fois par heure */
  lu?: string
  viaStrava?: number
  /** Premier import ; relu une fois par jour pendant 30 jours tant que des sorties viennent de Strava (absentes) */
  debut?: string
  /** Relecture qui a trouvé nettement plus de kJ (sorties Garmin reliées à Intervals) : plus de relecture */
  complet?: boolean
}
