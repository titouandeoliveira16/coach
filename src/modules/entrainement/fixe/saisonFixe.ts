import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { enregistrer, supprimer } from '../../../core/stockage'
import { plage, type Etape, type SeanceVelo, type SousEtape } from '../../../metrics/programme'
import type { SeanceForce } from '../muscu/force'
import type { ReglagesEntrainement, SeancePrevue, TypeSeance, ZoneVelo } from '../types'

/**
 * Saison fixe (2/12/2026, choix de Titouan) : la saison est écrite et vérifiée à la main (outils/saison-fixe), puis
 * importée depuis un fichier privé (le dépôt est public : aucune valeur personnelle ici). Quand elle existe, le moteur
 * ne recalcule plus rien pour ce compte : l'appli écrit les séances prévues depuis le fichier, et seul le feu du jour
 * adapte la séance du jour. Les watts sont donnés pour `cpRef` et recalés sur ta CP actuelle après un test.
 */
type TypeJourFixe = 'z2' | 'long' | 'dur' | 'sv1' | 'test' | 'course' | 'ouv' | 'muscu' | 'repos' | 'fait'
export interface JourFixe {
  t: TypeJourFixe
  titre: string
  min?: number
  kj?: number
  det: string[]
  /** Segments : [minutes, watts pour cpRef] ; 600 W ou plus = à fond */
  seg: [number, number][]
  /** Z2 suivie de la muscu (semaines où la longue du dimanche est dure) */
  muscuAvec?: boolean
}
export interface SemaineFixe {
  lundi: string
  bloc: string
  type: string
  note?: string | null
  jours: JourFixe[]
  min?: number
  kj?: number
  facile?: number
  cat?: Record<string, number>
}
export interface SaisonFixe {
  version: 1
  /** CP pour laquelle les watts sont écrits */
  cpRef: number
  /** Repères écrits avec la saison (watts pour cpRef) : sv1W = ton 1er seuil, haut de ta Z2 */
  reperes?: { sv1W?: number }
  semaines: SemaineFixe[]
}

export const CLE_SAISON_FIXE = 'saison-fixe'
const A_FOND_W = 600

/** Repères 10″ · 30″ · 1′ : écrits avec des watts (pour la charge) mais ce sont des efforts à fond (audit du 13/12/2026) :
 *  dans une séance « repères à fond », un effort d'une minute au plus au-dessus de 130 % de la CP s'affiche « à fond ». */
export function normaliserSaison(s: SaisonFixe): SaisonFixe {
  const aFond = (j: JourFixe): JourFixe => /repères à fond/i.test(j.titre)
    ? { ...j, seg: j.seg.map(([m, w]) => (m <= 1 && w > 1.3 * s.cpRef && w < A_FOND_W ? [m, A_FOND_W + 50] : [m, w]) as [number, number]) }
    : j
  return { ...s, semaines: s.semaines.map((w) => ({ ...w, jours: w.jours.map(aFond) })) }
}

async function lireSaisonFixe() {
  const v = (await db.reglages.get(CLE_SAISON_FIXE))?.valeur as SaisonFixe | undefined
  return v?.semaines?.length ? normaliserSaison(v) : undefined
}

/** Contrôle d'un fichier importé : lève une erreur lisible si quelque chose manque. */
export function verifierSaisonFixe(s: unknown): SaisonFixe {
  const f = s as Partial<SaisonFixe>
  if (!f || typeof f.cpRef !== 'number' || f.cpRef < 50 || !Array.isArray(f.semaines) || !f.semaines.length) throw new Error('Saison fixe : CP de référence et semaines attendues.')
  for (const w of f.semaines) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.lundi) || new Date(`${w.lundi}T12:00:00`).getDay() !== 1) throw new Error(`Saison fixe : « ${w.lundi} » n'est pas un lundi.`)
    if (!Array.isArray(w.jours) || w.jours.length !== 7) throw new Error(`Saison fixe : la semaine du ${w.lundi} doit avoir 7 jours.`)
  }
  const sv1W = Number(f.reperes?.sv1W)
  return { version: 1, cpRef: f.cpRef, ...(sv1W > 0 && sv1W < f.cpRef ? { reperes: { sv1W } } : {}), semaines: f.semaines }
}

