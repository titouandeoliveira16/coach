import type { Role, TypePhase } from '../../../metrics/programme'

/**
 * Musculation du cycliste reliée à l'Entraînement (validée le 13/11/2026, relue par la science) :
 *  - force lourde des jambes : améliore le rendement, la puissance sur effort court et la performance sans freiner
 *    l'endurance (Rønnestad 2010 ; Aagaard 2011 ; Llanos-Lagos 2025 ; Schumann 2022) ;
 *  - exercices du protocole Rønnestad, la flexion de hanche remplacée par le leg curl lourd (Aagaard 2011) et le
 *    soulevé de terre roumain (plausible, pas testé chez le cycliste) ; version maison à une jambe avec haltères ;
 *  - 4 exercices (Vikmoen 2016 : 4 exercices, 3 × 4-10 RM, 2 fois par semaine) : soulevé roumain et leg curl en
 *    alternance d'une séance à l'autre ; arrêt 1-2 répétitions avant l'échec (Grgic 2022, Refalo 2023, Robinson 2024) ;
 *  - apprentissage 2 à 4 semaines selon ton expérience du squat, force lourde l'hiver (3 séries, 10 → 6 → 5
 *    répétitions), puis entretien 1 fois par semaine, 2 séries à la même charge (garde les gains : Rønnestad, Hansen &
 *    Raastad 2010, Eur J Appl Physiol ; ne pas arrêter en saison : Rønnestad 2016) ; semaine allégée : mêmes charges,
 *    2 séries ; course A : dernière séance 5 à 7 jours avant, rien dans les 4 derniers jours, reprise 3 jours après au
 *    plus tôt (Pritchard 2015, extrapolé de la force maximale : choix d'entraîneur) ;
 *  - placée un jour sans vélo, sinon le soir d'une séance dure à 3 h au moins (Schumann 2022), jamais la veille d'une
 *    séance clé. Durées, progression et repos : choix d'entraîneur.
 */
export type Lieu = 'salle' | 'maison'
export type Picto = 'squat' | 'fente' | 'souleve' | 'curl' | 'mollet' | 'stepup' | 'planche'

export interface ExoForce {
  id: string
  nom: string
  materiel: string
  picto: Picto
  /** Une jambe à la fois : les répétitions sont par jambe */
  unilateral?: boolean
  /** Au poids du corps : on progresse par les répétitions */
  sansCharge?: boolean
  /** Tenu en secondes (gainage) : les « répétitions » sont des secondes, +5 s quand toutes les séries passent */
  secondes?: boolean
  /** Hausse quand toutes les répétitions sont faites (kg) */
  pas: number
  etapes: string[]
  /** Ce qui protège (gainage, respiration, amplitude), relu le 15/11/2026 */
  securite: string
  /** Genoux fragiles : l'étape d'amplitude remplacée (index, texte) */
  genoux?: [number, string]
  pourquoi: string
}

