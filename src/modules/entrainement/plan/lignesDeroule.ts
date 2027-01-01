import { deplier, type Etape, type SousEtape } from '../../../metrics/programme'

/** Durée lisible : 8″, 5′, 4′22, 1 h 05. */
export function dureeCourte(sec: number) {
  const s = Math.round(sec)
  if (s < 60) return `${s}″`
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
  return `${Math.floor(s / 60)}′${s % 60 ? String(s % 60).padStart(2, '0') : ''}`
}

const intensite = (e: SousEtape) => e.w ?? Number.POSITIVE_INFINITY
const memeEtape = (a: SousEtape, b: SousEtape) => a.dureeSec === b.dureeSec && a.w === b.w && a.libelle === b.libelle
const recupTexte = (e: SousEtape) => {
  const d = dureeCourte(e.dureeSec)
  if (e.libelle === 'Z2') return `${d} de Z2`
  if (/^souple/i.test(e.libelle)) return `${d} souple`
  return e.w ? `${d} à ${e.w} W` : `${d} à fond`
}

/**
 * Une série répétée dite comme à voix haute (7/12/2026, demande de Titouan) : « 4 sprints de 8″ à fond » avec, dessous,
 * « 4′22 de Z2 entre · 1′ souple toutes les 2 », au lieu de « 2 × (1′ à 115 W + 8″ à fond + 4′22 à 155 W + …) ».
 * `effort` : la sous-étape qui donne la couleur et les watts de la ligne (jamais la récup).
 */
export function ligneRepetition(e: Etape): { titre: string; sous?: string; effort: SousEtape } {
  const rep = e.repetition!
  const { fois, etapes: sousE } = rep
  const derniere = rep.derniere ?? sousE.length
  const max = Math.max(...sousE.map(intensite))
  const effort = sousE.find((x) => intensite(x) === max)!
  const estEffort = (x: SousEtape) => memeEtape(x, effort)
  // Plusieurs efforts différents au même niveau (rare) : on garde l'écriture complète
  if (sousE.some((x) => intensite(x) === max && !estEffort(x))) return { titre: e.libelle, effort }
  const k = sousE.filter(estEffort).length
  const n = (fois - 1) * k + sousE.slice(0, derniere).filter(estEffort).length
  const d = dureeCourte(effort.dureeSec)
  const titre = !effort.w
    ? /sprint/i.test(effort.libelle) ? `${n} sprint${n > 1 ? 's' : ''} de ${d} à fond` : `${n} × ${d} à fond`
    : `${n} × ${d}${effort.libelle === 'Échauffement' ? ' (échauffement)' : ''}`
  // Le reste de la série : la récup entre les efforts, et ce qui revient moins souvent
  const autres: { e: SousEtape; fois: number }[] = []
  for (const x of sousE) {
    if (estEffort(x)) continue
    const deja = autres.find((a) => memeEtape(a.e, x))
    if (deja) deja.fois++
    else autres.push({ e: x, fois: 1 })
  }
  if (!autres.length) return { titre, effort }
  // La récup la plus fréquente d'abord (« 4′22 de Z2 entre · 1′ souple toutes les 2 »)
  if (k > 1) autres.sort((a, b) => b.fois - a.fois)
  const sous = k === 1
    ? autres.length === 1 ? `${recupTexte(autres[0].e)} entre` : `puis ${autres.map((a) => recupTexte(a.e)).join(' et ')}`
    : autres.map((a) => (a.fois >= k ? `${recupTexte(a.e)} entre` : `${recupTexte(a.e)} toutes les ${k}`)).join(' · ')
  return { titre, sous, effort }
}

/**
 * Le chiffre clé de la séance, pour la carte du jour : les watts où tu passes le plus de temps hors échauffement et retour
 * au calme (« 155 W · Z2 », « 255 W · effort »), ou « à fond · sprints » pour une séance de sprints.
 */
export function chiffreCle(etapes: Etape[], cpW: number): { valeur: string; libelle: string } | null {
  const plats = deplier(etapes).filter((e) => e.dureeSec > 0 && !/^(Échauffement|Mise en route|Retour au calme)/.test(e.libelle))
  const temps = new Map<number, number>()
  let fond = 0
  for (const e of plats) {
    if (!e.w) { if (/fond|sprint/i.test(e.libelle)) fond += e.dureeSec; continue }
    if (e.w < 0.58 * cpW) continue
    temps.set(e.w, (temps.get(e.w) ?? 0) + e.dureeSec)
  }
  const efforts = [...temps].filter(([w]) => w >= 0.72 * cpW)
  if (!efforts.length && fond >= 60) return { valeur: 'à fond', libelle: 'sprints' }
  const choix = (efforts.length ? efforts : [...temps]).sort((a, b) => b[1] - a[1])[0]
  if (!choix) return null
  return { valeur: `${choix[0]} W`, libelle: choix[0] >= 0.72 * cpW ? 'effort' : 'Z2' }
}

/** Titre de la carte en deux temps : « Endurance Z2 » puis « + 4 sprints de 8″ » (ou ce qui suit « · »). */
export function decouperTitre(titre: string): { titre: string; sous?: string } {
  const i = titre.indexOf(' · ')
  if (i > 0) return { titre: titre.slice(0, i), sous: titre.slice(i + 3) }
  const j = titre.indexOf(' + ')
  if (j > 0) return { titre: titre.slice(0, j), sous: titre.slice(j + 1) }
  return { titre }
}

// ——— Séance en 3 parties (1/1/2027, maquette validée par Titouan) : échauffement, cœur de séance, fin ———