/** 1er seuil de la saison (watts pour cpRef) : le repère écrit, sinon le plus long bloc d'une séance « 1er seuil » à venir. */
export function sv1DeLaSaison(s: SaisonFixe, jour: string): number | undefined {
  if (s.reperes?.sv1W) return s.reperes.sv1W
  for (const w of s.semaines) {
    for (const [n, j] of w.jours.entries()) {
      if (j.t !== 'sv1' || decalerJour(w.lundi, n) < jour) continue
      const blocs = j.seg.filter(([m, x]) => m >= 10 && x < A_FOND_W && x < s.cpRef)
      if (blocs.length) return blocs.reduce((a, b) => (b[0] > a[0] ? b : a))[1]
    }
  }
  return undefined
}

/** Zones vélo dont la limite Z2 / Z3 suit le 1er seuil de la saison (9/12/2026, demande de Titouan). */
export function zonesAvecSv1(zones: ZoneVelo[], sv1: number): ZoneVelo[] {
  if (zones.length < 3 || !(sv1 > (zones[1].wMin ?? 0)) || !(sv1 + 1 < (zones[2].wMax ?? Infinity))) return zones
  if (zones[1].wMax === sv1 && zones[2].wMin === sv1 + 1) return zones
  return zones.map((z, i) => (i === 1 ? { ...z, wMax: sv1 } : i === 2 ? { ...z, wMin: sv1 + 1 } : z))
}

const arrondi5 = (n: number) => Math.round(n / 5) * 5

/**
 * Watts écrits dans le texte d'une séance (« 3 × 15′ à 175 W », « 190-205 W ») recalés sur la CP actuelle, comme ceux
 * du déroulé (7/12/2026, demande de Titouan) : plus besoin de réécrire la saison quand la CP change.
 */
