import type { PriseEffort } from '../../metrics/nutritionSeance'
import type { Note } from '../../core/ui/ChoixNote'
import type { Competition, CourseReference, Discipline, Phase, Role, SeanceVelo } from '../../metrics/programme'

export type { Note }

/** Zone d'intensité vélo : plage de puissance et plage de FC correspondante. */
export interface ZoneVelo {
  nom: string
  wMin: number
  /** Absent pour la zone la plus haute */
  wMax?: number
  fcMin?: number
  fcMax?: number
}

/**
 * Mesure du matin (« garde-fous » de la charge interne).
 * Tout est facultatif : on saisit ce qu'on a.
 */
export interface MesureMatin {
  /** Jour, "2026-10-23" (une mesure par jour) */
  date: string
  /** VFC en ms : le rMSSD du Statut VFC Garmin (moyenne de la nuit) */
  vfcMs?: number
  /** FC de repos (bpm) */
  fcRepos?: number
  /** Durée de sommeil (h) */
  sommeilH?: number
  /** Pas de la journée (montre, via Intervals.icu) */
  pas?: number
  sommeil?: Note
  /** Énergie / fraîcheur (l'inverse de la fatigue) */
  energie?: Note
  /** Jambes : 5 = aucune courbature */
  jambes?: Note
  motivation?: Note
  /** 5 = serein, 1 = très stressé */
  serenite?: Note
  /** Chiffres venus de la montre (via Intervals) : mis à jour aux imports suivants tant que tu ne les as pas changés à la main */
  importes?: ('vfcMs' | 'fcRepos' | 'sommeilH')[]
  /** Nuit sans montre (ou portée en partie) : VFC, FC de repos et sommeil de cette nuit sont ignorés */
  sansMontre?: boolean
  /** Valeur de la montre jugée « erreur de mesure » (question des valeurs aberrantes, 31/12/2026) : ignorée tant qu'elle n'a pas changé */
  erreur?: { vfcMs?: number; fcRepos?: number }
  /** Valeur aberrante confirmée « c'est la bonne » : comptée, plus de question */
  confirme?: { vfcMs?: number; fcRepos?: number }
  modifieLe: string
}

/** Réglages propres au module Entraînement. */
export interface ReglagesEntrainement {
  /** Vitesse maximale aérobie (km/h) */
  vmaKmh?: number
  /** Puissance critique (W) : celle de dedans (home trainer), qui sert à toutes les séances */
  cpW?: number
  /** CP testée dehors (24/12/2026) : sert seulement aux sorties dehors, si l'écart avec `cpW` dépasse 3 % (metrics/lieu) */
  cpDehorsW?: number
  /** Capacité de travail au-dessus de la CP (kJ) */
  wPrimeKj?: number
  /** W' issu d'un test complet (3 efforts) : seul celui-là sert au garde-fou des intervalles */
  wPrimeComplet?: boolean
  zonesVelo: ZoneVelo[]
  /** Allure seuil en % de VMA (rTSS) */
  seuilCoursePct: number
  /** Charge de référence du tableau de bord */
  chargeRef: 'trimp' | 'srpe'
  /** Distribution d'intensité visée */
  modeleCible: 'polarise' | 'pyramidal'
  tests: TestPhysio[]
  /** Objectif de kJ sur une période (système kJ : 90 jours) */
  objectifKj?: ObjectifKj
  programme: ReglagesProgramme
}

/** Une semaine type qui s'applique à partir d'une date (le plafond de kJ suit les jours et les durées). */
interface SemaineTypeFuture {
  /** Lundi à partir duquel elle s'applique */
  debut: string
  semaineType: Role[]
  maxSemaineMin?: number
  maxLongMin?: number
  /** Temps par semaine à partir de cette date (même choix que le profil sportif) ; absent : celui du profil */
  heuresSemaine?: string
}

