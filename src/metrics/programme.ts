/**
 * Programme vélo automatique (système kJ + banque de séances validées).
 *
 * Principes (voir les « ? » de l'appli) :
 *  - 1 séance d'intensité vélo par semaine, le reste en Z2 (dont la sortie longue avec sprints) ;
 *  - l'ordre et la répartition VO2 / seuil comptent peu à charge égale (Sylta 2016, Almquist 2022) :
 *    on mélange, avec une dominante qui change selon la phase ;
 *  - progression par famille : on allonge le temps de travail d'abord, puis +2,5 % de watts
 *    (règle 6 du PDF kJ) ; un bloc non tenu = −5 % ;
 *  - budget kJ hebdomadaire : +10 % (+5 % en débutant) si validé et signaux au vert, stable si mitigé, −15 % si rouge ;
 *    semaine allégée (−35 %) toutes les 4 semaines et la semaine d'une course.
 */
// Extrait léger du catalogue (séances du programme seulement, catalogue/generer.py) : le catalogue entier pèse 250 Ko
import catalogue from '../../catalogue/programme.json'
import { decaler } from './vfc'
import { montee, puissanceTenable } from './col'

export type Famille = 'vo2-courts' | 'vo2-longs' | 'seuil-plus' | 'seuil' | 'seuil-variable' | 'sweet-spot' | 'tempo' | 'relances' | 'sprints'
/** Discipline visée : route (programme d'origine) ou une discipline VTT (catalogue, profils de discipline). */
export type Discipline = 'route' | 'xco' | 'xcc' | 'xcm' | 'enduro' | 'dh'
/**
 * Phases. Saisons calculées (depuis le 6/11/2026, forme de l'entraîneur, contenu relu par la science) :
 * reprise → seuil-tirage (tirer le seuil) → seuil-maintien (allonger le seuil) → fin-prepa (sweet spot + VO2) →
 * specifique → affutage → recuperation. 'vo2' et 'seuil' restent pour la saison écrite à la main de Titouan.
 */
type TypePhase = 'reprise' | 'base' | 'vo2' | 'seuil' | 'entretien' | 'seuil-tirage' | 'seuil-maintien' | 'fin-prepa' | 'specifique' | 'affutage' | 'recuperation'
/** Rôle d'un jour dans la semaine type */
export type Role = 'course' | 'renfo' | 'velo-dur' | 'velo-z2' | 'velo-long' | 'libre'

export interface Palier {
  series: number
  reps: number
  /** Durée d'une répétition, si différente de celle du format */
  travailSec?: number
}

export interface Format {
  id: string
  famille: Famille
  nom: string
  travailSec: number
  /** Intensité du travail, en % de CP */
  pct: number
  recupSec: number
  pctRecup: number
  /** Récupération entre séries */
  recupSerieSec?: number
  /** Over-unders : la « récup » est la partie sous la CP, sans pause entre les cycles */
  continu?: boolean
  paliers: [Palier, Palier, Palier, Palier]
  preuve: 'forte' | 'bonne' | 'correcte' | 'plus faible'
  source: string
  /** Fiche du catalogue scientifique d'où vient le format */
  catalogueId: string
  /** Efforts à fond : pas de cible en watts (allure libre sur Zwift), `pct` sert seulement à estimer les kJ */
  aFond?: boolean
  /** Disciplines où le format sert (catalogue) */
  disciplines: string[]
}

/** Paramètres « programme » d'une séance du catalogue (catalogue/generer.py, fonction prog). */
interface ProgrammeCatalogue extends Omit<Format, 'paliers' | 'catalogueId' | 'disciplines'> {
  paliers: [number, number, number?][]
  ordre: number
}

/**
 * Banque de séances d'intensité : piochée dans le catalogue scientifique (catalogue/seances.json), parmi les séances
 * qui ont des paramètres « programme ». Une séance ajoutée au catalogue avec ces paramètres entre dans le programme.
 * Les % de CP sont des points de départ, ajustés ensuite par la progression.
 */
export const FORMATS: Format[] = (catalogue.seances as { id: string; disciplines?: string[]; programme?: ProgrammeCatalogue }[])
  .filter((s) => s.programme)
  .sort((x, y) => x.programme!.ordre - y.programme!.ordre)
  .map((s) => {
    const { ordre: _ordre, paliers, recupSerieSec, continu, aFond, ...f } = s.programme!
    return {
      ...f,
      ...(recupSerieSec !== undefined ? { recupSerieSec } : {}),
      ...(continu ? { continu } : {}),
      ...(aFond ? { aFond } : {}),
      disciplines: s.disciplines ?? ['route'],
      paliers: paliers.map(([series, reps, travailSec]) => ({ series, reps, travailSec })) as Format['paliers'],
      catalogueId: s.id,
    }
  })

export const formatDe = (id: string) => FORMATS.find((f) => f.id === id)

/**
 * Échauffement et retour au calme des séances d'intensité (relu le 13/11/2026, demande de Titouan : temps compté) :
 *  - 10' au plus : quelques minutes progressives, puis 1' au seuil (seuil, sweet spot) ou 3 accélérations de 20"
 *    (VO2), puis 2' souples. Rien ne montre qu'un échauffement plus long fait mieux (Fradkin 2010 ; Bunn 2017 : 3 ou
 *    10' pareil sur un 5 km ; un échauffement long et dur fatigue, Tomaras & MacIntosh 2011) ;
 *  - retour au calme 5' : confort seulement (Van Hooren & Peake 2018).
 */