export function recalerTexte(texte: string, k: number) {
  if (k === 1) return texte
  return texte.replace(/(\d+)(?:\s*([-–])\s*(\d+))?(\s?W)(?![′'\w])/g, (_t, a: string, tiret?: string, b?: string, w?: string) =>
    `${arrondi5(Number(a) * k)}${b ? `${tiret === '–' ? '–' : '-'}${arrondi5(Number(b) * k)}` : ''}${w}`)
}

/** Famille de la séance (pour le feu orange, l'envoi et le contrôle des blocs) selon son type et son titre. */
function familleDe(j: JourFixe): SeanceVelo['famille'] {
  if (j.t === 'long') return 'z2-long'
  if (j.t === 'test') return 'test'
  if (j.t === 'course') return 'course'
  if (j.t !== 'dur') return 'z2'
  if (/sprint/i.test(j.titre)) return 'sprints'
  if (/shuttling/i.test(j.titre)) return 'seuil-variable'
  if (/VO2max ·/.test(j.titre)) return 'vo2-longs'
  if (/VO2|30\/15|40\/20|Mixte/.test(j.titre)) return 'vo2-courts'
  if (/tiré/.test(j.titre)) return 'seuil-plus'
  if (/Sweet spot|Long col/.test(j.titre)) return 'sweet-spot'
  return 'seuil'
}

/** Nom d'une étape selon ses watts (en part de la CP), pour le déroulé et l'envoi à Zwift / Garmin. */
function libelleDe(w: number, cp: number, echauffement: boolean) {
  if (w >= A_FOND_W) return 'Sprint à fond'
  if (echauffement) return 'Échauffement'
  const p = w / cp
  if (p > 1.05) return 'Effort au-dessus de la CP'
  if (p > 0.92) return 'Seuil'
  if (p > 0.85) return 'Sweet spot'
  if (p > 0.77) return 'Rythme des cols'
  if (p > 0.72) return '1er seuil'
  if (p > 0.58) return 'Z2'
  return 'Souple'
}

/** Nombre de segments d'échauffement : standard (5′ + 3 × 2′ à la CP) ou mise en route simple. */
function nEchauffement(j: JourFixe) {
  const s = j.seg
  if (j.t !== 'dur' && j.t !== 'test') return 0
  if (s.length > 2 && s[0][0] === 5 && s[1][0] === 2) return 7
  return 2
}

const temps = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}′${sec % 60 ? String(sec % 60).padStart(2, '0') : ''}` : `${sec}″`)
const pareil = (a: Etape, b: Etape) => a.dureeSec === b.dureeSec && a.w === b.w && a.libelle === b.libelle

/**
 * Boucles (3/12/2026, demande de Titouan) : les blocs qui se répètent à l'identique deviennent une seule étape répétée
 * (« 3 × (15′ à 175 W + 3′ à 155 W) »), dans le déroulé comme dans l'envoi à Zwift, Garmin et iGPSPORT. La dernière
 * répétition peut s'arrêter avant la fin du bloc (pas de récupération après le dernier effort).
 */
function grouper(entree: Etape[]): Etape[] {
  const plats = entree.map((e) => ({ ...e }))
  const out: Etape[] = []
  let i = 0
  while (i < plats.length) {
    let meilleur = { L: 0, fois: 0, part: 0, couvre: 1 }
    for (let L = 1; L <= 6 && i + L <= plats.length; L++) {
      let k = 1
      while (i + (k + 1) * L <= plats.length && Array.from({ length: L }, (_, x) => pareil(plats[i + x], plats[i + k * L + x])).every(Boolean)) k++
      let part = 0
      while (part < L - 1 && i + k * L + part < plats.length && pareil(plats[i + part], plats[i + k * L + part])) part++
      const fois = k + (part ? 1 : 0), couvre = k * L + part
      // Au moins deux répétitions complètes (sinon « 2 × (tout le corps de séance) »)
      // ou un bloc entier suivi du même bloc sans sa récup (« 2 × (20′ + 5′), sans la dernière récup »)
      // Une boucle commence par l'effort : pas de « 2 × (1′ souple + 9′) » quand il n'y a qu'un bloc et sa moitié
      const effortDabord = plats[i].w === undefined || plats.slice(i, i + L).every((e) => e.w !== undefined && e.w <= plats[i].w!)
      if ((k >= 2 || (L >= 2 && part === L - 1 && effortDabord)) && couvre >= 3 && couvre > meilleur.couvre) meilleur = { L, fois, part, couvre }
    }
    if (!meilleur.L) { out.push(plats[i]); i++; continue }
    const { L, couvre } = meilleur
    let { fois, part } = meilleur
    let sous = plats.slice(i, i + L)
    let suite = i + couvre
    // Séries complètes (3/12/2026, demande de Titouan) : « 3 × (15′ + 3′) » plutôt que « 2 × (15′ + 3′) » puis 15′ seul,
    // que Zwift et Intervals découpaient mal.
    if (part) {
      // 1) La récup manquante de la dernière série est prise sur les étapes faciles qui suivent (Z2, retour au calme),
      //    au plus 1 minute de plus sur la séance
      const effortMax = Math.max(...sous.map((e) => e.w ?? A_FOND_W))
      let manque = sous.slice(part).reduce((t, e) => t + e.dureeSec, 0)
      const repris: Etape[] = []
      let j = suite
      while (manque > 60 && j < plats.length && plats[j].w !== undefined && plats[j].w! < effortMax) {
        const pris = Math.min(manque, plats[j].dureeSec)
        manque -= pris
        if (plats[j].dureeSec - pris >= 60) repris.push({ ...plats[j], dureeSec: plats[j].dureeSec - pris })
        j++
      }
      if (manque <= 60) {
        plats.splice(suite, j - suite, ...repris)
        part = 0
      } else if (fois - 1 >= 2 && (sous[part].w === undefined || sous.every((e) => e.w !== undefined && e.w <= sous[part].w!))) {
        // 2) Sinon, la boucle commence à l'effort (sprints, Z2) : « 1′ souple » puis « 5 × (sprint + Z2 + … + 1′ souple) »,
        //    complète, même durée
        for (const e of sous.slice(0, part)) out.push(e)
        sous = [...sous.slice(part), ...sous.slice(0, part)]
        fois--
        part = 0
      }
    }
    const totalSec = sous.reduce((t, e) => t + e.dureeSec, 0) * (fois - 1) + sous.slice(0, part || L).reduce((t, e) => t + e.dureeSec, 0)
    out.push({
      debutSec: 0, dureeSec: totalSec, w: sous[0].w,
      libelle: `${fois} × (${sous.map((s) => `${temps(s.dureeSec)} ${s.w ? `à ${s.w} W` : 'à fond'}`).join(' + ')})${part ? ', sans la dernière récupération' : ''}`,
      repetition: { fois, etapes: sous.map(({ dureeSec, libelle, w, wMin, wMax }) => ({ dureeSec, libelle, ...(w ? { w } : {}), ...(wMin ? { wMin, wMax } : {}) })), ...(part ? { derniere: part } : {}) },
    })
    i = suite
  }
  // Débuts recalculés (une récup ajoutée décale la suite)
  let t = 0
  for (const e of out) { e.debutSec = t; t += e.dureeSec }
  return out
}

/**
 * Plage de watts de chaque bloc (3/12/2026) : sans elle, le contrôle bloc par bloc et les « watts par bloc » ne
 * s'affichaient jamais pour la saison fixe. Mêmes plages que le moteur : Z2 ± 5 %, 1er seuil comme le moteur (−3 %, au plus
 * +5 W), seuil −2/+3 %, sweet spot et rythme des cols ± 3 %, au-dessus de la CP −3/+5 %. Échauffement, souple, retour au
 * calme et sprints à fond : pas de plage.
 */
function plageFixe(e: Pick<SousEtape, 'libelle' | 'w'>): { wMin?: number; wMax?: number } {
  if (!e.w) return {}
  if (e.libelle === 'Z2') return plage(e.w, 'z2')
  if (e.libelle === '1er seuil') { const p = plage(e.w, 'tempo'); return { wMin: p.wMin, wMax: Math.min(p.wMax, e.w + 5) } }
  if (e.libelle === 'Seuil') return plage(e.w, 'seuil')
  if (e.libelle === 'Sweet spot') return plage(e.w, 'sweet-spot')
  if (e.libelle === 'Rythme des cols') return plage(e.w, 'tempo')
  if (e.libelle === 'Effort au-dessus de la CP') return plage(e.w, 'vo2-longs')
  return {}
}

/** Plages ajoutées aux étapes d'une séance déjà écrite (séances faites avant le 3/12/2026), sans rien changer d'autre. */
function avecPlages(etapes: Etape[]): Etape[] {
  return etapes.map((e) => ({
    ...e, ...(e.wMin ? {} : plageFixe(e)),
    ...(e.repetition ? { repetition: { ...e.repetition, etapes: e.repetition.etapes.map((x) => ({ ...x, ...(x.wMin ? {} : plageFixe(x)) })) } } : {}),
  }))
}

/** Déroulé (étapes) d'une journée, watts recalés sur la CP actuelle, répétitions regroupées. */
export function etapesDe(j: JourFixe, cpRef: number, cpW: number): Etape[] {
  return nommerBlocs(grouper(etapesAPlat(j, cpRef, cpW)), j.t, j.titre)
}

const EFFORTS = new Set(['1er seuil', 'Rythme des cols', 'Sweet spot', 'Seuil', 'Effort au-dessus de la CP'])

/**
 * Blocs montrés dans le contrôle de la séance (3/12/2026, tableau validé par Titouan) : seulement les blocs importants,
 * jamais l'échauffement, les récups ni le retour au calme.
 * 1er seuil : une ligne par bloc · sortie longue avec blocs : une ligne par bloc + « Z2 du reste » · Z2 et sortie longue :
 * une ligne « Z2 » · seuil, sweet spot, montées, rappel : une ligne par bloc · VO2max : une par effort · 30/15 : une par
 * série · lactate shuttling : le 2′ et le 8′ de chaque série · sprints, repères et test : les watts tenus à fond.
 */
function nommerBlocs(etapes: Etape[], t: TypeJourFixe, titre: string): Etape[] {
  const nom = (x: SousEtape, dansBoucle: boolean, effortsBoucle: number): string | undefined => {
    const effort = EFFORTS.has(x.libelle)
    const sprint = x.libelle === 'Sprint à fond'
    if (t === 'sv1') return x.libelle === '1er seuil' ? '1er seuil {n}' : undefined
    if (t === 'z2' || t === 'long') {
      if (x.libelle === 'Z2') return t === 'long' && etapes.some((e) => EFFORTS.has(e.libelle) || e.repetition?.etapes.some((y) => EFFORTS.has(y.libelle))) ? 'Z2 du reste' : 'Z2'
      if (sprint) return /repères/.test(titre) ? `${temps(x.dureeSec)} à fond` : 'Sprints'
      // Blocs au 1er seuil de la sortie longue (26/12/2026) : « 1er seuil n », comme la séance dédiée (la dérive entre blocs les lit)
      if (effort) return /repères/.test(titre) ? `${temps(x.dureeSec)} à fond` : x.libelle === '1er seuil' ? '1er seuil {n}' : 'Bloc {n}'
      return undefined
    }
    if (t === 'test') return effort && x.dureeSec >= 180 ? `${temps(x.dureeSec)} à fond` : undefined
    // Ouverture : les accélérations et les sprints de la veille de course, watts tenus
    if (t === 'ouv') return sprint ? 'Sprints' : effort ? 'Accélérations' : undefined
    if (t !== 'dur') return undefined
    if (sprint) return 'Série {s}'
    if (!effort) return undefined
    if (x.dureeSec < 60) return dansBoucle ? 'Série {s}' : undefined
    if (/Lactate/.test(titre) || effortsBoucle > 1) return `Série {n} · ${temps(x.dureeSec)}`
    if (/VO2/.test(titre)) return 'Effort {n}'
    return 'Bloc {n}'
  }
  // À fond (sprints, repères, test) : pas de plage, ce sont les watts tenus
  const poser = <T extends SousEtape>(x: T, dansBoucle: boolean, effortsBoucle: number): T => {
    const n = nom(x, dansBoucle, effortsBoucle)
    if (!n) return x
    const sansPlage = n === 'Sprints' || n === 'Accélérations' || n.endsWith('à fond') || (n === 'Série {s}' && x.w === undefined)
    const { wMin: _a, wMax: _b, ...reste } = x
    return { ...(sansPlage ? reste : x), controle: n } as T
  }
  return etapes.map((e) => {
    if (!e.repetition) return poser(e, false, 0)
    const efforts = e.repetition.etapes.filter((x) => EFFORTS.has(x.libelle) && x.dureeSec >= 60).length
    return { ...e, repetition: { ...e.repetition, etapes: e.repetition.etapes.map((x) => poser(x, true, efforts)) } }
  })
}

/** Type de journée d'une séance déjà écrite (pour nommer les blocs des séances faites avant le 3/12/2026). */
function typeDeLaPrevue(p: SeancePrevue): TypeJourFixe {
  const v = p.velo
  if (v?.famille === 'test') return 'test'
  if (v?.formatId === 'sv1-dedie') return 'sv1'
  if (v?.formatId === 'ouverture') return 'ouv'
  if (p.longue) return 'long'
  if (p.intensite === 'haute') return 'dur'
  return 'z2'
}

function etapesAPlat(j: JourFixe, cpRef: number, cpW: number): Etape[] {
  const k = cpW / cpRef
  const nEch = nEchauffement(j)
  let t = 0
  return j.seg.map(([m, w], i) => {
    const dureeSec = Math.round(m * 60)
    const libelle = i === 0 && nEch === 0 && w < A_FOND_W ? 'Mise en route' : i === j.seg.length - 1 && i > 0 && w < 0.7 * cpRef ? 'Retour au calme' : libelleDe(w, cpRef, i < nEch)
    const e: Etape = { debutSec: t, dureeSec, libelle }
    if (w < A_FOND_W) e.w = k === 1 ? w : arrondi5(w * k)
    Object.assign(e, plageFixe(e))
    t += dureeSec
    return e
  })
}

/** Exercices reconnus dans le texte de la saison (« Squat barre 4 × 5 ») : ceux de l'appli, avec leurs explications. */
const NOMS_EXOS: [RegExp, string][] = [[/bulgare/i, 'bulgare'], [/squat/i, 'squat'], [/soulev/i, 'souleve'], [/mollet/i, 'mollets1'], [/gainage|planche/i, 'planche']]
/**
 * Mollets et gainage écrits sans séries (« Mollets, gainage ») : suivis quand même (5/12/2026, demande de Titouan),
 * mollets lestés 10 répétitions par jambe, planche 40 s ; autant de séries que le 1er exercice de la séance.
 */
const SANS_DOSE: Record<string, number> = { mollets1: 10, planche: 40 }
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
/** Z2 suivie de la muscu : la ligne « Puis muscu entretien : squat 2 × 4, … » du détail. */
const muscuApres = (j: JourFixe) => (j.t === 'z2' && (j.muscuAvec || /\+ (dernière )?muscu/i.test(j.titre)) ? j.det.find((d) => /muscu.*:/i.test(d)) : undefined)

/**
 * Séance de muscu d'un jour de la saison (3/12/2026) : exercices, séries et répétitions lus dans son détail, pour voir
 * les exercices et noter les charges. « Mêmes exercices, 2 séries » reprend la séance d'avant.
 */
export function muscuDe(j: JourFixe, avant?: SeanceForce): SeanceForce {
  const apres = muscuApres(j)
  const morceaux = (apres ? [apres.slice(apres.indexOf(':') + 1)] : j.det).flatMap((d) => d.split(/, | ; /)).map((x) => x.trim()).filter(Boolean)
  const liste: NonNullable<SeanceForce['liste']> = []
  const extras: string[] = []
  const consignes: string[] = []
  let memes = false
  let series: number | undefined
  for (const m of morceaux) {
    // « 3 × 6-8 » : fourchette, double progression (5/12/2026)
    const nombres = m.match(/(\d+)\s*[×x]\s*(\d+)(?:\s*[-–]\s*(\d+))?/)
    const id = NOMS_EXOS.find(([r]) => r.test(m))?.[1]
    if (nombres && id) { if (!liste.some((x) => x.id === id)) liste.push({ id, series: Number(nombres[1]), reps: Number(nombres[2]), ...(nombres[3] ? { repsMax: Number(nombres[3]) } : {}) }) }
    else if (id && SANS_DOSE[id] && !nombres) { if (!liste.some((x) => x.id === id)) liste.push({ id, series: 0, reps: SANS_DOSE[id] }) }
    else if (/mêmes exercices/i.test(m)) memes = true
    else if (/^\d+ séries?$/i.test(m)) series = Number(m.match(/\d+/)![0])
    else if (/réserve|échec|quand tout passe/i.test(m)) consignes.push(majuscule(m))
    else extras.push(majuscule(m))
  }
  // Séries des exercices sans dose : celles du 1er exercice (3 au plus, 2 en entretien)
  for (const x of liste) if (!x.series) x.series = Math.min(3, liste.find((y) => y.series)?.series ?? 2)
  const titre = j.titre.toLowerCase()
  const legere = /apprentissage|légère/.test(titre) || undefined
  // « Force en saison » (5/12/2026) : la charge peut encore monter, 1 séance par semaine.
  // Z2 + « muscu force » (7/12/2026) : force lourde, pas entretien (seule une ligne sans « force » vaut entretien)
  const enSaison = /en saison/i.test(titre) || /en saison/i.test(apres ?? '')
  const periode: SeanceForce['periode'] = /apprentissage/.test(titre) ? 'apprentissage' : enSaison ? 'saison' : /entretien/.test(titre) || (apres && !/force/i.test(apres)) ? (/dernière/i.test(titre) ? (avant?.periode ?? 'entretien') : 'entretien') : /légère/.test(titre) ? (avant?.periode ?? 'lourd') : 'lourd'
  // Course A dans moins de 2 semaines : « charges gardées »
  const garder = /charges gardées/i.test([j.titre, ...j.det].join(' ')) || undefined
  const base = memes && avant?.liste ? avant.liste.map((x) => ({ ...x, series: series ?? x.series })) : liste
  const reste = memes && avant?.extras ? avant.extras : extras
  return {
    periode, semaine: 1, series: base[0]?.series ?? 2, reps: base[0]?.reps ?? 5, lieu: 'maison', liste: base,
    ...(legere ? { legere } : {}), ...(garder ? { garder } : {}), ...(consignes.length ? { consigne: consignes.join('. ') } : {}), ...(reste.length ? { extras: reste } : {}),
  }
}

const TYPES: Partial<Record<TypeJourFixe, TypeSeance>> = { z2: 'Endurance', long: 'Sortie longue', sv1: 'Endurance', test: 'Test', course: 'Compétition', ouv: 'Endurance' }

/** Séances prévues d'une saison fixe (une par jour d'entraînement), watts recalés sur `cpW`. */
export function prevuesDeLaSaison(s: SaisonFixe, cpW: number): SeancePrevue[] {
  const k = cpW / s.cpRef
  const res: SeancePrevue[] = []
  let muscuAvant: SeanceForce | undefined
  for (const w of s.semaines) {
    w.jours.forEach((j, i) => {
      if (j.t === 'repos' || j.t === 'fait') return
      const date = decalerJour(w.lundi, i)
      const min = Math.round(j.min ?? j.seg.reduce((a, x) => a + x[0], 0))
      const base = { date, titre: j.titre, dureeMin: min, detail: j.det.map((d) => recalerTexte(d, k)).join(' · '), statut: 'prevue' as const, origine: 'auto' as const }
      if (j.t === 'muscu') {
        muscuAvant = muscuDe(j, muscuAvant)
        res.push({ ...base, id: `auto-${date}-muscu`, sport: 'renfo', intensite: 'moyenne', priorite: 'normale', muscu: muscuAvant })
        return
      }
      // Z2 suivie de la muscu : la muscu a sa propre séance (exercices et charges), juste après le vélo
      if (muscuApres(j)) {
        muscuAvant = muscuDe(j, muscuAvant)
        const nom = /dernière/i.test(j.titre) ? 'dernière avant la course' : muscuAvant.periode === 'saison' ? 'force en saison' : muscuAvant.periode === 'lourd' ? 'force' : 'entretien'
        res.push({ date, titre: `Muscu · ${nom} (après la Z2)`, dureeMin: 25, detail: muscuApres(j)!.replace(/^.*?:\s*/, ''), statut: 'prevue', origine: 'auto', id: `auto-${date}-muscu`, sport: 'renfo', intensite: 'moyenne', priorite: 'normale', muscu: muscuAvant })
      }
      const famille = familleDe(j)
      const dure = j.t === 'dur' || j.t === 'test' || j.t === 'course'
      const velo: SeanceVelo = {
        famille, cpW, etapes: etapesDe(j, s.cpRef, cpW), fixe: true,
        ...(j.t === 'sv1' ? { formatId: 'sv1-dedie' } : j.t === 'ouv' ? { formatId: 'ouverture' } : {}),
        ...(j.t === 'z2' || j.t === 'long' ? { cibleW: arrondi5(z2De(j) * k) } : {}),
      }
      res.push({
        ...base, id: `auto-${date}-velo`, sport: 'velo', type: dure ? (j.t === 'dur' && /VO2|30\/15|40\/20|sprint|Mixte/i.test(j.titre) ? 'Fractionné / VMA' : TYPES[j.t] ?? 'Seuil') : TYPES[j.t],
        intensite: dure ? 'haute' : j.t === 'sv1' || (j.t === 'long' && j.seg.some(([, x]) => x > 0.77 * s.cpRef && x < A_FOND_W)) ? 'moyenne' : 'basse',
        priorite: dure || j.t === 'long' ? 'cle' : 'normale', ...(j.t === 'long' ? { longue: true } : {}),
        kjPrevu: Math.round((j.kj ?? 0) * k), velo,
      })
    })
  }
  return res
}

/** Watts de Z2 d'une sortie : ceux où elle passe le plus de temps. */
function z2De(j: JourFixe) {
  const temps = new Map<number, number>()
  for (const [m, w] of j.seg) if (w < A_FOND_W) temps.set(w, (temps.get(w) ?? 0) + m)
  return [...temps].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}

/** Ce qui compte pour savoir si une séance prévue a changé (évite de réécrire 150 séances à chaque ouverture). */
const empreinte = (p: SeancePrevue) => JSON.stringify([p.date, p.titre, p.dureeMin, p.detail, p.kjPrevu, p.intensite, p.velo?.etapes, p.muscu])

/**
 * Écrit les séances de la saison fixe à partir d'aujourd'hui. Les séances faites, déplacées à la main ou ajoutées à
 * la main ne sont jamais touchées ; les anciennes séances du moteur encore à venir sont retirées.
 */
export async function appliquerSaisonFixe() {
  const s = await lireSaisonFixe()
  if (!s) return false
  const e = (await db.reglages.get('entrainement'))?.valeur as Partial<ReglagesEntrainement> | undefined
  const cpW = e?.cpW && e.cpW >= 50 ? e.cpW : s.cpRef
  const jour = aujourdhui()
  const sv1 = sv1DeLaSaison(s, jour)
  if (e?.zonesVelo?.length && sv1) {
    const zones = zonesAvecSv1(e.zonesVelo, Math.round((sv1 * cpW) / s.cpRef))
    if (zones !== e.zonesVelo) await enregistrer(db.reglages, { id: 'entrainement', valeur: { ...e, zonesVelo: zones } })
  }
  const voulues = prevuesDeLaSaison(s, cpW).filter((p) => p.date >= jour)
  const ids = new Set(voulues.map((p) => p.id))
  const existantes = await db.prevues.where('date').aboveOrEqual(jour).toArray()
  const parId = new Map((await db.prevues.bulkGet([...ids])).filter((p): p is SeancePrevue => !!p).map((p) => [p.id, p]))
  const intouchable = (p: SeancePrevue) => p.statut !== 'prevue' || !!p.deplacee || !!p.reporteeDu || !!p.rattrapageDe || !!p.modifieeMain
  let change = false
  for (const p of existantes) if (p.origine === 'auto' && !intouchable(p) && !ids.has(p.id)) { await supprimer(db.prevues, p.id); change = true }
  // Séances faites des 14 derniers jours sans plages de watts : on les ajoute, pour que leur contrôle bloc par bloc se fasse
  for (const p of await db.prevues.where('date').between(decalerJour(jour, -14), jour, true, true).toArray()) {
    const et = p.velo?.fixe ? p.velo.etapes : undefined
    if (!et?.length) continue
    const avec = nommerBlocs(avecPlages(et), typeDeLaPrevue(p), p.titre)
    if (JSON.stringify(avec) !== JSON.stringify(et)) await enregistrer(db.prevues, { ...p, velo: { ...p.velo!, etapes: avec } })
  }
  for (const p of voulues) {
    const ex = parId.get(p.id)
    // Séance déplacée (audit du 16/12/2026) : elle garde son jour, mais suit la saison et la CP (watts, déroulé, titre)
    if (ex && ex.statut === 'prevue' && (ex.deplacee || ex.rattrapageDe) && !ex.modifieeMain && !ex.reporteeDu) {
      const suivie = { ...ex, ...p, date: ex.date, deplacee: ex.deplacee, rattrapageDe: ex.rattrapageDe }
      if (empreinte(suivie) !== empreinte(ex)) { await enregistrer(db.prevues, suivie); change = true }
      continue
    }
    if (ex && (intouchable(ex) || empreinte(ex) === empreinte(p))) continue
    await enregistrer(db.prevues, ex ? { ...ex, ...p } : p)
    change = true
  }
  // Nouvelle version de la saison (ou CP changée) : les séances déjà envoyées à Zwift / la montre / le compteur sont
  // remplacées par la nouvelle version, et retirées si elles ont disparu ou changé de jour (6/12/2026, demande de Titouan)
  if (change) void import('../plan/envois').then((m) => m.mettreAJourTousEnvois()).catch(() => {})
  return true
}