export const EXOS: Record<Lieu, ExoForce[]> = {
  salle: [
    {
      id: 'squat', nom: 'Demi-squat', materiel: 'barre guidée ou barre libre', picto: 'squat', pas: 5,
      etapes: ['Barre sur le haut du dos, pieds largeur de hanches.', 'Descends lentement (2-3 s) jusqu’à un angle droit au genou, genoux dans l’axe des pieds.', 'Remonte vite et fort, dos droit, talons au sol.'],
      securite: 'Inspire et bloque l’air en gainant le ventre avant de descendre, souffle en remontant. Dos neutre, jamais arrondi.',
      genoux: [1, 'Descends lentement (2-3 s) un peu moins bas qu’un angle droit au genou, et arrête-toi avant toute douleur.'],
      pourquoi: 'L’exercice de base de tous les protocoles testés chez des cyclistes (Rønnestad 2010 ; Sunde 2010).',
    },
    {
      id: 'presse', nom: 'Presse à une jambe', materiel: 'presse à cuisses', picto: 'fente', unilateral: true, pas: 5,
      etapes: ['Un pied au milieu de la plateforme, l’autre posé à côté.', 'Descends lentement jusqu’à un angle droit au genou.', 'Pousse vite, sans verrouiller le genou en haut. Puis l’autre jambe.'],
      securite: 'Bas du dos collé au dossier, genou dans l’axe du pied, jamais vers l’intérieur.',
      genoux: [1, 'Descends lentement, pas plus bas qu’un angle droit au genou, sans douleur.'],
      pourquoi: 'Une jambe à la fois, comme sur le vélo : chaque jambe travaille autant (Rønnestad 2010).',
    },
    {
      id: 'souleve', nom: 'Soulevé de terre roumain', materiel: 'barre ou haltères', picto: 'souleve', pas: 5,
      etapes: ['Debout, barre contre les cuisses, genoux légèrement fléchis.', 'Penche le buste en reculant les fesses, dos bien plat, barre qui glisse le long des jambes.', 'Arrête-toi quand l’arrière des cuisses tire (sous les genoux), remonte en serrant les fessiers.'],
      securite: 'Dos plat du début à la fin, barre près des jambes ; si le dos s’arrondit, la charge est trop lourde.',
      pourquoi: 'Fessiers et arrière des cuisses, qui poussent la pédale vers le bas. Plausible, pas encore testé chez le cycliste.',
    },
    {
      id: 'curl', nom: 'Leg curl lourd', materiel: 'machine leg curl', picto: 'curl', pas: 2.5,
      etapes: ['Allongé ou assis, le rouleau juste au-dessus des talons.', 'Ramène les talons vers les fesses, vite.', 'Relâche lentement (2-3 s).'],
      securite: 'Bassin collé au banc, mouvement sans élan.',
      pourquoi: 'Utilisé lourd chez des cyclistes de l’équipe nationale danoise (Aagaard 2011 : +8 % d’endurance sur 45 min).',
    },
    {
      id: 'mollets', nom: 'Mollets debout', materiel: 'machine à mollets ou presse', picto: 'mollet', pas: 5,
      etapes: ['Avant des pieds sur le bord, talons dans le vide.', 'Descends les talons lentement, bien bas.', 'Monte vite sur la pointe des pieds, tiens 1 s en haut.'],
      securite: 'Genoux presque tendus, sans rebond en bas.',
      pourquoi: 'Le 4e exercice du protocole Rønnestad : la cheville transmet la force à la pédale.',
    },
  ],
  maison: [
    {
      id: 'bulgare', nom: 'Squat bulgare', materiel: 'haltères et un banc ou une marche stable', picto: 'fente', unilateral: true, pas: 2,
      etapes: ['Dos à un banc ou une marche stable (jamais une chaise à roulettes ou pliante), pose le dessus du pied arrière dessus, un haltère dans chaque main.', 'Descends lentement sur la jambe avant jusqu’à un angle droit au genou avant.', 'Remonte vite en poussant dans le talon avant. Puis l’autre jambe.'],
      securite: 'Buste droit, ventre gainé, genou avant dans l’axe du pied ; pose les haltères si tu perds l’équilibre.',
      genoux: [1, 'Descends lentement, moins bas qu’un angle droit au genou avant, sans douleur.'],
      pourquoi: 'Remplace le squat et la presse : à une jambe, des haltères suffisent pour une charge lourde.',
    },
    {
      id: 'stepup', nom: 'Step-up chargé', materiel: 'haltères et une marche d’escalier ou un banc stable', picto: 'stepup', unilateral: true, pas: 2,
      etapes: ['Un pied sur une marche d’escalier ou un banc stable (jamais une chaise à roulettes ou pliante), haltères en main.', 'Monte en poussant seulement sur la jambe du haut, sans t’aider de l’autre.', 'Redescends lentement. Puis l’autre jambe.'],
      securite: 'Tout le pied sur la marche, genou dans l’axe ; près d’un mur ou d’une rampe pour te rattraper.',
      genoux: [0, 'Un pied sur une marche basse (genou à moins d’un angle droit), haltères en main.'],
      pourquoi: 'Le geste du coup de pédale, jambe par jambe.',
    },
    {
      id: 'souleve1', nom: 'Soulevé de terre roumain à une jambe', materiel: 'un haltère', picto: 'souleve', unilateral: true, pas: 2,
      etapes: ['Debout sur une jambe, haltère dans la main opposée.', 'Penche le buste en tendant l’autre jambe derrière toi, dos plat.', 'Remonte en serrant le fessier de la jambe d’appui.'],
      securite: 'Dos plat, hanches de niveau ; une main contre un mur si l’équilibre te limite.',
      pourquoi: 'Fessiers et arrière des cuisses, avec peu de charge grâce au travail sur une jambe.',
    },
    {
      id: 'curlsol', nom: 'Leg curl glissé', materiel: 'une serviette sur un sol lisse', picto: 'curl', sansCharge: true, pas: 0,
      etapes: ['Allongé sur le dos, talons sur une serviette, bassin levé.', 'Ramène les talons vers les fesses en gardant le bassin haut.', 'Repousse lentement (3 s). Trop facile : une jambe à la fois.'],
      securite: 'Bassin haut, sans creuser le bas du dos.',
      pourquoi: 'L’arrière des cuisses sans machine.',
    },
    {
      id: 'mollets1', nom: 'Mollets sur une marche', materiel: 'une marche et un haltère', picto: 'mollet', unilateral: true, pas: 2,
      etapes: ['Sur une jambe, l’avant du pied sur la marche, haltère dans la main du même côté.', 'Descends le talon lentement, bien bas.', 'Monte vite sur la pointe, tiens 1 s.'],
      securite: 'Une main contre le mur pour l’équilibre, sans rebond en bas.',
      pourquoi: 'Même travail que la machine, une jambe à la fois.',
    },
  ],
}

