/**
 * Nutrition pendant une séance (relecture du 6/12/2026 : consensus ACSM, Thomas 2016 ; Jeukendrup 2014, 2017 ;
 * Podlogar 2022 ; Hearris 2022 ; Jones 2025 ; Clauss 2023 ; Wilson 2026 ; Martinez 2023). Une cible par séance, en
 * grammes de glucides (la forme ne compte pas : gel, boisson, bonbons, Hearris 2022) :
 *  - moins de 45 min, récup, Z2 de moins d'1 h 30 : rien (30 g si une autre séance dure suit le même jour) ;
 *  - intensité de moins d'1 h 15, test : 30 g en tout (Stellingwerff 2014 ; test : pareil à chaque fois, choix) ;
 *  - intensité d'1 h 15 ou plus, Z2 d'1 h 30 à 2 h 30, XCO : 60 g/h (Thomas 2016 ; XCO : choix d'entraîneur) ;
 *  - Z2 de plus de 2 h 30 : jusqu'à 90 g/h (Jeukendrup 2014 ; au-delà, pas de gain prouvé, Podlogar 2022, Wilson 2026) ;
 *  - jamais plus que ton palier de ventre (choix d'entraîneur, `palierVentre`) ; course de plus de 2 h 30 : ton
 *    palier, au moins 60 g/h, rien de nouveau le jour J (Jeukendrup 2017) ;
 *  - total = g/h × (durée − 20 min) : on commence à manger vers la 20e minute ;
 *  - glucose + fructose au-delà de 60 g/h (Jeukendrup 2014) ;
 *  - boire : 0,7 L/h sur home trainer (ACSM 0,4-0,8 L/h, Sawka 2007), 0,6 L/h dehors à partir d'1 h 30, sinon selon
 *    ta soif (Kenefick 2018) ; sel ≈ 500-700 mg par litre dès 1 h 30 sur home trainer, au-delà de 2 h dehors ;
 *  - après une séance dure ou longue : ≈ 0,3 g de protéines par kg (Thomas 2016) ; si une séance dure suit dans
 *    moins de 8 h, recharge rapide ≈ 1 g de glucides par kg et par heure pendant 4 h (Burke 2011).
 */
export interface SeanceNutrition {
  sport: 'velo' | 'course' | 'natation' | 'renfo' | 'autre'
  dureeMin: number
  intensite: 'basse' | 'moyenne' | 'haute'
  test?: boolean
  homeTrainer?: boolean
  /** Course (ou simulation) : sa discipline règle les glucides */
  epreuve?: 'en-ligne' | 'cyclo' | 'xco' | 'xcc' | 'xcm'
  /** Palier de ventre (g/h) : la séance ne demande jamais plus ; absent = départ (60 g/h) */
  palier?: number
  /** Poids (kg) : protéines et recharge rapide à ta mesure */
  kg?: number
  /** Une séance dure (ou une course) suit dans moins de 8 h : recharge rapide */
  rechargeRapide?: boolean
}

export interface ConseilsNutrition {
  avant?: string
  /** Consigne courte sous les chiffres (quand, sous quelle forme) */
  pendant: string
  apres: string
  /** Glucides à prendre pendant la séance (g, arrondi à 5) ; 0 = de l'eau suffit */
  glucides: number
  /** Cible en g/h (absente : petite quantité fixe ou rien) */
  gph?: number
  /** À boire (L) ; 0 = selon ta soif */
  eauL: number
  /** Du sel dans la boisson */
  sel: boolean
  /** Au-delà de 60 g/h : glucose + fructose */
  fructose: boolean
}

const arrondi5 = (n: number) => Math.round(n / 5) * 5