/** Programme vélo automatique : semaine type, phases, tests et compétitions. */
export interface ReglagesProgramme {
  /** Discipline visée (absent : route) : choisit les séances (profils de discipline du catalogue) */
  discipline?: Discipline
  /** Rôle de chaque jour, du lundi au dimanche */
  semaineType: Role[]
  /** Durée maximale d'une séance vélo en semaine et le jour de la sortie longue (min) */
  maxSemaineMin: number
  maxLongMin: number
  minLongMin: number
  /**
   * Sorties très longues avant une course A (26/11/2026, choix de Titouan) : entre 8 et 3 semaines avant, la sortie longue
   * peut dépasser ton maximum et s'allonger progressivement (+10 % par semaine au plus) vers 75 % de la durée de course
   */
  allongerAvantCourse?: boolean
  phases: Phase[]
  /** Dates des tests CP prévus */
  testsCp: string[]
  /** Parmi eux, les tests courts (3' + 12') ; les autres sont complets (12-7-3) */
  testsCourts?: string[]
  /** Courses : A principale (saison construite autour), B importante, C pour s'entraîner (sans niveau : la plus lointaine est la A) */
  competitions: Competition[]
  /** Courses déjà faites données à la main pour caler ta vitesse en course (s'ajoutent aux courses prévues puis importées) */
  coursesReference?: CourseReference[]
  /** Semaines types à venir (ex. 5 vélos dès le déménagement) : chacune remplace la semaine type à partir de son lundi */
  semainesTypesFutures?: SemaineTypeFuture[]
  /** Choix acceptés depuis les conseils de Saison (13/11/2026) : semaines types d'avant + chaque choix, pour annuler un par un */
  conseils?: { base: SemaineTypeFuture[]; liste: { id: string; lundi: string; c: import('./plan/pistes').Changement; texte: string }[] }
  /** Budget kJ de la 1re semaine quand tu roulais déjà (médiane de tes 4 semaines d'avant) */
  budgetDepart?: number
  /** Saison calculée avec la prépa hivernale Methodic (10/11/2026) */
  saisonV2?: boolean
  /** Saison recalculée une fois avec la reprise selon la coupure (12/11/2026) */
  saisonV3?: boolean
  /** Saison recalculée une fois avec 6 mois d'historique (12/11/2026) */
  saisonV4?: boolean
  /** Saison recalculée une fois : 1er seuil aussi long que le 2e seuil, reprise seulement après un vrai arrêt (13/11/2026) */
  saisonV5?: boolean
  /** Saison sans « entretien » avant la base (16/11/2026) */
  saisonV6?: boolean
  /** Pas de course : date du test de début de saison qui clôt le cycle (16/11/2026) */
  finCycle?: string
  /** Saison sans course recalculée une fois vers un test de début de saison (16/11/2026) */
  saisonV7?: boolean
  /** Tests CP ramenés à deux par prépa (1/12/2026) */
  testsV8?: boolean
  /** Puissance Z2 de départ (W) : ajustée ensuite automatiquement */
  z2W?: number
  /** Saison calculée depuis la course (forme Chauvin) : reprise sans intensité ; absent = saison écrite à la main */
  modele?: 'chauvin'
  /** Route : course en ligne (FFC…) ou cyclosportive / longue distance (absent : cyclosportive) */
  typeCourse?: 'en-ligne' | 'cyclo'
  /** Durée prévue de la course principale (min), route et marathon VTT : règle la durée visée de la sortie longue */
  dureeCourseMin?: number
}

/** Objectif de travail cumulé (kJ) entre deux dates. */
interface ObjectifKj {
  debut: string
  fin: string
  kj: number
}

export type Sport = 'velo' | 'course' | 'natation' | 'renfo' | 'autre'
export type Intensite = 'basse' | 'moyenne' | 'haute'

/** Types de séance (mêmes intitulés que Campus Coach et la prépa vélo). */
export const TYPES_SEANCE = ['Endurance', 'Sortie longue', 'Seuil', 'Fractionné / VMA', 'Récupération', 'Compétition', 'Test'] as const
export type TypeSeance = (typeof TYPES_SEANCE)[number]

/**
 * Séances de course Campus Coach (intensités en temps de maintien).
 * `fi` = facteur d'intensité (vitesse / vitesse au seuil 60) : sert à estimer la charge prévue.
 */
