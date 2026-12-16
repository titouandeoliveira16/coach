import type { Epreuve } from '../../../metrics/programme'

/** Épreuve d'une course d'après son titre (« Course A · XCO … », « Cyclosportive … ») ; course en ligne par défaut. */
export function epreuveDuTitre(titre: string): Epreuve {
  if (/\b(xcc|short[ -]?track)\b/i.test(titre)) return 'xcc'
  if (/\b(xcm|marathon)\b/i.test(titre)) return 'xcm'
  if (/\b(xco|vtt)\b/i.test(titre)) return 'xco'
  if (/cyclo/i.test(titre)) return 'cyclo'
  return 'en-ligne'
}