type Preparation = 'seuil' | 'vo2'
/** Repère de cadence (Hansen & Rønnestad 2017, Lucía 2004 : plus haute sur les efforts durs, jamais imposée). */
const CADENCE_VO2 = '90-105'
const CADENCE_SEUIL = '85-95'
const preparationDe = (f: Format): Preparation => (f.famille.startsWith('vo2') || f.famille === 'relances' || f.famille === 'sprints' ? 'vo2' : 'seuil')
type Morceau = [dureeSec: number, pctCp: number, libelle: string]
const BASE: Morceau[] = [[180, 0.5, 'Échauffement, très facile'], [120, 0.65, 'Échauffement, facile'], [120, 0.8, 'Échauffement, modéré']]
const CADENCES_ECHAUFFEMENT: Record<number, string> = { 0.95: CADENCE_SEUIL, 1.1: CADENCE_VO2 }
const ECHAUFFEMENTS: Record<Preparation, Morceau[]> = {
  seuil: [...BASE, [60, 0.95, "Échauffement : 1' au rythme du seuil"], [120, 0.55, 'Souffle, pédale souple avant le premier bloc']],
  vo2: [
    [180, 0.5, 'Échauffement, très facile'], [120, 0.65, 'Échauffement, facile'], [60, 0.8, 'Échauffement, modéré'],
    ...[1, 2, 3].flatMap((i): Morceau[] => [[20, 1.1, `Échauffement : accélération ${i}/3 (20")`], [20, 0.55, '20" facile']]),
    [120, 0.55, 'Souffle deux minutes, pédale souple avant la première répétition'],
  ],
}
const RETOURS: Record<Preparation, Morceau[]> = {
  seuil: [[120, 0.55, 'Retour au calme, en relâchant peu à peu'], [180, 0.45, 'Retour au calme, très facile']],
  vo2: [[120, 0.55, 'Retour au calme, en relâchant peu à peu'], [180, 0.45, 'Retour au calme, très facile']],
}
const somme = (l: Morceau[]) => l.reduce((t, [d]) => t + d, 0)
const echauffementSec = (pr: Preparation) => somme(ECHAUFFEMENTS[pr])
const retourSec = (pr: Preparation) => somme(RETOURS[pr])

const arrondi5 = (w: number) => Math.round(w / 5) * 5
const enMin = (sec: number) => (sec % 60 ? `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, '0')}` : `${sec / 60}'`)
const enDuree = (sec: number) => (sec < 60 ? `${sec}"` : enMin(sec))

/** Une étape du déroulé (à suivre minute par minute sur le compteur). */
export interface Etape {
  /** Début de l'étape (s depuis le départ) */
  debutSec: number
  dureeSec: number
  libelle: string
  /** Watts cibles (absent : à fond ou libre) : le milieu de la plage, envoyé à Zwift */
  w?: number
  /** Plage de watts à viser (moyenne de l'étape), sur les efforts */
  wMin?: number
  wMax?: number
  /** Repère de cadence en tr/min (« 85-95 »), pas une consigne ; absent : cadence libre */
  cadence?: string
  /** Nom de la ligne du contrôle bloc par bloc (saison fixe, 3/12/2026) : voir `controlerSeance` */
  controle?: string
  /**
   * Série répétée : `fois` × (sous-étapes), envoyée telle quelle à Zwift / Garmin et dessinée répétition par répétition.
   * `derniere` : nombre de sous-étapes gardées dans la dernière répétition (ex. 1 : pas de récup avant la suite).
   */
  repetition?: { fois: number; etapes: SousEtape[]; derniere?: number }
}

/** Une sous-étape d'une série répétée (w absent : à fond). */
export interface SousEtape {
  dureeSec: number
  libelle: string
  w?: number
  wMin?: number
  wMax?: number
  cadence?: string
  controle?: string
}

/** Étapes à plat, répétitions déroulées (pour le profil et l'envoi). */
export function deplier(etapes: Etape[]): Etape[] {
  const out: Etape[] = []
  for (const e of etapes) {
    if (!e.repetition) {
      out.push(e)
      continue
    }
    let h = e.debutSec
    const { fois, etapes: sous, derniere = sous.length } = e.repetition
    for (let i = 0; i < fois; i++) {
      for (let j = 0; j < sous.length; j++) {
        if (i === fois - 1 && j >= derniere) break
        out.push({ ...sous[j], debutSec: h })
        h += sous[j].dureeSec
      }
    }
  }
  return out
}

/**
 * Plage autour de la cible, par famille (relecture du 29/10 : Liedl 1999, Bossi 2020 ; largeurs = choix d'entraîneur) :
 * on juge la puissance moyenne de chaque répétition, pas la puissance seconde par seconde.
 */
