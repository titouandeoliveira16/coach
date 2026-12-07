import { db } from '../../../core/db'
import { decalerJour } from '../../../core/dates'
import { enregistrer } from '../../../core/stockage'

/**
 * Imprévus : le vélo est en panne (matériel) pour quelques jours.
 * Les séances vélo de ces jours-là sont annulées (l'intensité est déplacée après la réparation si possible) ;
 * on ne rattrape pas les séances perdues (vélo seul depuis 11/2026 : plus de footing à rallonger).
 * Prudence (reprise de la course) : au plus +15 min, +25 % de la séance, et seulement en endurance fondamentale.
 */
interface Panne {
  du: string
  au: string
}

const CLE = 'pannes-velo'
const lirePannes = async () => ((await db.reglages.get(CLE))?.valeur as Panne[] | undefined) ?? []

/** Jours où le vélo est indisponible. */
export async function joursPanneVelo() {
  const jours = new Set<string>()
  for (const p of await lirePannes()) for (let d = p.du; d <= p.au; d = decalerJour(d, 1)) jours.add(d)
  return jours
}

/** Le feu n'est plus rouge (ou « je maintiens ») : la séance reportée revient au jour prévu. */
export async function annulerReport(jour: string) {
  for (const p of await db.prevues.toArray())
    if (p.reporteeDu === jour && (p.statut === 'prevue' || p.statut === 'reportee'))
      await enregistrer(db.prevues, { ...p, date: jour, statut: 'prevue', reporteeDu: undefined, raison: undefined })
}

/** Jours d'affilée « malade » à partir desquels on reprend en douceur. */
const JOURS_MALADE_MIN = 3
/** Jours de reprise sans intensité après la maladie. */
export const JOURS_REPRISE = 3

/**
 * Reprise après au moins 3 jours malade : les 3 jours suivants, pas d'intensité et Z2 courte (45 min max).
 * Renvoie le numéro du jour de reprise (1 à 3), ou null.
 */
export async function repriseApresMaladie(jour: string): Promise<number | null> {
  const arret = (r?: string) => r === 'Malade' || r === 'Douleur / blessure'
  if (arret((await db.indispos.get(jour))?.raison)) return null
  for (let n = 1; n <= JOURS_REPRISE; n++) {
    const d = decalerJour(jour, -n)
    const raison = (await db.indispos.get(d))?.raison
    if (!arret(raison)) continue
    // Douleur (audit du 18/11/2026, relu : choix d'entraîneur) : reprise en douceur dès un jour de douleur
    if (raison === 'Douleur / blessure') return n
    // Dernier jour malade trouvé : la maladie a-t-elle duré au moins 3 jours ?
    let duree = 0
    while ((await db.indispos.get(decalerJour(d, -duree)))?.raison === 'Malade') duree++
    return duree >= JOURS_MALADE_MIN ? n : null
  }
  return null
}
