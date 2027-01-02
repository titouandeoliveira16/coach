/**
 * Disques à mettre de chaque côté de la barre (2/1/2027, demande de Titouan). Jeu de disques calibrés standard, couleurs
 * des disques de force (25 rouge, 20 bleu, 15 jaune, 10 vert, 5 blanc, 2,5 noir, 1,25 chromé).
 */
export const DISQUES = [
  { kg: 25, couleur: '#d7262e', haut: 1, large: 14 },
  { kg: 20, couleur: '#1f5fd1', haut: 1, large: 13 },
  { kg: 15, couleur: '#f2c12e', haut: 1, large: 12 },
  { kg: 10, couleur: '#2e9d48', haut: 1, large: 11 },
  { kg: 5, couleur: '#f4f4f4', haut: 0.7, large: 9 },
  { kg: 2.5, couleur: '#1c1c1c', haut: 0.58, large: 7 },
  { kg: 1.25, couleur: '#b9bdc4', haut: 0.48, large: 6 },
] as const

export type Disque = (typeof DISQUES)[number]

/** Disques d'un côté, du plus lourd au plus léger ; `reste` : ce qui ne se fait pas avec ce jeu (0 si tout va). */
export function disquesParCote(total: number, barre: number): { disques: Disque[]; reste: number } {
  let cote = Math.round(((total - barre) / 2) * 100) / 100
  const disques: Disque[] = []
  if (cote <= 0) return { disques, reste: 0 }
  for (const d of DISQUES) {
    while (cote >= d.kg - 1e-9) { disques.push(d); cote = Math.round((cote - d.kg) * 100) / 100 }
  }
  return { disques, reste: cote }
}