/** Prévention en fin de séance (sans suivi de charge) : léger, pour les genoux et le tronc. */
export const PREVENTION: Record<Lieu, { nom: string; dose: string }[]> = {
  salle: [{ nom: 'Leg extension', dose: '2 × 15, léger' }, { nom: 'Gainage (planche)', dose: '3 × 40 s' }],
  maison: [{ nom: 'Extension de jambe assis sur une chaise, lente', dose: '2 × 15 par jambe' }, { nom: 'Gainage (planche)', dose: '3 × 40 s' }],
}
/** VTT : le haut du corps tient le guidon dans les descentes (plausible, non testé en VTT ; Lauersen 2018 : la muscu réduit les blessures). */
const HAUT_DU_CORPS: Record<Lieu, { nom: string; dose: string }[]> = {
  salle: [{ nom: 'Tirage horizontal (poulie ou haltère)', dose: '2 × 10, modéré' }, { nom: 'Pompes', dose: '2 × 10' }],
  maison: [{ nom: 'Rowing à un bras avec un haltère', dose: '2 × 10 par bras' }, { nom: 'Pompes', dose: '2 × 10' }],
}
export const preventionDe = (s: Pick<SeanceForce, 'lieu' | 'vtt' | 'extras'>) => (s.extras ? s.extras.map((nom) => ({ nom, dose: '' })) : [...PREVENTION[s.lieu], ...(s.vtt ? HAUT_DU_CORPS[s.lieu] : [])])

/**
 * Les 4 exercices de la séance (relecture du 15/11/2026) : soulevé roumain et leg curl en alternance d'une séance à
 * l'autre ; version réduite (veille d'une séance clé) : leg curl, jamais le soulevé (plus de courbatures).
 */
export function exosDe(s: Pick<SeanceForce, 'lieu' | 'variante' | 'reduite' | 'liste'>, pasHalteres?: number) {
  // Saison écrite à la main : ses exercices ; barre chargée de 2,5 kg en 2,5 kg (« +2,5 kg quand tout passe ») ;
  // haltères au pas de ceux que tu as (réglage, 5/12/2026)
  if (s.liste) return s.liste.map((x) => TOUS_EXOS.find((e) => e.id === x.id)).filter((e): e is ExoForce => !!e)
    .map((e) => (e.pas === 5 ? { ...e, pas: 2.5 } : pasHalteres && estHalteres(e) ? { ...e, pas: pasHalteres } : e))
  const curl = s.variante === 'curl' || !!s.reduite
  return EXOS[s.lieu].filter((e) => (e.picto === 'souleve' ? !curl : e.picto === 'curl' ? curl : true))
}
/**
 * Exercices suivis seulement dans une saison écrite à la main (5/12/2026) : le gainage, tenu en secondes. Pas dans les
 * séances du moteur (sa prévention reste sans suivi).
 */
export const EXOS_SUIVIS: ExoForce[] = [
  {
    id: 'planche', nom: 'Gainage (planche)', materiel: 'au sol, sur les avant-bras', picto: 'planche', sansCharge: true, secondes: true, pas: 0,
    etapes: ['Sur les avant-bras et la pointe des pieds, coudes sous les épaules.', 'Corps bien aligné des épaules aux talons, fessiers et ventre serrés.', 'Tiens le temps prévu en respirant calmement.'],
    securite: 'Bas du dos neutre, jamais creusé : si les hanches tombent, arrête la série.',
    pourquoi: 'Un tronc solide transmet la force des jambes au pédalier et protège le dos (prévention : choix d’entraîneur).',
  },
]
export const TOUS_EXOS = [...EXOS.salle, ...EXOS.maison, ...EXOS_SUIVIS]
/** Exercice aux haltères (pas la barre) : son pas suit le réglage « haltères de … kg en … kg ». */
export const estHalteres = (e: ExoForce) => !e.sansCharge && e.materiel.includes('haltère') && !e.materiel.includes('barre')
/** Séries et répétitions d'un exercice : les siennes (saison écrite à la main), sinon celles de la séance. */
export const seriesDe = (s: Pick<SeanceForce, 'series' | 'liste'>, id: string) => s.liste?.find((x) => x.id === id)?.series ?? s.series
export const repsDe = (s: Pick<SeanceForce, 'reps' | 'liste'>, id: string) => s.liste?.find((x) => x.id === id)?.reps ?? s.reps
/** Haut de la fourchette (« 3 × 6-8 ») : double progression, sinon undefined (répétitions fixes). */
export const repsMaxDe = (s: Pick<SeanceForce, 'liste'>, id: string) => s.liste?.find((x) => x.id === id)?.repsMax
/**
 * Répétitions visées aujourd'hui : fixes, ou dans la fourchette, là où tu en es (double progression : une répétition de
 * plus à chaque séance réussie, puis la charge au-dessus et retour en bas de la fourchette).
 */
