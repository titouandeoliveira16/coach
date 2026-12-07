/** CP prise par défaut tant qu'aucune n'est réglée (affichage des watts d'une séance). */
export const CP_DEFAUT = 260

/** Séances déjà envoyées puis changées : mises à jour sur Zwift / la montre (Intervals) et le compteur iGPSPORT. */
export async function mettreAJourTousEnvois() {
  if (typeof window === 'undefined') return
  await import('../import/envoi').then((m) => m.mettreAJourEnvois()).catch(() => {})
  await import('../import/igpsport').then((m) => m.mettreAJourEnvoisIgpsport()).catch(() => {})
}
