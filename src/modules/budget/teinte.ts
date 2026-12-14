/**
 * Couleur d'une catégorie (pastel, choisie par l'utilisateur) lisible dans les deux thèmes : telle quelle en sombre,
 * assombrie sur fond clair (variable --mix-teinte de src/index.css, audit du 14/12/2026).
 */
export const teinte = (couleur: string) => `color-mix(in srgb, ${couleur} var(--mix-teinte, 100%), #000)`