const PLAGES: Record<Famille | 'z2', [number, number]> = {
  'vo2-courts': [-0.03, 0.05], 'vo2-longs': [-0.03, 0.05], 'seuil-plus': [-0.03, 0.04], seuil: [-0.02, 0.03], 'seuil-variable': [-0.03, 0.03],
  'sweet-spot': [-0.03, 0.03], tempo: [-0.03, 0.03], relances: [-0.03, 0.05], sprints: [0, 0], z2: [-0.05, 0.05],
}
/** Familles où dépasser la plage compte comme « pas tenu » (on passerait au-dessus du seuil). */
export const FAMILLES_PLAFONNEES = new Set<string>(['seuil', 'sweet-spot', 'tempo'])
export const plage = (w: number, famille: Famille | 'z2') =>
  ({ wMin: arrondi5(w * (1 + PLAGES[famille][0])), wMax: arrondi5(w * (1 + PLAGES[famille][1])) })
const cadenceDe = (f: Famille) => (f === 'sprints' ? CADENCE_SPRINT : f.startsWith('vo2') || f === 'relances' ? CADENCE_VO2 : CADENCE_SEUIL)
const CADENCE_SPRINT = '100-120'

/** Une séance vélo générée (stockée dans la séance prévue). */
export interface SeanceVelo {
  /** vtt-terrain : sortie VTT technique ; vtt-speciales : spéciales d'enduro (sur le terrain, sans cible en watts) */
  famille: Famille | 'z2' | 'z2-long' | 'test' | 'vtt-terrain' | 'vtt-speciales' | 'simulation-ligne' | 'cyclo-montees' | 'simulation-xco' | 'course'
  formatId?: string
  palier?: number
  allegee?: boolean
  /** Watts du travail (intervalles) ou de la Z2 */
  cibleW?: number
  /** CP utilisée pour construire la séance (version raccourcie d'un jour orange) */
  cpW?: number
  /** Séries et répétitions vraiment prévues (après réduction pour le créneau ou l'affûtage) : base du jour orange */
  structure?: Palier
  /** Sortie avec blocs au 1er seuil : watts et nombre de blocs */
  sv1W?: number
  blocsSv1?: number
  /** Plage de FC visée sur les blocs au 1er seuil (bpm) */
  fcSv1?: [number, number]
  /** W' (kJ) qui a limité les watts du travail (garde-fou : une répétition ne vide pas plus de 80 % du W') */
  wPrimeKj?: number
  /** Explication du choix (phase, alternance, progression) */
  pourquoi?: string
  /** Déroulé détaillé */
  etapes?: Etape[]
  /** Séance d'une saison fixe (écrite à la main) : le feu orange la raccourcit sans le moteur */
  fixe?: boolean
}

interface SeanceConstruite {
  titre: string
  detail: string
  dureeMin: number
  kj: number
  velo: SeanceVelo
}

const lePalier = (f: Format, palier: number | Palier) => (typeof palier === 'number' ? f.paliers[palier] : palier)

/** Part du W' qu'une répétition peut vider au plus (choix d'entraîneur, relecteur scientifique du 5/11/2026). */
const PART_WPRIME_MAX = 0.8

/**
 * Garde-fou W' : travail au-dessus de la CP d'une répétition = (P − CP) × durée. S'il dépasse 80 % du W',
 * les watts baissent juste assez (jamais sous la CP). Over-unders et relances avec une récupération à 90 % de la CP
 * ou plus : le W' ne se recharge presque pas, on compte tout le bloc. Pas de modèle de recharge (W'bal) :
 * trop variable d'une personne à l'autre (Bartram 2018, Caen 2019, Chorley 2022).
 */
export function plafondWPrime(f: Format, palier: number | Palier, cpW: number, wT: number, wR: number, wPrimeKj?: number) {
  if (!wPrimeKj || wPrimeKj <= 0 || f.aFond || wT <= cpW) return wT
  const pa = lePalier(f, palier)
  const t = pa.travailSec ?? f.travailSec
  const n = f.continu && wR >= cpW * 0.9 ? pa.reps : 1
  const max = PART_WPRIME_MAX * wPrimeKj * 1000
  if ((wT - cpW) * t * n <= max) return wT
  return Math.max(Math.ceil(cpW / 5) * 5, Math.floor((cpW + max / (t * n)) / 5) * 5)
}

/** Durée totale (s) d'un format à un palier. */
function dureeFormat(f: Format, palier: number | Palier) {
  const pa = lePalier(f, palier)
  const t = pa.travailSec ?? f.travailSec
  const bloc = f.continu ? pa.reps * (t + f.recupSec) : pa.reps * t + (pa.reps - 1) * f.recupSec
  const corps = pa.series * bloc + (pa.series - 1) * (f.recupSerieSec ?? 0)
  const pr = preparationDe(f)
  return { totalSec: echauffementSec(pr) + corps + retourSec(pr), corpsSec: corps, travailSec: pa.series * pa.reps * t }
}

/** Version raccourcie (feu orange) : une série de moins, ou un tiers de répétitions en moins. Mêmes watts. */
export function palierRaccourci(f: Format, palier: number | Palier): Palier {
  const pa = typeof palier === 'number' ? f.paliers[palier] : palier
  if (pa.series > 1) return { ...pa, series: pa.series - 1 }
  if (pa.reps > 1) return { ...pa, reps: Math.max(1, Math.round(pa.reps * 0.66)) }
  // Un seul bloc continu (ex. 30' au seuil) : un tiers plus court (audit du 13/11/2026)
  return { ...pa, travailSec: Math.max(60, Math.round(((pa.travailSec ?? f.travailSec) * 0.66) / 60) * 60) }
}