const TYPES_COURSE = {
  'Endurance fondamentale': { intensite: 'basse', fi: 0.75, type: 'Endurance' },
  'Sortie longue': { intensite: 'basse', fi: 0.75, type: 'Sortie longue' },
  'Endurance active': { intensite: 'basse', fi: 0.82, type: 'Endurance' },
  Tempo: { intensite: 'moyenne', fi: 0.87, type: 'Seuil' },
  'Allure spécifique': { intensite: 'moyenne', fi: 0.92, type: 'Seuil' },
  'Sweet spot': { intensite: 'moyenne', fi: 0.95, type: 'Seuil' },
  'Seuil 60': { intensite: 'haute', fi: 1, type: 'Seuil' },
  'Seuil 30': { intensite: 'haute', fi: 1.04, type: 'Seuil' },
  VMA: { intensite: 'haute', fi: 1.15, type: 'Fractionné / VMA' },
  Côtes: { intensite: 'haute', fi: 1.1, type: 'Fractionné / VMA' },
  Test: { intensite: 'haute', fi: 1.15, type: 'Test' },
  Compétition: { intensite: 'haute', fi: 1.05, type: 'Compétition' },
} as const satisfies Record<string, { intensite: Intensite; fi: number; type: TypeSeance }>
export type TypeCourse = keyof typeof TYPES_COURSE

/** Raisons d'indisponibilité ou de séance non faite. */
export const RAISONS = ['Boulot', 'Cours / fac', 'Stage', 'Fatigue', 'Malade', 'Douleur / blessure', 'Matériel', 'Météo', 'Perso', 'Semaine chargée'] as const
export type Raison = (typeof RAISONS)[number]

/** Une séance réalisée (saisie, importée d'un .FIT ou d'Intervals.icu). */
export interface Seance {
  id: string
  /** Jour, "2026-10-23" */
  date: string
  /** Heure de départ (ISO) : sert à reconnaître un doublon (± 2 min) */
  debut?: string
  sport: Sport
  type?: TypeSeance
  titre?: string
  /** Durée en mouvement (s) */
  dureeSec: number
  distanceKm?: number
  deniveleM?: number
  fcMoy?: number
  fcMax?: number
  /** RPE CR-10 (0 à 10, pas de 0,5) */
  rpe?: number
  /** Glucides pris pendant la séance et ventre, notés en fin de séance (6/12/2026) */
  glucidesEffort?: PriseEffort
  sensations?: Note
  notes?: string
  // Vélo
  homeTrainer?: boolean
  /** Enregistrée par Zwift (activité « Virtual » d'Intervals) : version toujours gardée face à la montre (11/12/2026) */
  zwift?: boolean
  puissanceMoyW?: number
  puissanceNormW?: number
  kj?: number
  // Calculés à l'enregistrement (voir metrics/)
  /** Secondes dans chaque zone FC (Z1 à Z5) */
  tempsZones?: number[]
  /** Secondes par domaine de puissance : sous le 1er seuil (SEUIL1_PCT_CP), de là à 100 %, au-dessus de la CP */
  tempsPuissance?: [number, number, number]
  /** Vrai si tempsPuissance est compté sur la puissance lissée sur 30 s (depuis 14.12.0) */
  tpLisse?: boolean
  trimp?: number
  /** Vrai si le TRIMP vient du flux de FC complet (sinon : estimé depuis la FC moyenne) */
  trimpFlux?: boolean
  /** TSS (vélo avec puissance) ou rTSS (course) */
  tss?: number
  /** Découplage cardiaque (%) pour les séances ≥ 45 min avec flux */
  decouplage?: number
  /** Durabilité (26/12/2026) : meilleurs 5′ et 20′ (W) après 10, 20 et 30 kJ/kg déjà faits (metrics/durabilite) */
  apresTravail?: Record<string, Record<string, number>>
  /** Efficacité aérobie standardisée (26/12/2026) : watts / FC en endurance, de la 10e à la 70e minute (metrics/efficacite) */
  efficacite?: { w: number; fc: number; ef: number; sec: number }
  /** Meilleures puissances moyennes (W) sur 3, 7 et 12 min (clé : durée en s) */
  meilleurs?: Record<string, number>
  /** Tours reçus d'Intervals pour chaque enregistrement (id → [durée s, watts]) : pour vérifier la lecture des efforts (21/12/2026) */
  toursRecus?: Record<string, [number, number][]>
  source: 'manuel' | 'fit' | 'intervals'
  /** Identifiant de l'activité chez Intervals.icu */
  idExterne?: string
  /** Identifiants des doublons fusionnés dans cette séance (ex. même sortie vue par la montre et le compteur) */
  autresIds?: string[]
  /** Séance prévue à laquelle elle correspond */
  prevueId?: string
  /** Sortie VTT sur le terrain (technique, spéciales) : charge comptée sur l'effort perçu, ni FC ni watts bloc par bloc */
  terrainVtt?: boolean
  /** Nombre d'activités enchaînées regroupées dans cette séance (ex. échauffement, test, retour au calme) */
  parties?: number
  /** Watts moyens de chaque bloc de travail, comparés à la cible de la séance prévue (et montée de FC dans chaque bloc, %) */
  /** Plage visée : minW (absent : 97 % de la cible) et maxW (seuil, sweet spot, tempo seulement) */
  blocs?: { cibleW: number; minW?: number; maxW?: number; dureeSec: number; w: number[]; deriveFc?: number[]; fcFin?: number[] }
  /** Contrôle de la séance prévue : moyenne de chaque bloc contre sa plage (et ressenti saisi par bloc) */
  controle?: import('../../metrics/controle').Controle
  /** Intervalles VO2 : secondes à 90 % ou plus de la FC max */
  tempsFc90?: number
  /** « En réserve ? » après le RPE : ok (facile tenable 1-2 h / 0-1 répétition en réserve), moyen, non */
  reserve?: 'ok' | 'moyen' | 'non'
  /** Pas de ceinture cardio (FC au poignet) : la FC de la séance n'est pas jugée */
  sansCeinture?: boolean
}