export function repsVisees(s: Pick<SeanceForce, 'reps' | 'liste'>, id: string, e: EtatExo | undefined) {
  const min = repsDe(s, id)
  const max = repsMaxDe(s, id)
  return max ? Math.min(max, Math.max(min, e?.repsCible ?? min)) : min
}
/** Étapes d'un exercice, l'amplitude adaptée si tes genoux sont fragiles, puis ce qui protège. */
export const etapesDe = (e: ExoForce, genoux?: boolean) => [...e.etapes.map((t, i) => (genoux && e.genoux?.[0] === i ? e.genoux[1] : t)), e.securite]

/** Semaines d'apprentissage selon ton expérience du squat chargé (choix d'entraîneur, relu le 15/11/2026). */
export const semainesApprentissage = (x?: ReglagesForce['experience']) => (x === 'jamais' ? 4 : x === 'un-peu' ? 3 : 2)

export type PeriodeForce = 'apprentissage' | 'lourd' | 'entretien' | 'saison' | 'affutage' | 'repos' | 'reprise'
export const NOMS_PERIODES: Record<PeriodeForce, string> = {
  apprentissage: 'apprentissage', lourd: 'force lourde', entretien: 'entretien', saison: 'force en saison', affutage: 'avant ta course', repos: 'repos', reprise: 'reprise',
}
export const SEMAINES_APPRENTISSAGE = 2
export const SEMAINES_LOURD = 12

export interface PlanForce {
  periode: PeriodeForce
  /** Semaine dans la période (1 = première) */
  semaine: number
  series: number
  reps: number
  /** Séances au plus cette semaine */
  seances: number
  /** Charge légère, on apprend le geste */
  legere?: boolean
  /** Après un arrêt : part de la charge habituelle (0,9 ou 0,8) */
  facteur?: number
  /** 1re semaine d'une reprise après plus de 8 semaines (la suivante est aussi légère) */
  longue?: boolean
}

/**
 * Ce que prévoit la muscu la semaine de ce lundi (13/11/2026). Le programme avance avec les semaines vraiment faites
 * (`semainesFaites`), pas avec le calendrier : une semaine manquée ne fait pas sauter de palier. Arrêt (relu :
 * McMaster 2013, Mujika & Padilla 2001, Blocquiaux 2020) : jusqu'à 3 semaines sans séance, même charge ; 4 à 8 semaines,
 * −10 % et une semaine de reprise à 2 séries ; au-delà, −20 % et 2 semaines légères.
 */
