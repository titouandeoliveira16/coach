/** Calculs du module Entraînement (fonctions pures, sans affichage). */

/** Un effort maximal du test CP : sa durée et la puissance moyenne tenue. */
interface EffortTest {
  dureeSec: number
  puissanceW: number
}

/**
 * Modèle de puissance critique à 2 paramètres (Monod & Scherrer, Moritani) :
 * le travail total W = P × t suit une droite W = CP × t + W′.
 * Une régression linéaire sur les efforts du test donne :
 *  - la pente = CP (W)
 *  - l'ordonnée à l'origine = W′ (J)
 *  - R² : qualité de l'ajustement (proche de 1 = test cohérent)
 * Il faut au moins 2 efforts de durées différentes.
 */
export function calculerCP(efforts: EffortTest[]) {
  if (efforts.length < 2) return undefined
  const x = efforts.map((e) => e.dureeSec)
  const y = efforts.map((e) => e.dureeSec * e.puissanceW)
  const n = efforts.length
  const mx = x.reduce((a, b) => a + b) / n
  const my = y.reduce((a, b) => a + b) / n
  const sxx = x.reduce((s, xi) => s + (xi - mx) ** 2, 0)
  if (sxx === 0) return undefined
  const sxy = x.reduce((s, xi, i) => s + (xi - mx) * (y[i] - my), 0)
  const cp = sxy / sxx
  const wPrime = my - cp * mx
  const syy = y.reduce((s, yi) => s + (yi - my) ** 2, 0)
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy)
  return { cpW: cp, wPrimeKj: wPrime / 1000, r2 }
}

/**
 * Test impossible (audit du 18/11/2026) : un effort plus long doit être tenu à moins de watts qu'un plus court, la CP doit
 * rester sous la puissance de l'effort le plus long, et W′ doit être positif (Jones & Vanhatalo 2017). Sinon c'est une
 * erreur de saisie ou un effort pas fait à fond : la CP ne doit pas être enregistrée. Renvoie la raison, ou undefined.
 */
export function testImpossible(efforts: EffortTest[]): string | undefined {
  const r = calculerCP(efforts)
  if (!r) return undefined
  const tries = [...efforts].sort((a, b) => a.dureeSec - b.dureeSec)
  if (tries.some((e, i) => i > 0 && e.puissanceW >= tries[i - 1].puissanceW)) return 'Un effort plus long a été tenu à autant ou plus de watts qu’un effort plus court : vérifie les watts saisis.'
  if (r.wPrimeKj <= 0 || r.cpW >= tries.at(-1)!.puissanceW) return 'Ces efforts donnent une CP au-dessus de ta puissance sur l’effort le plus long : ce n’est pas possible. Vérifie les watts, ou refais le test.'
  return undefined
}

/**
 * CP trouvée par ton dernier test 3′ + 12′ (20/12/2026, demande de Titouan : une CP saisie à la main différente de
 * celle du test est confirmée avant d'être enregistrée). Séance « Test CP… » des 14 derniers jours, ses 2 blocs à fond
 * tenus jusqu'au bout (lignes du contrôle, lues bloc par bloc).
 */
export function cpDuDernierTest(seances: { date: string; titre?: string; controle?: { lignes: { aFond?: boolean; prevuSec?: number; faitSec?: number; w: number }[] } }[], jour: string) {
  const debut = new Date(Date.parse(`${jour}T12:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10)
  const tests = seances.filter((s) => /^Test CP/.test(s.titre ?? '') && s.date >= debut && s.date <= jour).sort((a, b) => b.date.localeCompare(a.date))
  for (const s of tests) {
    const bloc = (sec: number) => s.controle?.lignes.find((l) => l.aFond && l.prevuSec === sec && (l.faitSec ?? 0) >= sec * 0.95)?.w
    const p3 = bloc(180), p12 = bloc(720)
    if (!p3 || !p12) continue
    const efforts = [{ dureeSec: 180, puissanceW: p3 }, { dureeSec: 720, puissanceW: p12 }]
    if (testImpossible(efforts)) continue
    const r = calculerCP(efforts)
    if (r) return { date: s.date, p3, p12, cpW: Math.round(r.cpW) }
  }
  return undefined
}

/** Écart toléré entre la CP saisie et celle du test avant de demander confirmation (arrondis de lecture). */
export const ECART_CP_TEST_W = 3
