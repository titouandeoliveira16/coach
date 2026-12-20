/**
 * Appareils du coureur (16/11/2026) : le questionnaire demande avec quoi il enregistre ses sorties, l'appli lui dit quoi
 * relier dans Intervals.icu et nomme les boutons d'envoi d'après son matériel. Intervals.icu envoie les séances prévues
 * à Garmin, COROS, Suunto, Wahoo, Zwift et MyWhoosh (pas à Polar) ; iGPSPORT passe par le lien de Cycle.
 */
export const APPAREILS = ['Garmin', 'COROS', 'Wahoo', 'Suunto', 'Polar', 'iGPSPORT', 'Bryton', 'Zwift', 'MyWhoosh'] as const
type Appareil = (typeof APPAREILS)[number]

const ENVOI_MONTRE: Partial<Record<Appareil, string>> = { Garmin: 'Envoyer à Garmin', COROS: 'Envoyer à ma COROS', Wahoo: 'Envoyer à mon Wahoo', Suunto: 'Envoyer à ma Suunto' }

/** Libellé du bouton « montre / compteur » (calendrier Intervals) ; undefined : aucun de ses appareils ne reçoit les séances. */
export function libelleEnvoiMontre(appareils?: string[]) {
  if (!appareils?.length) return 'Envoyer à Garmin'
  const a = appareils.find((x) => x in ENVOI_MONTRE) as Appareil | undefined
  return a ? ENVOI_MONTRE[a] : undefined
}
/** Applis de home trainer qui reçoivent les séances par Intervals.icu (MyWhoosh ajouté le 20/12/2026). */
const APPLIS_INTERIEUR = ['Zwift', 'MyWhoosh']
/**
 * Nom de ton appli de home trainer pour les boutons d'envoi (« Zwift », « MyWhoosh », « Zwift et MyWhoosh ») ;
 * Zwift si tes appareils ne sont pas encore connus ; undefined si tu n'en as coché aucune.
 */
export function appliInterieur(appareils?: string[]) {
  if (!appareils?.length) return 'Zwift'
  const a = APPLIS_INTERIEUR.filter((x) => appareils.includes(x))
  return a.length ? a.join(' et ') : undefined
}
/** Bouton d'envoi au home trainer : seulement si tu as coché Zwift ou MyWhoosh (ou si tes appareils ne sont pas connus). */
export const avecZwift = (appareils?: string[]) => !!appliInterieur(appareils)

/** Ce qu'il faut relier dans Intervals.icu (Settings → Connections), selon tes appareils. */
export function conseilsConnexions(appareils?: string[]): string[] {
  if (!appareils?.length) return ['Touche « Connect » à côté de chacun de tes appareils : Garmin Connect, COROS, Wahoo, Polar, Suunto, Zwift ou MyWhoosh, et accepte le partage.']
  const lignes: string[] = []
  const intervals = appareils.filter((a) => ['Garmin', 'COROS', 'Wahoo', 'Suunto', 'Polar', 'Zwift', 'MyWhoosh'].includes(a))
  if (intervals.length) lignes.push(`Touche « Connect » à côté de ${intervals.map((a) => (a === 'Garmin' ? 'Garmin Connect' : a)).join(', ')}, et accepte le partage.`)
  const envoi = intervals.filter((a) => a !== 'Polar')
  if (envoi.length) lignes.push(`Pour recevoir tes séances sur ${envoi.join(', ')} : dans la même fenêtre, coche « Upload planned workouts ».`)
  if (appareils.includes('MyWhoosh')) lignes.push('MyWhoosh : Intervals lui envoie les séances des 7 prochains jours ; elles apparaissent dans les entraînements de MyWhoosh. Tes sorties MyWhoosh remontent aussi toutes seules.')
  if (appareils.includes('Polar')) lignes.push('Polar : tes sorties remontent, mais Polar n’accepte pas les séances envoyées par d’autres applis.')
  if (appareils.includes('iGPSPORT')) lignes.push('iGPSPORT : il n’a pas de lien avec Intervals. Une fois Intervals relié, relie-le dans Entraînement → Réglages → Compteur iGPSPORT : tes sorties (historique compris) remonteront toutes seules, et tu pourras envoyer tes séances sur le compteur.')
  if (appareils.includes('Bryton')) lignes.push('Bryton : pas encore de lien automatique. En attendant, exporte le fichier .fit de ta sortie et importe-le dans l’appli (+ → Importer un .FIT) ; dis-le à ton entraîneur, le lien peut être ajouté.')
  const enregistreurs = appareils.filter((a) => !APPLIS_INTERIEUR.includes(a))
  if (enregistreurs.length >= 2) lignes.push(`Tu as ${enregistreurs.join(' et ')} : pour une même sortie, un seul des deux enregistre (sinon l’appli doit fusionner les deux).`)
  return lignes
}
