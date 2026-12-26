/**
 * Efficacité aérobie standardisée (26/12/2026) : watts par battement sur la partie stable d'une sortie, de la 10e à
 * la 70e minute (avant : échauffement ; après : la dérive cardiaque fausse la comparaison), seulement les secondes
 * en endurance (puissance lissée sur 30 s entre 55 et 80 % de la CP). La relation puissance / FC est stable et
 * reproductible sur des efforts sous-maximaux standardisés (Lamberts 2011) : à FC égale, plus de watts = moteur aérobie
 * qui progresse ; une baisse nette = fatigue, chaleur ou manque d'eau.
 */
export const EFF_DEBUT = 600
export const EFF_FIN = 4200
export const EFF_MIN_SEC = 1200

export function efficaciteStable(w1Hz: number[], fc1Hz: number[], cpW?: number) {
  if (!cpW || !w1Hz.length || fc1Hz.length < w1Hz.length * 0.9) return undefined
  let somme30 = 0
  let sw = 0
  let sf = 0
  let n = 0
  const fin = Math.min(EFF_FIN, w1Hz.length)
  for (let i = 0; i < fin; i++) {
    somme30 += w1Hz[i] - (i >= 30 ? w1Hz[i - 30] : 0)
    if (i < EFF_DEBUT) continue
    const w = somme30 / 30
    const fc = fc1Hz[i]
    if (w >= 0.55 * cpW && w <= 0.8 * cpW && fc > 60) { sw += w1Hz[i]; sf += fc; n++ }
  }
  if (n < EFF_MIN_SEC) return undefined
  return { w: Math.round(sw / n), fc: Math.round(sf / n), ef: Math.round((sw / sf) * 1000) / 1000, sec: n }
}

/** Moyenne par semaine (lundi → valeur), pour la courbe de Progrès. */
export function efficaciteParSemaine(points: { lundi: string; ef: number }[]) {
  const m = new Map<string, number[]>()
  for (const p of points) m.set(p.lundi, [...(m.get(p.lundi) ?? []), p.ef])
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([lundi, v]) => ({ lundi, ef: v.reduce((a, b) => a + b, 0) / v.length, n: v.length }))
}
