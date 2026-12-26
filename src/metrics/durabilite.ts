import { meilleurePuissance } from './puissance'

/**
 * Durabilité (26/12/2026, demande de Titouan) : tes meilleurs 5′ et 20′ après un travail déjà fait (kJ par kg),
 * comparés à tes meilleurs « frais ». Mesure classique des études de terrain (Leo 2022, Spragg 2023 ; chez des amateurs,
 * ceux qui perdent le moins gagnent : étude de 2025). Sur le terrain, chacun roule comme il veut : le chiffre ne dit
 * quelque chose que si tu as fait un vrai effort tard dans une sortie ; et l'intensité déjà faite compte plus que les
 * kJ seuls (revue de 2025) : on lit une tendance sur des semaines, pas une sortie.
 */
export const SEUILS_KJ_KG = [10, 20, 30] as const
export const DUREES_DURABILITE = [300, 1200] as const

/** Meilleures puissances (W) sur 5′ et 20′ après chaque seuil de kJ/kg, sur un signal à 1 Hz sans pauses. */
export function effortsApresTravail(w1Hz: number[], poidsKg?: number): Record<string, Record<string, number>> | undefined {
  if (!poidsKg || poidsKg < 30 || !w1Hz.length) return undefined
  const res: Record<string, Record<string, number>> = {}
  let joules = 0
  let i = 0
  for (const seuil of SEUILS_KJ_KG) {
    const cible = seuil * poidsKg * 1000
    while (i < w1Hz.length && joules < cible) joules += w1Hz[i++]
    if (joules < cible) break
    const reste = w1Hz.slice(i)
    const m: Record<string, number> = {}
    for (const d of DUREES_DURABILITE) {
      const w = meilleurePuissance(reste, d)
      if (w) m[d] = Math.round(w)
    }
    if (Object.keys(m).length) res[seuil] = m
  }
  return Object.keys(res).length ? res : undefined
}

export interface LigneDurabilite { seuil: number; duree: number; frais: number; apres: number; pct: number; date: string }

/**
 * Indice de durabilité sur une période : pour chaque seuil et chaque durée, ton meilleur effort après ce travail en %
 * de ton meilleur effort de la période. Seulement si l'effort d'après vaut au moins 80 % du frais (sinon ce n'était
 * pas un vrai effort : une Z2 en fin de sortie ne dit rien de ta durabilité).
 */
export function indiceDurabilite(seances: { date: string; meilleurs?: Record<string, number>; apresTravail?: Record<string, Record<string, number>> }[]) {
  const lignes: LigneDurabilite[] = []
  for (const duree of DUREES_DURABILITE) {
    const frais = Math.max(0, ...seances.map((s) => s.meilleurs?.[duree] ?? 0))
    if (!frais) continue
    for (const seuil of SEUILS_KJ_KG) {
      let meilleur: { w: number; date: string } | undefined
      for (const s of seances) {
        const w = s.apresTravail?.[seuil]?.[duree]
        if (w && (!meilleur || w > meilleur.w)) meilleur = { w, date: s.date }
      }
      // Un effort fait tard est aussi un effort de la période : le frais ne peut pas être plus bas
      if (meilleur && meilleur.w >= 0.8 * frais) lignes.push({ seuil, duree, frais: Math.max(frais, meilleur.w), apres: meilleur.w, pct: (meilleur.w / Math.max(frais, meilleur.w)) * 100, date: meilleur.date })
    }
  }
  return lignes
}