/** Échauffement détaillé des séances d'intensité. */
function echauffement(pr: Preparation, cpW: number): Etape[] {
  let h = 0
  return ECHAUFFEMENTS[pr].map(([d, x, libelle]) => {
    const e: Etape = { debutSec: h, dureeSec: d, libelle, w: arrondi5(cpW * x), ...(CADENCES_ECHAUFFEMENT[x] ? { cadence: CADENCES_ECHAUFFEMENT[x] } : {}) }
    h += d
    return e
  })
}

/** Construit une séance d'intervalles : structure, déroulé, watts, durée, kJ. */
export function construireIntervalles(f: Format, palier: number | Palier, cpW: number, bonus: number, wPrimeKj?: number): SeanceConstruite {
  const pa = lePalier(f, palier)
  const t = pa.travailSec ?? f.travailSec
  const { totalSec, corpsSec, travailSec } = dureeFormat(f, palier)
  // À fond : pas de bonus de watts (on progresse par les répétitions) ; la cible sert seulement aux kJ
  const wR = arrondi5(cpW * (f.pctRecup / 100) * (f.continu ? 1 + bonus : 1))
  const wPrevu = arrondi5(cpW * (f.pct / 100) * (f.aFond ? 1 : 1 + bonus))
  const wT = plafondWPrime(f, palier, cpW, wPrevu, wR, wPrimeKj)
  const wFacile = arrondi5(cpW * 0.5)
  const pr = preparationDe(f)
  const kjEncadrement = [...ECHAUFFEMENTS[pr], ...RETOURS[pr]].reduce((t, [d, x]) => t + d * cpW * x, 0)
  // Récupération entre les séries à 50 % de la CP, comme dans le déroulé (audit des chiffres du 17/11/2026 : les over-unders
  // et relances comptaient tout le temps hors travail à leur puissance de fond, 5 à 10 % de kJ en trop)
  const recupSeries = Math.min(corpsSec - travailSec, (lePalier(f, palier).series - 1) * (f.recupSerieSec ?? 0))
  const kj = (kjEncadrement + travailSec * wT + (corpsSec - travailSec - recupSeries) * wR + recupSeries * wFacile) / 1000

  // Déroulé : échauffement, séries / répétitions, récupérations, retour au calme
  const etapes = echauffement(pr, cpW)
  let h = echauffementSec(pr)
  const ajouter = (dureeSec: number, libelle: string, w?: number, effort?: boolean) => {
    etapes.push({ debutSec: h, dureeSec, libelle, ...(w !== undefined ? { w } : {}), ...(effort ? { ...(w ? plage(w, f.famille) : {}), cadence: cadenceDe(f.famille) } : {}) })
    h += dureeSec
  }
  const recupSerie = f.recupSerieSec ?? 0
  for (let si = 1; si <= pa.series; si++) {
    const effort = (dureeSec: number, w: number, libelle: string): SousEtape => ({ dureeSec, libelle, w, ...plage(w, f.famille), cadence: cadenceDe(f.famille) })
    const relances = f.famille === 'relances'
    if (f.continu) {
      ajouter(pa.reps * (t + f.recupSec), relances
        ? `Bloc ${si}/${pa.series} : ${enMin(pa.reps * (t + f.recupSec))} à ${wR} W avec une relance de ${enDuree(t)} à ${wT} W toutes les ${enDuree(t + f.recupSec)}`
        : `Bloc ${si}/${pa.series} : ${pa.reps} × (${enDuree(f.recupSec)} à ${wR} W puis ${enDuree(t)} à ${wT} W), sans pause`, wT, true)
      etapes[etapes.length - 1].repetition = { fois: pa.reps, etapes: [effort(f.recupSec, wR, relances ? 'Fond' : 'Sous la CP'), relances ? { dureeSec: t, libelle: 'Relance', w: wT, cadence: CADENCE_VO2 } : effort(t, wT, 'Au-dessus')] }
    } else if (f.aFond) {
      const bloc = pa.reps * t + (pa.reps - 1) * f.recupSec
      ajouter(bloc, `${pa.series > 1 ? `Série ${si}/${pa.series} : ` : ''}${pa.reps} × ${enDuree(t)} à fond, ${enDuree(f.recupSec)} très facile entre`, undefined, true)
      etapes[etapes.length - 1].repetition = {
        fois: pa.reps, derniere: 1,
        etapes: [{ dureeSec: t, libelle: 'Sprint à fond', cadence: CADENCE_SPRINT }, { dureeSec: f.recupSec, libelle: 'Très facile', w: wR }],
      }
    } else if (f.famille === 'vo2-courts') {
      const bloc = pa.reps * t + (pa.reps - 1) * f.recupSec
      ajouter(bloc, `Série ${si}/${pa.series} : ${pa.reps} × (${enDuree(t)} à ${wT} W puis ${enDuree(f.recupSec)} à ${wR} W)`, wT, true)
      etapes[etapes.length - 1].repetition = { fois: pa.reps, etapes: [effort(t, wT, 'Effort'), { dureeSec: f.recupSec, libelle: 'Récup', w: wR }], derniere: 1 }
    } else {
      for (let ri = 1; ri <= pa.reps; ri++) {
        ajouter(t, `${pa.reps > 1 ? `Répétition ${ri}/${pa.reps}` : 'Bloc'} : ${enMin(t)} régulier`, wT, true)
        if (ri < pa.reps) ajouter(f.recupSec, 'Récupération, pédale souple', wR)
      }
    }
    if (si < pa.series) ajouter(recupSerie, 'Récupération entre séries, pédale souple', wFacile)
  }
  RETOURS[pr].forEach(([d, x, libelle]) => ajouter(d, libelle, arrondi5(cpW * x)))

  let titre: string
  let corps: string
  if (f.aFond) {
    titre = `${pa.series > 1 ? `${pa.series} × ` : ''}${pa.reps} sprints de ${enDuree(t)}`
    corps = `${pa.series > 1 ? `${pa.series} séries de ` : ''}${pa.reps} × ${enDuree(t)} à fond (allure libre), ${enDuree(f.recupSec)} très facile entre${pa.series > 1 ? `, ${enMin(recupSerie)} facile entre les séries` : ''}`
  } else if (f.famille === 'relances') {
    titre = `${pa.series} × ${enMin(pa.reps * (t + f.recupSec))} à relances`
    corps = `${pa.series} × ${enMin(pa.reps * (t + f.recupSec))} à ${wR} W avec ${pa.reps} relances de ${enDuree(t)} à ${wT} W, ${enMin(recupSerie)} facile entre les blocs`
  } else if (f.continu) {
    titre = `${pa.series} × ${pa.reps} cycles over-unders`
    corps = `${pa.series} × [${pa.reps} × (${enDuree(f.recupSec)} à ${wR} W + ${enDuree(t)} à ${wT} W)], ${enMin(recupSerie)} facile entre les blocs`
  } else if (f.famille === 'vo2-courts') {
    titre = `${pa.series} × ${pa.reps} × ${f.nom}`
    corps = `${pa.series} séries de ${pa.reps} × (${enDuree(t)} à ${wT} W / ${enDuree(f.recupSec)} à ${wR} W), ${enMin(recupSerie)} facile entre les séries`
  } else if (pa.reps === 1 && pa.series === 1) {
    titre = `${enMin(t)} ${f.nom}`
    corps = `${enMin(t)} à ${wT} W`
  } else {
    titre = `${pa.reps} × ${enMin(t)} ${f.famille === 'seuil' ? 'seuil' : f.nom.replace(/^intervalles de .*/, 'VO2')}`
    corps = `${pa.reps} × ${enMin(t)} à ${wT} W, ${enMin(f.recupSec)} à ${wR} W entre`
  }
  const limite = wT < wPrevu
  const detail = `Échauffement ${enMin(echauffementSec(pr))} · ${corps} · Retour au calme ${enMin(retourSec(pr))}${limite ? ` · Watts ramenés de ${wPrevu} à ${wT} W : sinon chaque effort viderait presque toute ta réserve au-dessus de la CP (W')` : ''}`
  return {
    titre, detail, dureeMin: Math.round(totalSec / 60), kj: Math.round(kj),
    velo: { famille: f.famille, formatId: f.id, palier: typeof palier === 'number' ? palier : undefined, structure: pa, ...(f.aFond ? {} : { cibleW: wT }), cpW, ...(limite ? { wPrimeKj } : {}), etapes },
  }
}

/**
 * Test CP le même jour (1/12/2026, choix de Titouan, relu) : 3′ à fond, 30′ très facile, 12′ à fond. Le 3′ d'abord : il
 * fatigue moins le 12′ que l'inverse ; 30′ de récupération entre les efforts (Karsten 2015). Deux points suffisent au
 * modèle de CP, à environ 4 % près (Karsten 2014 : un test sur route garde une CP juste, le W′ moins). Le 7′ est retiré.
 * `court` n'est plus utilisé (gardé pour les anciennes saisons).
 */
export function construireTest(cpW: number, _court = false): SeanceConstruite {
  const facile = arrondi5(cpW * 0.45)
  const etapes: Etape[] = []
  let h = 0
  const ajouter = (dureeSec: number, libelle: string, w?: number) => {
    etapes.push({ debutSec: h, dureeSec, libelle, w })
    h += dureeSec
  }
  ajouter(600, 'Échauffement progressif', arrondi5(cpW * 0.55))
  ajouter(60, "Éveil : 1' soutenu", arrondi5(cpW * 1.1))
  ajouter(240, 'Facile', facile)
  ajouter(60, "Éveil : 1' soutenu", arrondi5(cpW * 1.1))
  ajouter(240, 'Facile', facile)
  const efforts = [3, 12]
  efforts.forEach((m, i) => {
    ajouter(m * 60, `EFFORT ${m}' À FOND : ${m >= 12 ? 'départ prudent, régulier, finis fort' : 'tout donner, régulier'}`)
    ajouter(i < efforts.length - 1 ? 1800 : 600, i < efforts.length - 1 ? 'Récupération très facile (30\' : indispensable pour un test juste)' : 'Retour au calme', facile)
  })
  const travail = efforts.reduce((a, m) => a + m * 60 * cpW * (m >= 12 ? 1.02 : m >= 7 ? 1.1 : 1.25), 0)
  return {
    titre: "Test CP 3' + 12'",
    detail: "Note la puissance moyenne de chaque effort, puis Réglages → Vélo → Calculer depuis mon test : zones et watts recalés.",
    dureeMin: Math.round(h / 60),
    kj: Math.round((1200 * cpW * 0.6 + travail + (h - 1200 - efforts.reduce((a, m) => a + m * 60, 0)) * cpW * 0.45) / 1000),
    velo: { famille: 'test', etapes },
  }
}

// ——— Phases et choix de la séance ———

export interface Phase {
  debut: string
  type: TypePhase
}

/** Phase d'une semaine et numéro de la semaine dans la phase (0 = première). */
function phaseDe(lundi: string, phases: Phase[]) {
  const triees = [...phases].sort((a, b) => a.debut.localeCompare(b.debut))
  // Aucune phase (données abîmées) : entretien, plutôt qu'une erreur qui bloquait toute la génération
  if (!triees.length) return { phase: { debut: lundi, type: 'entretien' as TypePhase }, semaine: 0 }
  const phase = [...triees].reverse().find((ph) => ph.debut <= lundi) ?? triees[0]
  const semaine = Math.max(0, Math.floor((Date.parse(lundi) - Date.parse(phase.debut)) / (7 * 86_400_000)))
  return { phase, semaine }
}

/**
 * Saisons calculées (forme Chauvin) : la séance dépend de la phase, de la semaine dans la phase et du rang
 * (0 = 1re séance intensive de la semaine, 1 = 2e). Relu le 6/11/2026 :
 *  - tirer le seuil : 5 × 5 → 5 × 6 → 4 × 8 juste au-dessus de la CP (VTT XCO/XCC : intervalles d'Inoue, même stimulus) ;
 *    2e séance : seuil ;
 *  - allonger le seuil : 4 × 10 → 3 × 15 → 2 × 25 → 2 × 30 (XCO/XCC : seuil, relances 1 fois sur 3) ;
 *    rappel 30/15 léger toutes les 3 semaines pour garder la puissance 5' (Spiering 2021) ; 2e séance : tirer le seuil ;
 *  - fin de prépa : VO2 (VTT : sprints de 30" en séries et Inoue) ; 2e séance : sweet spot les 2 premières semaines,
 *    VO2 la 3e.
 * Retourne undefined pour les autres phases (cycles classiques).
 */
/** Type de course sur route : course en ligne (FFC, UFOLEP, critérium) ou cyclosportive / longue distance. */
export type TypeCourse = 'en-ligne' | 'cyclo'

// ——— Placement dans la semaine ———

interface Occupation {
  date: string
  /** Séance dure (seuil 60 et au-dessus, test, compétition) */
  dure: boolean
}

interface Placement {
  intensite?: string
  long?: string
  z2: string[]
}

interface OptionsPlacement {
  competitions?: string[]
  /** Jours sans séance dure après une course (2 : le lendemain seulement), le même pour toutes ou par course */
  delaiApresCourse?: number | ((course: string) => number)
  dateTest?: string
  /** Faut-il encore placer la séance d'intensité / la sortie longue (déjà faites sinon) ? */
  intensite?: boolean
  long?: boolean
  /** Nombre de séances Z2 (hors sortie longue) à placer */
  nZ2?: number
  /**
   * Séances vélo qu'on peut encore ajouter cette semaine : tes jours vélo de la semaine type moins les séances déjà là
   * (faites, déplacées, rattrapées). 26/11/2026 (demande de Titouan) : jamais plus de séances que de jours vélo
   */
  maxSeances?: number
}

/**
 * Place les séances vélo sur les jours libres :
 *  - jamais deux séances le même jour ;
 *  - la séance d'intensité jamais la veille ni le lendemain d'une séance dure (course) ;
 *  - ni dans les 2 jours avant une compétition, ni avant la fin du délai qui la suit (le lendemain au moins).
 */
export function placer(semaine: string[], roles: Role[], autres: Occupation[], indispos: Set<string>, aPartirDe: string, o: OptionsPlacement = {}): Placement {
  const competitions = o.competitions ?? []
  const pris = new Set(autres.map((x) => x.date))
  const libre = (d: string) => d >= aPartirDe && !indispos.has(d) && !pris.has(d)
  const dur = new Set(autres.filter((x) => x.dure).map((x) => x.date))
  const procheDur = (d: string) =>
    dur.has(decaler(d, -1)) || dur.has(decaler(d, 1)) || procheCourse(d, competitions, o.delaiApresCourse)
  const role = (d: string) => roles[semaine.indexOf(d)]
  const utilises = new Set<string>()
  const reste = () => (o.maxSeances === undefined ? Infinity : o.maxSeances - utilises.size)
  // Un jour sans vélo de ta semaine type (repos, renfo) ne sert que s'il reste des sorties à placer sous ton nombre de
  // jours vélo (26/11/2026) ; tes jours vélo restent toujours utilisables
  const prendre = (d?: string) => (d && (role(d)?.startsWith('velo') || reste() > 0) ? (utilises.add(d), d) : undefined)

  // 26/11/2026 : une seule place pour une séance de plus et la sortie longue est encore à faire : elle passe avant
  // (sinon une séance de plus prenait la dernière place et la sortie longue sautait)
  const longDabord = o.maxSeances !== undefined && o.maxSeances <= 1 && o.long !== false
  let long: string | undefined
  const weekend = (d: string) => semaine.indexOf(d) >= 5
  const placerLong = () => (o.long === false ? undefined : prendre(
    semaine.find((d) => role(d) === 'velo-long' && libre(d) && !utilises.has(d)) ??
      semaine.find((d) => weekend(d) && libre(d) && !utilises.has(d)),
  ))
  if (longDabord) long = placerLong()
  let intensite: string | undefined
  if (o.intensite !== false) {
    if (o.dateTest && semaine.includes(o.dateTest) && libre(o.dateTest)) intensite = prendre(o.dateTest)
    else {
      // Jour prévu d'abord, puis les autres jours vélo de semaine, puis n'importe quel jour libre (sauf celui de la sortie longue)
      const ordre = [
        ...semaine.filter((d) => role(d) === 'velo-dur'),
        ...semaine.filter((d) => role(d) === 'velo-z2'),
        ...semaine.filter((d) => !['velo-dur', 'velo-z2', 'velo-long'].includes(role(d))),
      ]
      intensite = prendre(ordre.find((d) => libre(d) && !procheDur(d) && !utilises.has(d)))
    }
  }

  if (!longDabord) long = placerLong()
  const z2: string[] = []
  const nZ2 = (o.nZ2 ?? roles.filter((r) => r === 'velo-z2').length) + (o.intensite !== false && !intensite ? 1 : 0) + (o.long !== false && !long ? 1 : 0)
  const candidats = [
    // Les jours Z2 d'abord, puis un jour « dur » resté libre (2e jour dur, ou semaine de course sans intensité)
    ...semaine.filter((d) => role(d) === 'velo-z2'),
    ...semaine.filter((d) => role(d) === 'velo-dur'),
    ...semaine.filter((d) => !['velo-dur', 'velo-z2'].includes(role(d))),
  ]
  for (const d of candidats) {
    if (z2.length >= nZ2) break
    if (!role(d)?.startsWith('velo') && reste() <= 0) continue
    if (libre(d) && !utilises.has(d)) z2.push(prendre(d)!)
  }
  return { intensite, long, z2: z2.sort() }
}
export interface ReponsesNiveau {
  /** Depuis combien de temps tu roules au moins 2 fois par semaine, sans arrêt de plus de 2 mois */
  anciennete?: string
  /** Heures de vélo par semaine en moyenne ces 3 derniers mois */
  heuresRecentes?: string
  /** Déjà suivi un plan avec des intervalles pendant au moins 6 semaines */
  intervalles?: boolean
  /** Ancienne réponse (Débutant, Intermédiaire…), gardée tant que les 3 questions ne sont pas remplies */
  niveau?: string
}

/**
 * Courses : niveaux A / B / C (relecture du 9/11/2026). Le classement vient de Friel (convention d'entraîneur, sans
 * étude) ; A = course principale (saison construite autour) ; B = importante : semaine allégée d'environ un tiers en
 * gardant les watts et le nombre de sorties (Bosquet 2007, Wang 2023 : −41 à −60 % de volume sur les affûtages, même
 * de 7 jours ou moins ; −35 % = choix prudent) ; C = pour s'entraîner : semaine normale. Dans tous les cas la course
 * est la séance dure de la semaine (Metcalfe 2017, Sanders 2019 : les courses sont plus intenses que l'entraînement).
 */
type NiveauCourse = 'A' | 'B' | 'C'
/** Type d'épreuve d'une course (sa discipline ; route : en ligne ou cyclosportive) */
export type Epreuve = 'en-ligne' | 'cyclo' | 'xco' | 'xcc' | 'xcm'
export interface Competition {
  date: string
  nom: string
  niveau?: NiveauCourse
  epreuve?: Epreuve
  distanceKm?: number
  deniveleM?: number
  /** Durée donnée par l'athlète (min) : remplace l'estimation */
  dureeMin?: number
  /** Cols du parcours (option) : longueur, pente moyenne, position dans la course */
  cols?: Col[]
}
export interface Col { longueurKm: number; pentePct: number; aKm?: number }

/** Épreuve par défaut d'une course sans précision : celle de ta discipline visée. */
export const epreuveDe = (discipline: Discipline, typeCourse?: 'en-ligne' | 'cyclo'): Epreuve =>
  discipline === 'route' ? (typeCourse === 'en-ligne' ? 'en-ligne' : 'cyclo') : discipline === 'xco' || discipline === 'xcc' || discipline === 'xcm' ? discipline : 'xco'

/** Écart entre deux courses B (jours) et zone avant la A où une course devient C : choix d'entraîneur. */
const ECART_B_JOURS = 21
const AVANT_A_JOURS = 10

/**
 * Niveau effectif de chaque course (par date) :
 *  - sans niveau (anciennes données) : la plus lointaine est la A, les autres des B ;
 *  - une course pendant la reprise, à moins de 10 jours de la A, ou à moins de 3 semaines d'une B : C.
 */
export function niveauxCourses(competitions: Competition[], phases: Phase[]): Map<string, NiveauCourse> {
  const triees = [...competitions].sort((a, b) => a.date.localeCompare(b.date))
  const aExplicite = triees.some((c) => c.niveau === 'A')
  const brut = (c: Competition, i: number): NiveauCourse => c.niveau ?? (!aExplicite && i === triees.length - 1 ? 'A' : 'B')
  const datesA = triees.filter((c, i) => brut(c, i) === 'A').map((c) => c.date)
  const jours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
  const res = new Map<string, NiveauCourse>()
  let derniereB: string | undefined
  let derniereA: string | undefined
  let nA = 0
  triees.forEach((c, i) => {
    let n = brut(c, i)
    // Une A trop proche de la précédente (moins de 3 semaines) ou au-delà de 4 A : comptée comme une B
    if (n === 'A' && derniereA && (jours(derniereA, c.date) < 21 || nA >= 4)) n = 'B'
    if (n === 'A') { derniereA = c.date; nA++ }
    if (n !== 'A') {
      const reprise = phases.length > 0 && phaseDe(c.date, phases).phase.type === 'reprise'
      const procheA = datesA.some((a) => a > c.date && jours(c.date, a) < AVANT_A_JOURS)
      const procheB = !!derniereB && jours(derniereB, c.date) < ECART_B_JOURS
      if (n === 'B' && (reprise || procheA || procheB)) n = 'C'
    }
    if (n === 'B') derniereB = c.date
    res.set(c.date, n)
  })
  return res
}

/** Jour bloqué pour une séance dure : les 2 jours avant une course, ou avant la fin du délai qui suit. */
function procheCourse(d: string, competitions: string[], delai: number | ((course: string) => number) = 2) {
  const delaiDe = (c: string) => (typeof delai === 'number' ? delai : delai(c))
  return competitions.some((c) => c === decaler(d, 1) || c === decaler(d, 2) || Array.from({ length: Math.max(0, delaiDe(c) - 1) }, (_, k) => decaler(d, -(k + 1))).includes(c))
}

/** Course déjà faite qui sert à caler les vitesses (donnée à la main, ou course prévue puis importée). */
export interface CourseReference { epreuve: Epreuve; distanceKm: number; deniveleM: number; dureeMin: number; date?: string }


/** Durée d'un col (min) à une puissance donnée, vélo compris (+9 kg). */
const dureeCol = (c: Col, puissanceW: number, poidsKg: number) =>
  montee(c.longueurKm, c.longueurKm * c.pentePct * 10, poidsKg + 9, puissanceW).tempsSec / 60

/**
 * Watts cibles de chaque col pour faire la course « à 100 % théorique » (relecture du 10/11/2026 ; monter un peu plus
 * fort qu'à plat fait gagner du temps : Atkinson 2007, Cangley 2011 ; les watts baissent avec la fatigue : Mateo-March
 * 2022, Clark 2019 ; coefficients = choix d'entraîneur) :
 *   cible = CP × k0(durée du col) × m(durée de l'épreuve, 1 pour le dernier col) × f(kJ/kg déjà faits),
 *   k0 : < 10 min 1,00 · 10-20 0,95 · 20-40 0,92 · 40-60 0,90 · > 60 0,88 ; m : ≤ 4 h 1,00 · 4-6 h 0,97 · > 6 h 0,94 ;
 *   f = max(0,88 ; 1 − 0,02 par 10 kJ/kg) ; jamais au-dessus de la puissance tenable, ni de la CP au-delà de 20 min.
 * Travail avant le col : temps écoulé (position / distance × durée de la course) à environ 70 % de la CP.
 */
export function ciblesCols(o: { cols: Col[]; distanceKm?: number; dureeMin: number; cpW: number; wPrimeKj?: number; poidsKg?: number }) {
  const poids = o.poidsKg ?? 70
  const wPrime = o.wPrimeKj ?? 15
  const k0 = (min: number) => (min < 10 ? 1 : min < 20 ? 0.95 : min < 40 ? 0.92 : min < 60 ? 0.9 : 0.88)
  const m = o.dureeMin <= 240 ? 1 : o.dureeMin <= 360 ? 0.97 : 0.94
  const tries = o.cols.map((c, i) => ({ c, i })).sort((a, b) => (a.c.aKm ?? a.i) - (b.c.aKm ?? b.i))
  return tries.map(({ c, i }, rang) => {
    const avantMin = c.aKm !== undefined && o.distanceKm ? (c.aKm / o.distanceKm) * o.dureeMin : (rang / Math.max(1, tries.length)) * o.dureeMin
    const kjKg = (avantMin * 60 * 0.7 * o.cpW) / 1000 / poids
    const f = Math.max(0.88, 1 - 0.02 * (kjKg / 10))
    const mCol = rang === tries.length - 1 ? 1 : m
    // La durée dépend de la puissance : 3 passes suffisent à se stabiliser
    let w = o.cpW * 0.9
    for (let k = 0; k < 3; k++) {
      const duree = dureeCol(c, w, poids)
      w = o.cpW * k0(duree) * mCol * f
      w = Math.min(w, puissanceTenable(duree * 60, o.cpW, wPrime), duree > 20 ? o.cpW : Infinity)
    }
    return { index: i, col: c, watts: Math.round(w / 5) * 5, minutes: Math.round(dureeCol(c, w, poids)), kjKgAvant: Math.round(kjKg), dernier: rang === tries.length - 1 }
  })
}