export function planForce(o: { semainesFaites: number; semainesSans?: number; repriseEnCours?: boolean; phase: TypePhase; allegee: boolean; seancesVoulues: 1 | 2; apprentissage?: number }): PlanForce {
  const n = o.semainesFaites
  const sans = o.semainesSans ?? 0
  const appr = o.apprentissage ?? SEMAINES_APPRENTISSAGE
  let p: PlanForce
  // Semaine d'après la course A : une séance d'entretien, 3 jours après la course au plus tôt (joursMuscu)
  if (o.phase === 'recuperation') return n < appr ? { periode: 'repos', semaine: 1, series: 0, reps: 0, seances: 0 } : { periode: 'entretien', semaine: 1, series: 2, reps: 5, seances: 1 }
  if (o.phase === 'affutage') p = { periode: 'affutage', semaine: 1, series: 2, reps: 5, seances: 1 }
  else if (n < appr) p = { periode: 'apprentissage', semaine: n + 1, series: n === 0 ? 2 : 3, reps: 12, seances: o.seancesVoulues, legere: true }
  else if (sans > 8 || o.repriseEnCours) p = { periode: 'reprise', semaine: o.repriseEnCours ? 2 : 1, series: o.repriseEnCours ? 3 : 2, reps: 12, seances: o.seancesVoulues, legere: true, facteur: sans > 8 ? 0.8 : undefined, longue: !o.repriseEnCours }
  else if (o.phase === 'fin-prepa' || o.phase === 'specifique' || o.phase === 'entretien' || n >= appr + SEMAINES_LOURD)
    // Entretien : 2 séries à la même charge (on baisse le volume, on garde la charge ; relu le 15/11/2026)
    p = { periode: 'entretien', semaine: Math.max(1, n - appr - SEMAINES_LOURD + 1), series: 2, reps: 5, seances: 1 }
  else {
    const k = n - appr
    p = { periode: 'lourd', semaine: k + 1, series: 3, reps: k < 4 ? 10 : k < 8 ? 6 : 5, seances: o.seancesVoulues }
  }
  // 4 à 8 semaines sans séance : −10 % et 2 séries cette semaine
  if (sans >= 4 && sans <= 8 && p.periode !== 'apprentissage' && p.periode !== 'reprise') p = { ...p, series: 2, facteur: 0.9 }
  // Proche de la course (VO2, spécifique) et en entretien : une séance par semaine au plus, même en (ré)apprentissage
  if (o.phase === 'fin-prepa' || o.phase === 'specifique' || o.phase === 'entretien') p = { ...p, seances: Math.min(1, p.seances) }
  // Semaine allégée du vélo : mêmes charges, 2 séries (on n'arrête pas)
  if (o.allegee && p.series > 2) p = { ...p, series: 2 }
  return p
}

/**
 * Jours de muscu dans la semaine (`roles` du lundi au dimanche, `dates` correspondantes) : d'abord les jours « renfo »,
 * puis les jours sans vélo, jamais la veille d'une séance clé (`cles` : intensité, sortie longue, test, course) ni dans
 * les 4 jours avant une course (`courses`) ; deux séances à 2 jours d'écart au moins. Sans jour possible : le soir de la
 * séance dure (3 h après le vélo au moins) ; sinon, hors semaine de course, un jour sans vélo même la veille d'une
 * séance clé (mieux qu'aucune séance).
 */
export function joursMuscu(o: { roles: Role[]; dates: string[]; n: number; cles: string[]; durs: string[]; courses: string[]; indispos?: string[]; velo?: string[]; avant?: string; deja?: string[] }) {
  if (o.n <= 0) return []
  const ecart = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000)
  const veille = (d: string) => o.cles.some((c) => ecart(d, c) === 1)
  // Rien dans les 4 jours avant une course, ni dans les 2 jours après (reprise 3 jours après au plus tôt)
  const avantCourse = (d: string) => o.courses.some((c) => (ecart(d, c) >= 0 && ecart(d, c) <= 4) || (ecart(c, d) >= 0 && ecart(c, d) <= 2))
  // Jours sans vélo : rôle sans vélo (les anciens jours « course » comptent comme libres) et aucune séance de vélo prévue
  // Audit du 18/11/2026 : jamais un jour déjà passé (`avant`), ni un jour qui a déjà sa muscu (faite ou déplacée, `deja`)
  const possible = (d: string) => (!o.avant || d >= o.avant) && !(o.deja ?? []).includes(d)
  const sansVelo = (d: string, i: number) => possible(d) && !o.roles[i].startsWith('velo') && !(o.velo ?? []).includes(d) && !o.indispos?.includes(d) && !o.cles.includes(d) && !avantCourse(d)
  const rang = (d: string) => (o.roles[o.dates.indexOf(d)] === 'renfo' ? 0 : 1)
  const choisis: { date: string; soir: boolean; reduite?: boolean }[] = []
  // Les séances déjà là comptent pour l'écart de 2 jours entre deux muscus
  const autour = [...(o.deja ?? [])]
  const ajouter = (l: string[], soir: boolean, reduite = false) => {
    for (const d of l) {
      if (choisis.length >= o.n) return
      if (possible(d) && [...autour, ...choisis.map((c) => c.date)].every((c) => Math.abs(ecart(c, d)) >= 2)) choisis.push({ date: d, soir, ...(reduite ? { reduite } : {}) })
    }
  }
  const libres = o.dates.filter((d, i) => sansVelo(d, i)).sort((a, b) => rang(a) - rang(b) || a.localeCompare(b))
  // 1. Un jour sans vélo qui n'est pas la veille d'une séance clé
  ajouter(libres.filter((d) => !veille(d)), false)
  // 2. Le soir d'une séance dure (pas la veille d'une autre séance clé)
  ajouter(o.durs.filter((d) => !veille(d) && !avantCourse(d)), true)
  // 3. En dernier recours : un jour sans vélo, même la veille d'une séance clé, en version réduite (2 séries, sans le
  // soulevé : l'endurance baisse surtout 24 à 72 h après une muscu à fort excentrique, Doma 2017 et 2019)
  if (!choisis.length && !o.courses.some((c) => c >= o.dates[0] && c <= o.dates[6])) ajouter(libres, false, true)
  return choisis.sort((a, b) => a.date.localeCompare(b.date))
}

