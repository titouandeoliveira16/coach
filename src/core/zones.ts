/**
 * Couleurs des zones de puissance, comme sur Zwift : gris (récup), bleu (endurance), vert (tempo),
 * jaune (seuil), orange (VO2max), rouge (anaérobie), violet (à fond).
 * Bornes en % de la CP : < 55 · 56-75 · 76-90 · 91-100 · 101-120 · > 120 (la CP sépare l'effort stable de l'effort
 * qui épuise : Jones 2019, Poole 2016 ; relecture du 2/11).
 */
/**
 * 1er seuil (SV1 / LT1, limite facile / soutenu) estimé en fraction de la CP tant qu'il n'est pas mesuré : 75 %, le même
 * point de départ que les blocs « 1er seuil » du programme (5/12/2026 : les zones partaient de 70 %, les blocs de 75 %,
 * et s'affichaient en Z3). Il varie beaucoup d'une personne à l'autre (Galán-Rioja 2020, Meixner 2025) : choix d'entraîneur.
 */
export const SEUIL1_PCT_CP = 0.75

/** Couleurs des zones Z1 à Z6 (DESIGN.md) */
export const COULEURS_ZONES = ['#7c7b74', '#3b9eff', '#46a758', '#ffc53d', '#f76b15', '#e5484d'] as const
export const COULEUR_A_FOND = '#a371f7'

/**
 * Couleur d'une puissance selon TES zones (Réglages → Zones), quand elles existent : la limite Z2 / Z3 y suit ton
 * 1er seuil (19/11/2026 : les blocs au 1er seuil, en haut de ta Z2, s'affichaient en Z3 avec les bornes fixes en % de CP).
 */
export function couleurW(w: number, cpW: number, zones?: { wMax?: number }[]) {
  if (zones?.length === COULEURS_ZONES.length) {
    const i = zones.findIndex((z) => z.wMax === undefined || Math.round(w) <= z.wMax)
    if (i >= 0) return COULEURS_ZONES[i]
  }
  return couleurPctCP((w / cpW) * 100)
}

export function couleurPctCP(pct: number | undefined) {
  if (pct === undefined) return COULEUR_A_FOND
  return COULEURS_ZONES[[55.5, SEUIL1_PCT_CP * 100 + 0.5, 90.5, 100.5, 120.5].filter((s) => pct >= s).length]
}

/** Course à pied, en % de la VMA. */
export function couleurPctVMA(pct: number) {
  return COULEURS_ZONES[[0, 72, 85, 92, 110].filter((s) => pct >= s).length]
}

/**
 * Zones de puissance en % de la CP, ancrées sur les domaines physiologiques (relecture du 2/11) :
 * modéré (Z1-Z2, sous le 1er seuil, estimé à 75 % : voir SEUIL1_PCT_CP),
 * lourd (Z3-Z4, jusqu'à la CP), sévère (Z5-Z6, au-dessus : la réserve W′ se vide).
 */
export const ZONES_PCT_CP: { nom: string; min: number; max?: number }[] = [
  { nom: 'Z1', min: 0, max: 55 }, { nom: 'Z2', min: 56, max: SEUIL1_PCT_CP * 100 }, { nom: 'Z3', min: SEUIL1_PCT_CP * 100 + 1, max: 90 },
  { nom: 'Z4', min: 91, max: 100 }, { nom: 'Z5', min: 101, max: 120 }, { nom: 'Z6', min: 121 },
]

/**
 * Zones de puissance d'une CP ; les bornes de FC déjà réglées sont gardées zone par zone. Avec l'ancienne CP, la limite
 * Z2 / Z3 (ton 1er seuil) garde la même part de la CP au lieu de retomber à l'estimation de départ (4/12/2026 : après un test, elle ne
 * collait plus aux blocs « 1er seuil » de la saison, recalés eux aussi en part de la CP).
 */
export function zonesDepuisCp(cpW: number, anciennes: { wMin?: number; wMax?: number; fcMin?: number; fcMax?: number }[] = [], ancienneCp?: number) {
  // Zones qui se suivent sans trou ni chevauchement : chaque zone commence 1 W au-dessus de la précédente (17/11/2026)
  const zones = ZONES_PCT_CP.map((z, i) => ({
    nom: z.nom,
    wMin: i === 0 ? 0 : Math.round((cpW * (ZONES_PCT_CP[i - 1].max ?? z.min)) / 100) + 1,
    ...(z.max !== undefined ? { wMax: Math.round((cpW * z.max) / 100) } : {}),
    ...(anciennes[i]?.fcMin !== undefined ? { fcMin: anciennes[i].fcMin } : {}),
    ...(anciennes[i]?.fcMax !== undefined && z.max !== undefined ? { fcMax: anciennes[i].fcMax } : {}),
  }))
  const seuil = anciennes[1]?.wMax
  if (seuil !== undefined && ancienneCp && ancienneCp > 0) {
    const w = Math.round((seuil * cpW) / ancienneCp)
    if (w > zones[1].wMin && w + 1 < zones[2].wMax!) {
      zones[1].wMax = w
      zones[2].wMin = w + 1
    }
  }
  return zones
}