/** Une séance prévue dans le plan de la semaine. */
export interface SeancePrevue {
  id: string
  date: string
  sport: Sport
  titre: string
  type?: TypeSeance
  intensite: Intensite
  dureeMin: number
  /** Consignes (allures, blocs…) */
  detail?: string
  /** Travail prévu (kJ) : budget de la séance, système kJ */
  kjPrevu?: number
  priorite: 'cle' | 'normale'
  longue?: boolean
  statut: 'prevue' | 'faite' | 'non-faite' | 'reportee' | 'abandonnee'
  raison?: Raison
  /** auto = générée par le programme vélo */
  origine: 'manuel' | 'propose' | 'auto'
  /** Course : type Campus Coach et minutes à l'allure clé */
  typeCourse?: TypeCourse
  minutesCle?: number
  /** Vélo généré : famille, format, palier, cible */
  velo?: SeanceVelo
  /** Intensité reportée à cause d'un feu rouge : date d'origine */
  reporteeDu?: string
  /** Changée de jour à la main : le recalcul du vélo la laisse où elle est */
  deplacee?: boolean
  /** Modifiée à la main (« Modifier ») : la saison écrite à la main ne la réécrit plus (16/12/2026) */
  modifieeMain?: boolean
  /** Séance manquée faite un autre jour de la semaine suivante (23/11/2026) : elle compte pour la semaine de cette date d'origine */
  rattrapageDe?: string
  /** Faite, mais pas ce qui était prévu (autre intensité ou durée très différente) : ni réussie ni ratée pour la progression */
  realiseDifferent?: boolean
  /** Ce que tu as vraiment fait (titre de l'activité importée) quand c'est différent du prévu */
  titreRealise?: string
  /** Séance de course remplacée par son équivalent vélo */
  remplaceeParVelo?: boolean
  /** Minutes ajoutées pour compenser un imprévu (ex. vélo en panne) */
  compensationMin?: number
  /** Séance d'intensité : blocs tous tenus ou non (fait avancer la progression) */
  /** « réussie » posée par le contrôle de l'appli (pas à la main) : enlevée si un nouveau contrôle dit non (16/12/2026) */
  resultatAuto?: boolean
  resultat?: 'reussie' | 'ratee'
  /** Muscu reliée à l'Entraînement (13/11/2026) : période, séries, répétitions, lieu */
  muscu?: import('./muscu/force').SeanceForce
  /** Muscu faite : charges et répétitions, exercice par exercice */
  muscuFaite?: { id: string; charge?: number; charges?: (number | null)[]; reps: number[]; reserve?: (number | null)[]; approches?: { reps: number; kg: number }[] }[]
}

/** Un jour d'indisponibilité. */
export interface Indispo {
  date: string
  raison: Raison
  creneau?: string
}

/** Décision du jour : signal calculé et éventuel forçage. */
export interface Decision {
  date: string
  couleur: 'vert' | 'orange' | 'rouge'
  force: boolean
}

/** Historique des tests (VMA, CP). */
interface TestPhysio {
  date: string
  type: 'vma' | 'cp'
  valeur: number
  /** Poids le jour du test (rapport poids / puissance) */
  poidsKg?: number
  /** Test fait dehors (absent : dedans) */
  dehors?: boolean
}