/** Où tu en es sur un exercice : charge (ou répétitions en plus au poids du corps), échecs d'affilée, répétitions de référence. */
export interface EtatExo {
  charge?: number
  repsEnPlus?: number
  echecs?: number
  /** Répétitions visées quand la charge a été fixée (pour l'adapter quand l'objectif change, ex. 10 → 6) */
  repsRef?: number
  /** Charge de la dernière séance (affichage) */
  derniere?: number
  /** Double progression (fourchette « 6-8 ») : répétitions visées à la prochaine séance */
  repsCible?: number
}


/**
 * Charge proposée : la tienne, adaptée si le nombre de répétitions visé change (équivalence d'Epley : 1RM = charge ×
 * (1 + reps / 30)), arrondie au pas de l'exercice (vers le bas). Sans charge connue : à trouver à la 1re séance.
 */
export function chargeProposee(exo: ExoForce, e: EtatExo | undefined, reps: number, facteur = 1): number | undefined {
  if (exo.sansCharge || !e?.charge) return undefined
  const ratio = !e.repsRef || e.repsRef === reps ? 1 : (1 + e.repsRef / 30) / (1 + reps / 30)
  const pas = exo.pas || 1
  return Math.max(pas, Math.floor((e.charge * ratio * facteur) / pas) * pas)
}

/** Ce qui a été fait sur un exercice, pour décider de la suite. */
export interface FaiteExo {
  /** Charge de la séance (ou la plus basse des séries si tu as changé en route) */
  charge?: number
  reps: number[]
  /** Répétitions encore en réserve à chaque série (0 à 3, 3 = « 3 ou plus ») */
  reserve?: (number | null | undefined)[]
  /** Répétitions visées */
  cible: number
  series: number
  legere?: boolean
  /** Fourchette « 6-8 » : bas et haut (double progression) */
  min?: number
  max?: number
  /** Course A dans moins de 2 semaines : on garde les charges */
  garder?: boolean
  /** Jambes lourdes au réveil après les 2 dernières muscus : on garde la charge */
  courbatures?: boolean
}

const arrondiBas = (x: number, pas: number) => Math.floor(x / pas) * pas
const texteKg = (x: number) => `${String(Math.round(x * 10) / 10).replace('.', ',')} kg`

/**
 * Surcharge progressive (5/12/2026, relue : Plotkin 2022, Halperin 2022 ; règle = choix d'entraîneur) :
 *  - on ne monte que si toutes les répétitions de toutes les séries sont faites, et on regarde la réserve de la
 *    dernière série : 3 ou plus → 2 crans, 1-2 → 1 cran, 0 → on garde (sans réserve notée : 1 cran) ;
 *  - répétitions fixes (« 5 × 5 ») : le cran = le pas de la charge (2,5 kg à la barre, celui de tes haltères) ;
 *  - fourchette (« 3 × 6-8 ») : double progression, le cran = une répétition ; en haut de la fourchette, la charge
 *    monte d'un pas et on repart du bas ;
 *  - raté : même charge ; raté 2 fois d'affilée → −5 %, arrondi au pas du dessous ;
 *  - léger (apprentissage, semaine légère), course A dans moins de 2 semaines, jambes lourdes au réveil après les
 *    2 dernières muscus : on garde ;
 *  - poids du corps : +1 répétition ; gainage : +5 s (jusqu'à +30 s).
 */
