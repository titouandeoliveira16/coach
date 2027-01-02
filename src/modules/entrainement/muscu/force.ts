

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
 *    plus tôt (Pritchard 2015 et 2018, extrapolé de la force maximale : choix d'entraîneur) ; course FFC courte :
 *    entretien au moins 3 jours avant (Doma 2017, 12/12/2026) ;
 *  - placée un jour sans vélo, sinon le soir d'une séance dure à 3 h au moins (Schumann 2022), jamais la veille d'une
 *    séance clé. Durées, progression et repos : choix d'entraîneur.
 */
type Lieu = 'salle' | 'maison'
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
      // Squat complet depuis le 24/12/2026 (demande de Titouan, relu) : avant, demi-squat à l'angle droit
      id: 'squat', nom: 'Squat', materiel: 'barre guidée ou barre libre, dans un rack', picto: 'squat', pas: 5,
      etapes: ['Barre sur le haut du dos, pieds largeur de hanches ou un peu plus, pointes légèrement ouvertes.', 'Descends lentement (2-3 s) jusqu’aux cuisses parallèles au sol ou plus bas, si tu y arrives sans douleur, dos droit et talons au sol ; sinon, arrête-toi à l’angle droit au genou.', 'Remonte vite et fort, genoux dans l’axe des pieds.'],
      securite: 'Règle les sécurités du rack juste sous ton point le plus bas : si tu ne remontes pas, tu poses la barre dessus. Inspire et bloque l’air en gainant le ventre avant de descendre, souffle en remontant. Dos neutre, jamais arrondi. Plus bas, la charge est plus légère : c’est normal.',
      genoux: [1, 'Descends lentement (2-3 s) un peu moins bas qu’un angle droit au genou, et arrête-toi avant toute douleur.'],
      pourquoi: 'L’exercice de base de tous les protocoles testés chez des cyclistes, en demi-squat (Rønnestad 2010 ; Sunde 2010 ; Vikmoen 2016). Chez d’autres sportifs, descendre plus bas donne au moins autant de force et de muscle avec moins de charge (Pallarés 2021, 16 études) ; c’est aussi ton travail de mobilité.',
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
const PREVENTION: Record<Lieu, { nom: string; dose: string }[]> = {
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
const EXOS_SUIVIS: ExoForce[] = [
  {
    id: 'planche', nom: 'Gainage (planche)', materiel: 'au sol, sur les avant-bras', picto: 'planche', sansCharge: true, secondes: true, pas: 0,
    etapes: ['Sur les avant-bras et la pointe des pieds, coudes sous les épaules.', 'Corps bien aligné des épaules aux talons, fessiers et ventre serrés.', 'Tiens le temps prévu en respirant calmement.'],
    securite: 'Bas du dos neutre, jamais creusé : si les hanches tombent, arrête la série.',
    pourquoi: 'Un tronc solide transmet la force des jambes au pédalier et protège le dos (prévention : choix d’entraîneur).',
  },
]
export const TOUS_EXOS = [...EXOS.salle, ...EXOS.maison, ...EXOS_SUIVIS]
/** Exercice aux haltères (pas la barre) : son pas suit le réglage « haltères de … kg en … kg ». */
export const estHalteres = (e: ExoForce) => !e.sansCharge && !!e.materiel?.includes('haltère') && !e.materiel.includes('barre')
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

/** Où tu en es sur un exercice : charge (ou répétitions en plus au poids du corps), échecs d'affilée, répétitions de référence. */
interface EtatExo {
  charge?: number
  repsEnPlus?: number
  echecs?: number
  /** Répétitions visées quand la charge a été fixée (pour l'adapter quand l'objectif change, ex. 10 → 6) */
  repsRef?: number
  /** Charge de la dernière séance (affichage) */
  derniere?: number
  /** Double progression (fourchette « 6-8 ») : répétitions visées à la prochaine séance */
  repsCible?: number
  /** Séries d'échauffement ou d'approche de ta dernière fois (27/12/2026) : répétitions et part de la charge de travail,
   *  pour reproposer des charges qui suivent ta charge du jour */
  approche?: { reps?: number; part?: number }[]
  /** Repos entre les séries choisi pour cet exercice, en secondes (27/12/2026) */
  repos?: number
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
  /** Charge de la séance (celle de la dernière série si tu as changé en route) */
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
  // Fourchette « 6-8 » (27/12/2026, règle de Titouan) : ce sont les répétitions FAITES qui comptent, pas celles visées.
  // Le haut de la fourchette tenu sur toutes les séries → plus lourd (2 pas si 2 répétitions au-delà, ou 3+ en réserve),
  // retour au bas ; sinon on finit la fourchette : la série la plus faible + 0, 1 ou 2 selon la réserve (3 × 8 en
  // réserve 2 ≠ 3 × 6 en réserve 1).
  if (faite.max && faite.reps.length >= faite.series && Math.min(...faite.reps) >= min) {
    const fait = Math.min(...faite.reps)
    if (faite.garder) return garde('ta course approche')
    if (faite.courbatures) return garde('jambes lourdes au réveil après tes 2 dernières muscus')
    if (fait >= faite.max) {
      const plus = fait >= faite.max + 2 || (r !== undefined && r !== null && r >= 3) ? 2 : 1
      const n = charge + plus * pas
      return { etat: { ...base, charge: n, repsCible: min }, texte: `${texteKg(n)} × ${min} (+${String(plus * pas).replace('.', ',')})` }
    }
    const n = Math.max(faite.cible, Math.min(faite.max, fait + crans))
    if (n === fait && n === faite.cible) return garde('tu étais au bout')
    return { etat: { ...base, repsCible: n }, texte: `${texteKg(charge)} × ${n}${n > fait ? ` (+${n - fait} répétition${n - fait > 1 ? 's' : ''}${crans === 2 ? ' : il te restait de la marge' : ''})` : ''}` }
  }
  if (reussie && !faite.max) {
    if (faite.garder) return garde('ta course approche')
    if (faite.courbatures) return garde('jambes lourdes au réveil après tes 2 dernières muscus')
    if (!crans) return garde('tu étais au bout')
    const n = charge + crans * pas
    return { etat: { ...base, charge: n }, texte: `${texteKg(n)} (+${String(crans * pas).replace('.', ',')}${crans === 2 ? ' : il te restait de la marge' : ''})` }
  }
  const echecs = (avant?.echecs ?? 0) + 1
  // −5 % arrondi vers le bas, et toujours au moins un pas de moins (sinon, sous 50 kg, l'arrondi remettait la même charge)
  if (echecs >= 2) {
    const n = Math.max(pas, Math.min(charge - pas, arrondiBas(charge * 0.95, pas)))
    return { etat: { ...base, charge: n }, texte: `${texteKg(n)} (−5 % : raté 2 fois de suite)` }
  }
  return { etat: { ...base, echecs }, texte: `${texteKg(charge)} (on retente)` }
}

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
  /** Poids de ta barre (2/1/2027), pour les disques de chaque côté ; 20 kg par défaut */
  barreKg?: number
  /** Poids de la poignée de tes haltères réglables (2/1/2027) ; 2 kg par défaut */
  poigneeKg?: number
  /** Disques d'haltère que tu as (2/1/2027) ; tous par défaut */
  disquesHalteres?: number[]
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
  // Au 2,5 kg à la barre (27/12/2026, les disques de la salle) ; aux haltères, leur pas (2/1/2027 : de 2 en 2 à la maison)
  const pas = estHalteres(exo) && exo.pas ? exo.pas : Math.max(2.5, exo.pas || 1)
  const kg = (x: number) => Math.max(pas, Math.round((charge * x) / pas) * pas)
  // Montée en gamme, des répétitions qui baissent quand la charge monte (30/12/2026, façon de Titouan) : au 1er exercice
  // 15 à vide (barre seule, 20 kg), 12, 10 puis 8 ; aux suivants, déjà chauds, 12 puis 8. Charges légères (70 % au plus)
  // pour arriver frais aux séries de travail.
  const etapes: [number, number][] = premier ? [[15, 0], [12, 0.45], [10, 0.6], [8, 0.7]] : [[12, 0.5], [8, 0.7]]
  const barre = premier && pas >= 2.5 && charge >= 40 ? 20 : undefined
  const lignes = etapes.map(([reps, x]) => ({ reps, kg: x === 0 ? barre ?? kg(0.3) : kg(x) }))
  // Une charge déjà prise ou trop proche de la charge de travail ne se répète pas (petites charges)
  return lignes.filter((l, i) => l.kg < charge && (i === 0 || l.kg > lignes[i - 1].kg))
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
 * sinon répétitions (ou secondes) par série. undefined la 1re fois (ou sans charge connue).
 */
type Fois = { charge?: number; charges?: (number | null)[]; reps: number[] }
export function evolutionExo(f: Fois, avant: Fois | undefined, sansCharge?: boolean) {
  if (!avant || !f.reps.length || !avant.reps.length) return undefined
  if (sansCharge) {
    // Par série (1/1/2027) : une série de moins n'est pas un recul
    const a = avant.reps.reduce((t, r) => t + r, 0) / avant.reps.length
    return a ? Math.round(((f.reps.reduce((t, r) => t + r, 0) / f.reps.length - a) / a) * 100) : undefined
  }
  if (!f.charge || !avant.charge) return undefined
  const a = forceEstimee(avant.charge, avant.reps, avant.charges)
  return a ? Math.round(((forceEstimee(f.charge, f.reps, f.charges) - a) / a) * 100) : undefined
}

/**
 * Écart avec la fois d'avant, sans estimation (27/12/2026) : la charge si elle a changé (« +1 kg »), sinon les répétitions
 * de toutes les séries (« +3 répétitions »), par série au gainage (« +5 s ») ou si le nombre de séries change, sinon « = ». signe : 1 en progrès, −1 en recul, 0 pareil.
 */
export function ecartExo(f: Fois, avant: Fois | undefined, exo: { sansCharge?: boolean; secondes?: boolean }): { texte: string; signe: number } | undefined {
  if (!avant || !f.reps.length || !avant.reps.length) return undefined
  const somme = (x: number[]) => x.reduce((t, r) => t + r, 0)
  const nb = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',')
  if (!exo.sansCharge && f.charge !== undefined && avant.charge !== undefined && f.charge !== avant.charge) {
    const d = f.charge - avant.charge
    return { texte: `${d > 0 ? '+' : '−'}${nb(Math.abs(d))} kg`, signe: Math.sign(d) }
  }
  // Gainage, ou nombre de séries différent (1/1/2027, retour de Tom : 2 × 50 s après 3 × 45 s s'affichait « −35 s ») :
  // on compare ce qui est fait par série, pas le total
  const parSerie = exo.secondes || f.reps.length !== avant.reps.length
  const d = parSerie
    ? Math.round(somme(f.reps) / f.reps.length - somme(avant.reps) / avant.reps.length)
    : somme(f.reps) - somme(avant.reps)
  const unite = exo.secondes ? ' s' : ` répétition${Math.abs(d) > 1 ? 's' : ''}${parSerie ? ' par série' : ''}`
  return d ? { texte: `${d > 0 ? '+' : '−'}${Math.abs(d)}${unite}`, signe: Math.sign(d) } : { texte: '=', signe: 0 }
}

/** Une série de la séance en cours : charge tapée (sinon proposée), répétitions, réserve, cochée ou non. */
export interface SerieEnCours { kg?: number; reps?: number; reserve?: number; faite?: boolean }

/**
 * Charge proposée pour la série `i`, ajustée sur les séries d'avant (20/12/2026, demande de Titouan ; relu : plausible,
 * Hickmott 2022, Halperin 2022, seuils = choix d'entraîneur) :
 *  - répétitions manquées → −5 % arrondi au pas le plus proche, au moins un pas de moins (sauf si ce pas ferait plus de −10 % : haltères légers) ;
 *  - 0 en réserve, répétitions faites → on baisse seulement à la 1re série, ou si c'est la 2e fois de suite
 *    (on se trompe d'environ 1 répétition, et la réserve baisse normalement d'une série à l'autre) ;
 *  - 3+ en réserve à la série 1 ou 2, en lourd → un pas de plus, une fois par exercice, jamais sur la dernière série ;
 *  - apprentissage / léger : jamais de hausse.
 * Une charge tapée pour une série passe toujours devant ; elle sert de base aux séries suivantes.
 */
export function chargeAjustee(exo: Pick<ExoForce, 'pas' | 'sansCharge'>, base: number | undefined, series: SerieEnCours[], i: number, cible: number, legere?: boolean): { kg?: number; raison?: string } {
  if (exo.sansCharge) return {}
  const pas = exo.pas || 1
  let c = base
  let raison: string | undefined
  let monte = false
  for (let j = 0; j < i; j++) {
    const s = series[j] ?? {}
    if (s.kg !== undefined) { c = s.kg; raison = undefined }
    if (!s.faite || c === undefined) continue
    const reps = s.reps ?? cible
    const baisse = () => {
      const n = Math.max(pas, Math.round((c! * 0.95) / pas) * pas)
      const m = n < c! ? n : c! - pas
      if (m > 0 && c! - m <= c! * 0.1) { c = m; return true }
      return false
    }
    if (reps < cible) { if (baisse()) raison = '−5 % : répétitions manquées' }
    else if (s.reserve === 0 && (j === 0 || series[j - 1]?.reserve === 0)) { if (baisse()) raison = '−5 % : 0 en réserve' }
    else if (!legere && !monte && (s.reserve ?? 0) >= 3 && j <= 1 && j + 1 < series.length - 1) { c += pas; monte = true; raison = `+${String(pas).replace('.', ',')} kg : 3+ en réserve` }
  }
  return { kg: c, raison: i > 0 && series[i]?.kg === undefined ? raison : undefined }
}