export function conseilsSeance(s: SeanceNutrition): ConseilsNutrition {
  const h = s.dureeMin / 60
  const dure = s.intensite !== 'basse' || !!s.test
  const longue = s.dureeMin >= 90
  const endurance = s.sport === 'velo' || s.sport === 'course'
  const palier = s.palier ?? PALIER_DEPART
  const auPlus = (c: number) => Math.min(c, palier)

  let gph: number | undefined
  let fixe = 0
  let pendant = ''
  if (s.epreuve === 'xcc') {
    pendant = 'De l’eau suffit. Facultatif : te rincer la bouche avec une boisson sucrée.'
  } else if (s.epreuve && s.epreuve !== 'xco' && s.dureeMin > 150) {
    gph = Math.max(60, Math.min(PALIER_MAX, palier))
    pendant = `Ton palier de ventre, rien de nouveau aujourd’hui${s.epreuve === 'en-ligne' ? ' ; dans les moments calmes' : ''}.`
  } else if (s.epreuve === 'xco' && s.dureeMin >= 45) {
    gph = auPlus(60)
    pendant = 'Surtout en boisson, + 1 gel dans une partie roulante.'
  } else if (s.test) {
    fixe = 30
    pendant = 'Entre les efforts. La même chose à chaque test, pour comparer.'
  } else if (!endurance || s.dureeMin < 45) {
    pendant = 'De l’eau suffit.'
  } else if (dure && s.dureeMin < 75) {
    fixe = 30
    pendant = 'Entre les efforts, plutôt en boisson.'
  } else if (dure) {
    gph = auPlus(60)
    pendant = 'Dès la 20e minute, entre les blocs ; plutôt boisson et gels.'
  } else if (s.dureeMin < 90) {
    if (s.rechargeRapide) { fixe = 30; pendant = 'Une autre séance dure aujourd’hui : prends quand même un peu.' } else pendant = 'De l’eau suffit.'
  } else {
    gph = auPlus(s.dureeMin > 150 ? PALIER_MAX : 60)
    pendant = 'Dès la 20e minute, un peu toutes les 20 min.'
  }
  const glucides = gph !== undefined ? arrondi5(gph * (h - 1 / 3)) : fixe

  const ht = s.sport === 'velo' && s.homeTrainer !== false
  const demi = (l: number) => Math.round(l * 2) / 2
  const eauL = !endurance ? 0 : ht ? Math.max(0.5, demi(h * 0.7)) : s.dureeMin >= 90 ? demi(h * 0.6) : 0
  const sel = endurance && ((ht && s.dureeMin >= 90) || s.dureeMin > 120)

  const avant = s.test || (dure && endurance) || longue
    ? 'Repas riche en glucides 2-3 h avant (ou une collation 1 h avant : banane, pain, compote).'
    : undefined
  const proteines = s.kg ? `≈ ${Math.round((0.3 * s.kg) / 5) * 5} g de protéines` : '≈ 0,3 g de protéines par kg'
  const recharge = s.rechargeRapide && (dure || longue)
    ? ` Autre séance dure aujourd’hui : entre les deux, recharge vite, ≈ ${s.kg ? `${Math.round(s.kg / 5) * 5} g` : '1 g par kg'} de glucides par heure pendant 4 h.`
    : ''
  const apres = dure || longue
    ? `${proteines} dans les 2 h (repas ou collation : skyr, lait, œufs…), avec des glucides.${recharge}`
    : 'Ton repas habituel suffit.'
  return { avant, pendant, apres, glucides, gph, eauL, sel, fructose: gph !== undefined && gph > 60 }
}

/**
 * Palier de ventre (relecture du 6/12/2026 ; principe : Costa 2017, Cox 2010, Martinez 2023 ; chiffres = choix
 * d'entraîneur) : les glucides par heure que ton ventre a montré qu'il supporte. Départ 60 g/h, de 40 à 90 g/h.
 * Après chaque séance notée :
 *  - mal au ventre : −10 g/h (sous la cible de la séance si elle était plus basse que le palier) ;
 *  - rien pris, ou moins de 90 % des grammes prévus : rien ne change (ton ventre n'a pas été testé) ;
 *  - un peu gêné : même palier ;
 *  - aucun souci, à ton palier : +10 g/h.
 */
export type Ventre = 'ok' | 'moy' | 'mal'
export const PALIER_DEPART = 60
const PALIER_MIN = 40
const PALIER_MAX = 90

/** Ce que tu as pris pendant une séance (noté en fin de séance). */
export interface PriseEffort {
  /** Glucides prévus (g) */
  prevus: number
  /** Cible de la séance en g/h (absente : petite quantité fixe, 30 g) */
  gph?: number
  /** Glucides pris (g) */
  pris: number
  ventre?: Ventre
}

export type CasVentre = 'monte' | 'reste' | 'gene' | 'mal' | 'court' | 'rien'

export function palierApres(palier: number, p: PriseEffort): { palier: number; cas: CasVentre } {
  if (p.ventre === 'mal') return { palier: Math.max(PALIER_MIN, Math.min(palier, p.gph ?? palier) - 10), cas: 'mal' }
  if (!p.pris) return { palier, cas: 'rien' }
  if (p.pris < 0.9 * p.prevus) return { palier, cas: 'court' }
  if (p.ventre === 'moy') return { palier, cas: 'gene' }
  if (p.gph !== undefined && p.gph >= palier) return { palier: Math.min(PALIER_MAX, palier + 10), cas: 'monte' }
  return { palier, cas: 'reste' }
}

/** Palier après une suite de séances notées (dans l'ordre). */
export const palierVentre = (prises: PriseEffort[]) => prises.reduce((pal, p) => palierApres(pal, p).palier, PALIER_DEPART)