const RE_CALME = /^(Mise en route|Échauffement|Retour au calme|Souffle)/i
const estSouple = (e: { libelle: string }) => /^souple/i.test(e.libelle)
const estZ2 = (e: { libelle: string; controle?: string }) => e.libelle === 'Z2' || /^Z2/.test(e.controle ?? '')
const aFondE = (e: { w?: number; libelle: string }) => !e.w && /fond|sprint/i.test(e.libelle)
const niveau = (e: SousEtape) => (aFondE(e) ? Number.POSITIVE_INFINITY : e.w ?? 0)
/** Sous-étapes d'une étape (elle-même si elle n'est pas répétée) */
const sousDe = (e: Etape): SousEtape[] => e.repetition?.etapes ?? [e]

export interface Decoupage { avant: Etape[]; coeur: Etape[]; apres: Etape[]; debutCoeur: number; finCoeur: number }

/**
 * Le cœur de la séance : les étapes d'effort (ni Z2, ni souple, ni échauffement), au niveau de l'effort le plus dur
 * (≥ 90 %) et d'une durée comparable (≥ la moitié de l'effort principal : l'échauffement 3 × 2′ n'est pas le cœur d'un
 * 5 × 5′). Avec les récups entre elles. undefined pour une séance sans effort (Z2 seule).
 */
export function decouperSeance(etapes: Etape[]): Decoupage | undefined {
  const z2Max = Math.max(0, ...etapes.flatMap(sousDe).filter(estZ2).map((e) => e.w ?? 0))
  const efforts = etapes.map((e) => {
    if (!e.repetition && RE_CALME.test(e.libelle)) return undefined
    const ss = sousDe(e).filter((x) => !estZ2(x) && !estSouple(x) && !RE_CALME.test(x.libelle) && niveau(x) > z2Max)
    if (!ss.length) return undefined
    const top = ss.reduce((a, b) => (niveau(b) > niveau(a) ? b : a))
    const fois = e.repetition ? e.repetition.fois : 1
    return { niveau: niveau(top), duree: top.dureeSec, total: top.dureeSec * fois * ss.filter((x) => memeEtape(x, top)).length }
  })
  const valides = efforts.filter((x): x is NonNullable<typeof x> => !!x)
  if (!valides.length) return undefined
  const max = Math.max(...valides.map((x) => x.niveau))
  const ancre = valides.filter((x) => x.niveau >= 0.9 * max).reduce((a, b) => (b.total > a.total ? b : a))
  const dans = efforts.map((x) => !!x && x.niveau >= 0.9 * max && x.duree >= 0.5 * ancre.duree)
  const i = dans.indexOf(true)
  const j = dans.lastIndexOf(true)
  const coeur = etapes.slice(i, j + 1)
  return { avant: etapes.slice(0, i), coeur, apres: etapes.slice(j + 1), debutCoeur: coeur[0].debutSec, finCoeur: coeur.at(-1)!.debutSec + coeur.at(-1)!.dureeSec }
}

/** Une ligne simple d'une partie : « Z2 · 24′ », watts, et les pauses souples dites en passant. */
export interface LigneSimple { libelle: string; debutSec: number; dureeSec: number; w?: number; wMin?: number; wMax?: number; wFin?: number; souples?: string; etape?: Etape }

/**
 * Lignes d'un échauffement ou d'une fin : les étapes qui se suivent au même nom sont regroupées (« Z2 · 22′ »), les
 * pauses souples courtes entre elles sont dites dessous (« 1′ souple à 1h48 », « 1′ souple toutes les 10′ »). Une série
 * d'efforts (échauffement 3 × 2′) garde sa ligne.
 */
export function lignesPartie(etapes: Etape[], horloge: (s: number) => string): LigneSimple[] {
  const out: (LigneSimple & { pauses: { debutSec: number; dureeSec: number }[] })[] = []
  for (const e of etapes) {
    if (e.repetition && sousDe(e).some((x) => !estZ2(x) && !estSouple(x))) {
      out.push({ libelle: e.libelle, debutSec: e.debutSec, dureeSec: e.dureeSec, etape: e, pauses: [] })
      continue
    }
    for (const x of deplier([e])) {
      if (x.dureeSec <= 0) continue
      const der = out.at(-1)
      if (estSouple(x) && x.dureeSec <= 120 && der && !der.etape && !estSouple(der)) {
        der.pauses.push({ debutSec: x.debutSec, dureeSec: x.dureeSec })
        der.dureeSec += x.dureeSec
        continue
      }
      if (der && !der.etape && der.libelle === x.libelle) {
        der.dureeSec += x.dureeSec
        if (x.w !== der.w) der.wFin = x.w
        continue
      }
      out.push({ libelle: x.libelle, debutSec: x.debutSec, dureeSec: x.dureeSec, w: x.w, wMin: x.wMin, wMax: x.wMax, pauses: [] })
    }
  }
  return out.map(({ pauses, ...l }) => {
    if (!pauses.length) return l
    const d = dureeCourte(pauses[0].dureeSec)
    const ecarts = pauses.slice(1).map((p, k) => p.debutSec - pauses[k].debutSec)
    const souples = pauses.length === 1
      ? `${d} souple à ${horloge(pauses[0].debutSec)}`
      : ecarts.every((x) => x === ecarts[0]) ? `${d} souple toutes les ${dureeCourte(ecarts[0])}` : `${pauses.length} × ${d} souple`
    return { ...l, souples }
  })
}