export function progression(exo: ExoForce, avant: EtatExo | undefined, faite: FaiteExo): { etat: EtatExo; texte: string } {
  const charge = faite.charge ?? avant?.charge
  const reussie = faite.reps.length >= faite.series && faite.reps.every((r) => r >= faite.cible)
  const r = faite.reserve?.[faite.reps.length - 1] ?? undefined
  const crans = r === undefined || r === null ? 1 : r >= 3 ? 2 : r >= 1 ? 1 : 0
  if (exo.sansCharge) {
    const plus = avant?.repsEnPlus ?? 0
    // Gainage : +5 s par réussite, jusqu'à +30 s (au-delà de ~1 min 30, une planche n'apporte plus grand-chose : choix d'entraîneur)
    if (exo.secondes) { const n = reussie && !faite.garder ? Math.min(30, plus + 5) : plus; return { etat: { repsEnPlus: n, echecs: 0 }, texte: n > plus ? `+5 s` : 'même durée' } }
    const n = reussie && !faite.garder ? Math.min(8, plus + 1) : plus
    return { etat: { repsEnPlus: n, echecs: 0 }, texte: n > plus ? '+1 répétition' : 'mêmes répétitions' }
  }
  if (charge === undefined) return { etat: { ...avant }, texte: '' }
  const pas = exo.pas || 1
  const min = faite.min ?? faite.cible
  const base: EtatExo = { charge, repsRef: min, echecs: 0, derniere: charge, ...(faite.max ? { repsCible: faite.cible } : {}) }
  const garde = (pourquoi: string) => ({ etat: base, texte: `${texteKg(charge)}${faite.max ? ` × ${faite.cible}` : ''} (on garde : ${pourquoi})` })
  if (faite.legere) return garde('séance légère')
  if (reussie) {
    if (faite.garder) return garde('ta course approche')
    if (faite.courbatures) return garde('jambes lourdes au réveil après tes 2 dernières muscus')
    if (!crans) return garde('tu étais au bout')
    const marge = crans === 2 ? ' : il te restait de la marge' : ''
    if (faite.max && faite.cible < faite.max) {
      const n = Math.min(faite.max, faite.cible + crans)
      return { etat: { ...base, repsCible: n }, texte: `${texteKg(charge)} × ${n} (+${n - faite.cible} rép.${marge})` }
    }
    const plus = faite.max ? 1 : crans
    const n = charge + plus * pas
    return { etat: { ...base, charge: n, ...(faite.max ? { repsCible: min } : {}) }, texte: `${texteKg(n)}${faite.max ? ` × ${min}` : ''} (+${String(plus * pas).replace('.', ',')}${marge})` }
  }
  const echecs = (avant?.echecs ?? 0) + 1
  // −5 % arrondi vers le bas, et toujours au moins un pas de moins (sinon, sous 50 kg, l'arrondi remettait la même charge)
  if (echecs >= 2) {
    const n = Math.max(pas, Math.min(charge - pas, arrondiBas(charge * 0.95, pas)))
    return { etat: { ...base, charge: n }, texte: `${texteKg(n)} (−5 % : raté 2 fois de suite)` }
  }
  return { etat: { ...base, echecs }, texte: `${texteKg(charge)} (on retente)` }
}
export const apresSeance = (exo: ExoForce, avant: EtatExo | undefined, faite: FaiteExo) => progression(exo, avant, faite).etat

/**
 * Jambes lourdes après la muscu (5/12/2026, choix d'entraîneur relu : les courbatures disent mal les progrès, on ne
 * réagit que si ça se répète) : note « jambes » à 1 ou 2 le matin du lendemain des 2 dernières muscus.
 */
export function jambesLourdes(datesMuscu: string[], jambes: (date: string) => number | undefined, lendemain: (date: string) => string) {
  const d = [...new Set(datesMuscu)].sort().slice(-2)
  return d.length === 2 && d.every((x) => { const n = jambes(lendemain(x)); return n !== undefined && n <= 2 })
}

/** Réglage « force » : la muscu reliée à l'Entraînement. */
export interface ReglagesForce {
  actif: boolean
  lieu: Lieu
  seances: 1 | 2
  /** Lundi de la 1re semaine (apprentissage) */
  debut?: string
  exos: Record<string, EtatExo>
  /** 2e séance de la semaine ailleurs (ex. 1 en salle, 1 à la maison), en option (15/11/2026) */
  lieu2?: Lieu
  /** Déjà fait du squat chargé : règle l'apprentissage (4, 3 ou 2 semaines) */
  experience?: 'jamais' | 'un-peu' | 'regulier'
  /** Tes haltères vont de … kg en … kg (1, 2 ou 2,5) : le pas des exercices aux haltères */
  pasHalteres?: number
  /** Bilans de 6 semaines déjà vus (numéro du dernier) */
  bilanVu?: number
}
// 2 séances par semaine par défaut (toutes les études positives chez le cycliste) ; 1 garde l'essentiel des gains
export const FORCE_DEFAUT: ReglagesForce = { actif: false, lieu: 'salle', seances: 2, exos: {} }

/** Ce qui est prévu pour une séance : période, séries, répétitions, lieu, et si c'est le soir d'une séance de vélo. */
export interface SeanceForce {
  periode: PeriodeForce
  semaine: number
  series: number
  reps: number
  lieu: Lieu
  legere?: boolean
  soir?: boolean
  facteur?: number
  longue?: boolean
  /** Soulevé roumain ou leg curl cette fois (alternance) */
  variante?: 'souleve' | 'curl'
  /** Veille d'une séance clé (dernier recours) : 2 séries, sans le soulevé */
  reduite?: boolean
  /** Genoux fragiles (profil) : amplitude limitée */
  genoux?: boolean
  /** VTT : 2 exercices du haut du corps en prévention */
  vtt?: boolean
  /** Saison écrite à la main (3/12/2026) : exercices, séries et répétitions propres à chacun */
  liste?: { id: string; series: number; reps: number; repsMax?: number }[]
  /** Saison écrite à la main : course A dans moins de 2 semaines, charges gardées */
  garder?: boolean
  /** Saison écrite à la main : consigne de la séance (répétitions en réserve…) */
  consigne?: string
  /** Saison écrite à la main : fin de séance sans suivi de charge (gainage…), à la place de la prévention */
  extras?: string[]
}

/**
 * Durée estimée (min) : 10 min de mise en route et d'échauffement, par série ~1 min d'effort + 2-3 min de repos (× 1,7
 * pour un exercice à une jambe : les deux jambes à la suite, choix d'entraîneur), 8 min de prévention (+4 en VTT).
 */
export const dureeForce = (s: SeanceForce) =>
  Math.round(10 + exosDe(s).reduce((t, e) => t + s.series * (s.legere ? 2.5 : 3.2) * (e.unilateral ? 1.7 : 1), 0) + 8 + (s.vtt ? 4 : 0))

/**
 * Échauffement d'un exercice chargé (5/12/2026, relu le 15/11/2026 : plausible, Ribeiro 2021) : sur le 1er exercice,
 * 8 répétitions à ~50 %, 4 à ~70 %, 2 à ~85 % de la charge de travail ; sur les suivants, 2 séries d'approche
 * (5 répétitions à ~60 %, 3 à ~80 %) pour préparer le geste (demande de Titouan, choix d'entraîneur). Charges arrondies au pas de l'exercice.
 */
export function echauffementDe(exo: ExoForce, charge: number | undefined, premier: boolean): { reps: number; kg: number }[] {
  if (exo.sansCharge || !charge) return []
  const pas = exo.pas || 1
  const kg = (x: number) => Math.max(pas, Math.round((charge * x) / pas) * pas)
  return premier ? [{ reps: 8, kg: kg(0.5) }, { reps: 4, kg: kg(0.7) }, { reps: 2, kg: kg(0.85) }] : [{ reps: 5, kg: kg(0.6) }, { reps: 3, kg: kg(0.8) }]
}

/** Repos entre deux séries (s) : 2 min 30 en lourd, 1 min 30 en léger (consigne « 2-3 min » ; choix d'entraîneur). */
export const reposEntreSeries = (s: Pick<SeanceForce, 'legere'>) => (s.legere ? 90 : 150)

/**
 * Ressenti de la séance de muscu, sans le demander (5/12/2026, choix d'entraîneur) : 4 en léger (2 répétitions en
 * réserve, charge d'apprentissage), 6 en lourd (1-2 en réserve, jamais l'échec). Il compte la muscu dans ta fatigue.
 */
export const rpeMuscu = (s: Pick<SeanceForce, 'legere'>) => (s.legere ? 4 : 6)

/**
 * Force estimée (équivalence d'Epley : charge × (1 + répétitions / 30)) : ce que tu soulèverais une fois, d'après la
 * meilleure série de la séance (`charges` : une charge par série si tu as changé en route).
 */
export const forceEstimee = (charge: number, reps: number[], charges?: (number | null | undefined)[]) => Math.max(0, ...reps.map((r, i) => (charges?.[i] ?? charge) * (1 + r / 30)))

/**
 * Évolution d'un exercice depuis la fois d'avant, en % : force estimée de la meilleure série si l'exercice est chargé,
 * sinon total des répétitions. undefined la 1re fois (ou sans charge connue).
 */
type Fois = { charge?: number; charges?: (number | null)[]; reps: number[] }
export function evolutionExo(f: Fois, avant: Fois | undefined, sansCharge?: boolean) {
  if (!avant || !f.reps.length || !avant.reps.length) return undefined
  if (sansCharge) {
    const a = avant.reps.reduce((t, r) => t + r, 0)
    return a ? Math.round(((f.reps.reduce((t, r) => t + r, 0) - a) / a) * 100) : undefined
  }
  if (!f.charge || !avant.charge) return undefined
  const a = forceEstimee(avant.charge, avant.reps, avant.charges)
  return a ? Math.round(((forceEstimee(f.charge, f.reps, f.charges) - a) / a) * 100) : undefined
}
