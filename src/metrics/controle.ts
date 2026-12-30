/**
 * Contrôle d'une séance faite contre la séance prévue : moyenne de chaque bloc comparée à sa plage
 * (on juge la moyenne d'un bloc, pas la puissance seconde par seconde : Liedl 1999, Bossi 2020).
 * La séance faite est d'abord recalée dans le temps sur la séance prévue (décalage de départ).
 */
import { deplier, type Etape, type SeanceVelo } from './programme'
import { SEUIL1_PCT_CP } from '../core/zones'
import { decouplage } from './fc'

export type Verdict = 'ok' | 'bas' | 'haut'
export interface LigneControle {
  libelle: string
  w: number
  wMin: number
  wMax: number
  verdict: Verdict
  /** Au-dessus de la plage sans conséquence (VO2, sprints) : compté comme tenu */
  tenu: boolean
  /** FC moyenne du bloc */
  fc?: number
  /** Ancien ressenti par bloc (plus demandé : un seul RPE par séance) */
  rpe?: number
  /** Effort à fond (sprint, repère, test) : les watts tenus, sans plage ni verdict */
  aFond?: boolean
  /** Efforts à fond : les watts de chacun, dans l'ordre (la ligne affiche leur moyenne, choix de Titouan du 9/12/2026) */
  valeurs?: number[]
  /** Durée prévue du bloc (s) et durée faite (s, arrêts exclus) : pour le pourcentage de réussite (12/12/2026) */
  prevuSec?: number
  faitSec?: number
}
export interface Controle {
  lignes: LigneControle[]
  /** Z2 : secondes passées au-dessus du 1er seuil (puissance lissée sur 30 s) */
  auDessusSeuil1?: number
  /** Moyennes prises sur les tours de l'activité (sinon : fichier recalé sur la séance prévue) */
  parTours?: boolean
  /** Secondes d'arrêt (pause, roue libre prolongée) exclues des moyennes (ou comprises dans un tour) */
  arretSec?: number
  /** Nombre de grands blocs mesurés sur leur tour (circuit de la montre), le reste sur le fichier */
  blocsParTours?: number
  /** Dérive du cœur (%) sur les seuls blocs de Z2 mis bout à bout, 1re moitié contre 2de (11/12/2026) */
  deriveZ2?: number
  /**
   * Dérive du cœur (%) sur tous les blocs au 1er seuil mis bout à bout, 1re moitié contre 2de (méthode de Friel,
   * 30/12/2026, demande de Titouan : avant, seuls le 1er et le dernier bloc étaient comparés)
   */
  deriveSv1?: number
  /** Secondes de blocs prévus jamais faits (séance arrêtée avant) */
  nonFaitSec?: number
}

/** Temps de Z2 minimal pour mesurer la dérive sur ses blocs. */
const DERIVE_Z2_MIN_SEC = 20 * 60
/** Bloc de Z2 le plus court compté dans la dérive. */
const DERIVE_BLOC_MIN_SEC = 5 * 60

/** Durée minimale d'un bloc pour le chercher dans les tours ; pause tolérée dans un tour (il dure alors plus longtemps). */
const BLOC_TOUR_MIN_SEC = 180
const PAUSE_TOUR_MAX_SEC = 300

/**
 * Tours qui correspondent aux grands blocs d'effort (au moins 3 min), dans l'ordre : même durée à 3 s près,
 * ou plus long d'une pause de 5 min au plus. Avec le fichier (`off` connu), le tour doit aussi commencer près
 * du bloc (à 6 min près). Rend la position à plat du bloc → son tour. Tous les blocs doivent trouver leur tour,
 * sinon aucun (pas de mélange douteux).
 */
/**
 * `wFichier` (24/11/2026) : moyenne du fichier sur la fenêtre du bloc. Un tour n'est retenu que s'il commence à une minute
 * près de l'endroit attendu et si sa puissance ressemble à celle du fichier (à 15 % près) ; avant, un tour de récupération
 * d'environ 3 min pouvait être pris pour un bloc d'effort (blocs 2 à 4 d'un 4 × 3′ lus à 110-126 W au lieu de 268-273 W).
 */
function toursDesBlocs(etapes: Etape[], tours: Tour[], off?: number, arretRetire = 0, wFichier?: (debut: number, duree: number) => number | undefined): Map<number, Tour> {
  const plat = deplier(etapes).filter((e) => e.dureeSec > 0)
  const blocs: number[] = []
  let idx = 0
  for (const e of etapes) {
    if (e.dureeSec <= 0) continue
    if (e.repetition) {
      const { fois, etapes: sous, derniere = sous.length } = e.repetition
      idx += (fois - 1) * sous.length + derniere
      continue
    }
    if (e.wMin && e.wMax && e.dureeSec >= BLOC_TOUR_MIN_SEC) blocs.push(idx)
    idx++
  }
  const r = new Map<number, Tour>()
  if (!blocs.length) return r
  const debuts = tours.map((_, i) => tours.slice(0, i).reduce((a, t) => a + t.dureeSec, 0))
  let j = 0
  // Les pauses déjà trouvées dans les tours décalent les blocs suivants
  let decalage = 0
  for (const i of blocs) {
    const d = plat[i].dureeSec
    // Début attendu : recalé sur le fichier si on l'a, sinon depuis le début de l'activité
    const attendu = plat[i].debutSec + (off ?? 0) + decalage
    let choisi = -1
    for (let x = j; x < tours.length; x++) {
      const ecart = tours[x].dureeSec - d
      if (ecart < -3 || ecart > PAUSE_TOUR_MAX_SEC) continue
      if (Math.abs(debuts[x] - attendu) > (off !== undefined ? 60 : 360) + arretRetire) continue
      const mFichier = wFichier?.(plat[i].debutSec + decalage, d)
      if (mFichier && Math.abs(tours[x].w - mFichier) > 0.15 * mFichier) continue
      choisi = x
      break
    }
    if (choisi < 0) return new Map()
    r.set(i, tours[choisi])
    decalage += Math.max(0, tours[choisi].dureeSec - d)
    j = choisi + 1
  }
  return r
}

/** Arrêt : au moins 10 s de suite sous 10 W (pause pour parler, roue libre prolongée). Exclu des moyennes des blocs. */
const ARRET_MIN_SEC = 10
function secondesArret(w: number[]): boolean[] {
  const arret = w.map(() => false)
  let debut = -1
  for (let i = 0; i <= w.length; i++) {
    if (i < w.length && w[i] < 10) {
      if (debut < 0) debut = i
    } else {
      if (debut >= 0 && i - debut >= ARRET_MIN_SEC) for (let j = debut; j < i; j++) arret[j] = true
      debut = -1
    }
  }
  return arret
}

/** Familles où dépasser la plage change le domaine (on passerait au-dessus du seuil). */
const PLAFONNEES = new Set<string>(['seuil', 'sweet-spot', 'tempo', 'z2', 'z2-long'])
/** Au-delà de 5 min cumulées au-dessus du 1er seuil, une Z2 n'est plus une Z2 (choix d'entraîneur). */
export const MAX_AU_DESSUS_SEUIL1 = 300

const moyenne = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0)

/**
 * Même chose, avec la qualité de la coïncidence (corrélation, −1 à 1) pour comparer deux lectures du fichier.
 * `ignore` : secondes du fichier laissées de côté (arrêts).
 */
function alignerAvecScore(plan: number[], reel: number[], ignore?: boolean[]) {
  const mp = moyenne(plan)
  const utiles = ignore ? reel.filter((_, j) => !ignore[j]) : reel
  const mr = moyenne(utiles)
  const ep = Math.sqrt(moyenne(plan.map((x) => (x - mp) ** 2))) || 1
  const er = Math.sqrt(moyenne(utiles.map((x) => (x - mr) ** 2))) || 1
  let meilleur = 0
  let score = -Infinity
  for (let off = -60; off <= Math.min(900, reel.length - plan.length / 2); off++) {
    let s = 0
    let n = 0
    let dedans = 0
    for (let i = 0; i < plan.length; i += 2) {
      const j = i + off
      if (ignore?.[j]) continue
      n++
      // La part de la séance qui tomberait hors du fichier compte comme « ne ressemble pas » (15/12/2026) : sans ça, une
      // séance répétitive (9′ + 1′) se recalait aussi bien une répétition plus tard, et la fin des blocs sortait du fichier
      if (j < 0 || j >= reel.length) continue
      s += (plan[i] - mp) * (reel[j] - mr)
      dedans++
    }
    if (dedans > plan.length / 4 && s / n > score) {
      score = s / n
      meilleur = off
    }
  }
  const correlation = score / (ep * er)
  // Sortie sans repère net (Z2 roulée en libre, 15/12/2026) : le meilleur décalage n'est que du bruit et pouvait pousser la fin
  // des blocs hors du fichier (comptée « pas faite »). On garde alors le départ du fichier comme départ de la séance.
  return { off: correlation < CORRELATION_MIN ? 0 : meilleur, score: correlation }
}

/**
 * Effort à fond compté « fait » dans le pourcentage de réussite (15/12/2026, audit) : avant, les meilleures secondes autour
 * de l'endroit prévu comptaient toujours, même sans sprint (une Z2 qui oubliait ses sprints faisait 100 %). Sprint ou effort
 * court (60 s au plus) : au moins ta CP. Effort plus long à fond (test 3′ ou 12′) : en proportion jusqu'à 85 % de ta CP.
 */
const SPRINT_FAIT = 1
const EFFORT_LONG_FAIT = 0.85

/** Ressemblance minimale (corrélation) entre la séance prévue et le fichier pour les recaler l'une sur l'autre. */
const CORRELATION_MIN = 0.3

/** Un tour (lap) de l'activité, tel qu'Intervals le donne : Zwift en crée un par étape de la séance. */
export interface Tour {
  dureeSec: number
  w: number
  fc?: number
}

/**
 * Position des tours qui correspondent à la séance prévue (mêmes durées, à 3 s près, pour au moins 80 % des étapes).
 * Un tour allongé par un arrêt compte aussi (sa durée moins l'arrêt). Undefined si les tours ne suivent pas la séance.
 * `arretDans(debut, duree)` : secondes d'arrêt dans ce morceau du fichier (les tours se suivent depuis le début).
 */
function trouverTours(plat: { dureeSec: number }[], tours: Tour[], arretDans?: (debut: number, duree: number) => number) {
  const n = plat.length
  const debuts = tours.map((_, i) => tours.slice(0, i).reduce((a, t) => a + t.dureeSec, 0))
  for (let k = 0; k + n <= tours.length + 1 && k <= 3; k++) {
    let bons = 0
    for (let i = 0; i < n; i++) {
      const t = tours[k + i]
      if (!t) continue
      const ecart = t.dureeSec - plat[i].dureeSec
      if (Math.abs(ecart) <= 3 || (ecart > 3 && arretDans && Math.abs(ecart - arretDans(debuts[k + i], t.dureeSec)) <= 3)) bons++
    }
    if (bons >= 0.8 * n) return k
  }
  return undefined
}

export function controlerSeance(o: {
  etapes: Etape[]
  famille: SeanceVelo['famille']
  w1Hz: number[]
  fc1Hz?: number[]
  cpW: number
  /** Tours de l'activité : utilisés en priorité (moyennes exactes de chaque étape) */
  tours?: Tour[]
  /** 1er seuil (watts, et FC haute de la Z2) : une Z2 un peu au-dessus de sa plage reste de l'endurance tant qu'elle est dessous */
  sv1W?: number
  fcSv1?: number
  /** Titre de la séance prévue : un test (« Test… ») n'a pas sa Z2 jugée (9/12/2026, demande de Titouan) */
  titre?: string
}): Controle | undefined {
  const { etapes, famille, w1Hz, fc1Hz, cpW } = o
  const test = /^Test/.test(o.titre ?? '')
  // Séance aux blocs nommés (saison fixe) : le test CP aussi a ses lignes (watts tenus)
  const nommee = etapes.some((e) => e.controle || e.repetition?.etapes.some((x) => x.controle))
  if ((famille === 'test' && !nommee) || (!w1Hz.length && !o.tours?.length)) return undefined
  const plat = deplier(etapes).filter((e) => e.dureeSec > 0)
  // Arrêts (pause, roue libre prolongée) : jamais comptés à 0 W dans un bloc
  const arretBrut = secondesArret(w1Hz)
  const arretDans = (debut: number, duree: number) => arretBrut.slice(debut, debut + duree).filter(Boolean).length
  const k = o.tours?.length ? trouverTours(plat, o.tours, w1Hz.length ? arretDans : undefined) : undefined
  const debutsTours = (o.tours ?? []).map((_, i) => o.tours!.slice(0, i).reduce((a, t) => a + t.dureeSec, 0))
  const fin = plat.length ? plat[plat.length - 1].debutSec + plat[plat.length - 1].dureeSec : 0
  let off = 0
  // Fichier utilisé : tel quel (arrêts exclus des moyennes), ou sans ses arrêts si le minuteur de la séance s'était mis en pause
  let W = w1Hz
  let FC = fc1Hz
  let arret = arretBrut
  if (k === undefined && w1Hz.length) {
    // Sans tours : on recale le fichier sur la séance prévue (décalage de départ)
    const plan = Array.from({ length: fin }, () => 0)
    for (const e of plat) for (let t = e.debutSec; t < e.debutSec + e.dureeSec; t++) plan[t] = e.w ?? cpW * 2
    // Deux lectures : le minuteur a continué pendant l'arrêt (arrêt ignoré), ou il s'est mis en pause (arrêt retiré)
    const brut = alignerAvecScore(plan, w1Hz, arretBrut)
    off = brut.off
    if (arretBrut.some(Boolean)) {
      const garde = w1Hz.map((_, i) => i).filter((i) => !arretBrut[i])
      const sans = garde.map((i) => w1Hz[i])
      const a = alignerAvecScore(plan, sans)
      if (a.score > brut.score) {
        W = sans
        FC = fc1Hz?.length ? garde.map((i) => fc1Hz[i] ?? 0) : fc1Hz
        arret = sans.map(() => false)
        off = a.off
      }
    }
  }
  const fenetre = (debut: number, duree: number, v: number[]) => v.slice(Math.max(0, debut + off), Math.max(0, debut + off + duree))
  // Tours qui correspondent aux grands blocs d'effort (ex. les « circuits » de la montre) : leur moyenne, telle quelle
  const moyenneFichier = (debut: number, duree: number) => {
    const v = fenetre(debut, duree, W).filter((x, j) => !arret[Math.max(0, debut + off) + j] && x > 0)
    return v.length >= duree * 0.5 ? moyenne(v) : undefined
  }
  const parBloc = k === undefined && o.tours?.length ? toursDesBlocs(etapes, o.tours, w1Hz.length ? off : undefined, W !== w1Hz ? w1Hz.length - W.length : 0, w1Hz.length ? moyenneFichier : undefined) : new Map<number, Tour>()
  if (k === undefined && !w1Hz.length && !parBloc.size) return undefined
  let arretSec = 0
  /** Moyennes (watts, FC) d'une étape à plat : son tour (comme sur ta montre ou Zwift), sinon sa fenêtre recalée, arrêts exclus. */
  const mesure = (i: number) => {
    const t = k !== undefined ? o.tours![k + i] : parBloc.get(i)
    if (t) {
      if (k !== undefined) arretSec += arretDans(debutsTours[k + i], t.dureeSec)
      return { w: t.w, fc: t.fc, duree: t.dureeSec }
    }
    const debut = plat[i].debutSec + off
    const duree = plat[i].dureeSec
    const depart = Math.max(0, debut)
    const garder = (_: number, j: number) => !arret[depart + j]
    const wTout = W.slice(depart, Math.max(0, debut + duree))
    const w = wTout.filter(garder)
    arretSec += wTout.length - w.length
    const f = FC?.length ? FC.slice(depart, Math.max(0, debut + duree)).filter(garder).filter((x) => x > 0) : []
    return { w: moyenne(w), fc: f.length ? moyenne(f) : undefined, duree: w.length }
  }
  /**
   * Efforts courts à fond (sprints de 8″ par ex., 60 s au plus) : les N meilleurs efforts de même durée, sans se
   * chevaucher, de 3 min avant le premier à 3 min après le dernier (9/12/2026 : sprints à 622 et 782 W lus à 356 puis
   * 403 W, la fenêtre recalée tombait à côté). Lus sur le fichier même avec des tours (un tour de 8″ est souvent mal coupé).
   * Efforts longs à fond aussi (20/12/2026, blocs du test CP) : le bloc lui-même, retrouvé s'il est parti un peu avant ou
   * après l'heure prévue (3 min au plus), jamais un autre effort de la sortie.
   */
  /** Fenêtres du fichier déjà prises par un effort à fond : un autre effort ne peut pas les reprendre */
  const prisAFond: [number, number][] = []
  /** Tours déjà pris par un effort à fond */
  const toursPris = new Set<number>()
  const meilleursPics = (idx: number[]) => {
    const d = Math.max(...idx.map((i) => plat[i].dureeSec))
    if (!W.length || !idx.length || d <= 0) return undefined
    // Efforts courts (1′ au plus, 21/12/2026 : 10″ fait à 979 W lu à 590 W, l'effort était parti plus loin que les
    // 3 min tolérées) : cherchés dans toute la séance. Efforts longs (test CP) : autour de l'heure prévue.
    const court = d <= 60
    const pos = (i: number) => (k !== undefined ? debutsTours[k + i] : plat[i].debutSec + off)
    // Tours de l'enregistrement gardé (Zwift en crée un par étape : 10″, 30″, 1′ ; dehors, les circuits du compteur) :
    // leur moyenne telle quelle, c'est la référence (21/12/2026, demande de Titouan). Le fichier seulement sans tour.
    if (court) {
      // Chaque série prend SES tours (24/12/2026 : 2 séries de 8 sprints lues avec les 8 meilleurs tours de toute la
      // séance, les mêmes pour les deux) : les tours qui collent, pas encore pris, en suivant, au plus près de l'heure prévue
      const tours = o.tours ?? []
      const colle = (j: number) => !toursPris.has(j) && tours[j].w >= cpW && Math.abs(tours[j].dureeSec - d) <= Math.max(2, d * 0.25)
      const cand = tours.map((_, j) => j).filter(colle)
      if (cand.length >= idx.length) {
        // Tours calés sur le plan (Zwift : un tour par étape) : ceux des étapes elles-mêmes
        const cales = k !== undefined && idx.every((i) => k + i < tours.length && colle(k + i)) ? idx.map((i) => k + i) : undefined
        let gardes = cales
        if (!gardes) {
          const cible = pos(idx[0])
          let mieux = 0
          for (let r = 1; r + idx.length <= cand.length; r++) if (Math.abs(debutsTours[cand[r]] - cible) < Math.abs(debutsTours[cand[mieux]] - cible)) mieux = r
          gardes = cand.slice(mieux, mieux + idx.length)
        }
        for (const j of gardes) toursPris.add(j)
        return gardes.map((j) => ({ w: tours[j].w, fc: tours[j].fc }))
      }
    }
    const marge = 180
    const a = court ? 0 : Math.max(0, Math.min(...idx.map(pos)) - marge)
    const b = court ? W.length : Math.min(W.length, Math.max(...idx.map((i) => pos(i) + plat[i].dureeSec)) + marge)
    if (b - a < d) return undefined
    const cumul = [0]
    for (let x = a; x < b; x++) cumul.push(cumul[cumul.length - 1] + (W[x] || 0))
    const moy: number[] = []
    for (let x = 0; x + d <= b - a; x++) moy.push((cumul[x + d] - cumul[x]) / d)
    const libre = (j: number) => prisAFond.every(([s, e]) => a + j + d <= s || a + j >= e)
    const pris: number[] = []
    for (let n = 0; n < idx.length; n++) {
      let best = -1
      for (let j = 0; j < moy.length; j++) if ((best < 0 || moy[j] > moy[best]) && libre(j) && pris.every((p) => Math.abs(p - j) >= d + 20)) best = j
      if (best < 0) break
      pris.push(best)
    }
    if (!pris.length) return undefined
    for (const j of pris) prisAFond.push([a + j, a + j + d])
    const pics = pris.sort((x, y) => x - y).map((j) => {
      const f = FC?.length ? FC.slice(a + j, a + j + d).filter((x) => x > 0) : []
      return { w: moy[j], fc: f.length ? moyenne(f) : undefined }
    })
    return pics
  }
  /** Blocs prévus sans aucune mesure (séance arrêtée avant) : comptent à 0 dans le pourcentage de réussite */
  let nonFaitSec = 0
  /** Moyenne pondérée par la durée de plusieurs étapes. */
  const groupe = (idx: number[]) => {
    const m = idx.map(mesure).filter((x) => x.duree > 0)
    const d = m.reduce((a, x) => a + x.duree, 0)
    const avecFc = m.filter((x) => x.fc)
    const dFc = avecFc.reduce((a, x) => a + x.duree, 0)
    const dp = idx.reduce((a, i) => a + plat[i].dureeSec, 0)
    if (!d) nonFaitSec += dp
    return d ? { w: m.reduce((a, x) => a + x.w * x.duree, 0) / d, fc: dFc ? Math.round(avecFc.reduce((a, x) => a + x.fc! * x.duree, 0) / dFc) : undefined, d, dp } : undefined
  }
  const plafonnee = PLAFONNEES.has(famille)
  const ligne = (libelle: string, w: number, wMin: number, wMax: number, fc?: number, plafond = plafonnee, g?: { d: number; dp: number }): LigneControle => {
    const verdict: Verdict = w < wMin ? 'bas' : w > wMax ? 'haut' : 'ok'
    // Z2 au-dessus de sa plage (19/11/2026, demande de Titouan) : ce n'est « plus une Z2 » que si elle passe ton 1er seuil,
    // en watts ou en FC ; juste au-dessus de la plage, c'est encore de l'endurance
    const z2 = libelle.startsWith('Z2')
    const auDessusSv1 = (o.sv1W !== undefined && w > o.sv1W) || (o.fcSv1 !== undefined && fc !== undefined && fc > o.fcSv1)
    const bloque = z2 && (o.sv1W !== undefined || o.fcSv1 !== undefined) ? auDessusSv1 : plafond
    // Jusqu'à 3 W sous la plage (9/12/2026, demande de Titouan) : toléré, compté comme tenu, mais affiché « x W sous »
    const tolere = verdict === 'bas' && Math.round(w) >= wMin - TOLERANCE_BAS_W
    return { libelle, w: Math.round(w), wMin, wMax, verdict, tenu: verdict === 'ok' || tolere || (verdict === 'haut' && !bloque), ...(fc ? { fc } : {}), ...(g ? { prevuSec: g.dp, faitSec: Math.round(g.d) } : {}) }
  }

  const lignes: LigneControle[] = []
  if (nommee) {
    // Blocs nommés (3/12/2026, tableau validé par Titouan) : seulement les blocs importants. « {n} » : une ligne par
    // répétition (1er seuil 1, 2, 3) ; « {s} » : une ligne par série (moyenne de ses 30″) ; sans repère : une seule ligne
    // pour tous les blocs du même nom (« Z2 du reste »). Sans plage : effort à fond, on donne les watts tenus.
    const groupes = new Map<string, { idx: number[]; ref: { wMin?: number; wMax?: number }[] }>()
    const compteurs = new Map<string, number>()
    const numero = (base: string) => { const n = (compteurs.get(base) ?? 0) + 1; compteurs.set(base, n); return n }
    const ajouter = (nom: string, i: number, x: { wMin?: number; wMax?: number }) => {
      const g = groupes.get(nom) ?? { idx: [], ref: [] }
      g.idx.push(i)
      g.ref.push(x)
      groupes.set(nom, g)
    }
    let i = 0
    for (const e of etapes) {
      if (e.dureeSec <= 0) continue
      if (!e.repetition) {
        if (e.controle) ajouter(e.controle.includes('{') ? e.controle.replace(/\{[ns]\}/, String(numero(e.controle))) : e.controle, i, e)
        i++
        continue
      }
      const { fois, etapes: sous, derniere = sous.length } = e.repetition
      const series = new Map(sous.filter((x) => x.controle?.includes('{s}')).map((x) => [x.controle!, numero(x.controle!)]))
      for (let r = 0; r < fois; r++)
        for (let j = 0; j < sous.length; j++) {
          if (r === fois - 1 && j >= derniere) break
          const x = sous[j]
          if (x.controle) ajouter(x.controle.includes('{n}') ? x.controle.replace('{n}', String(numero(x.controle))) : x.controle.includes('{s}') ? x.controle.replace('{s}', String(series.get(x.controle))) : x.controle, i, x)
          i++
        }
    }
    // La Z2 en dernier : d'abord les blocs importants
    for (const [nom, g] of [...groupes].sort(([a], [b]) => Number(a.startsWith('Z2')) - Number(b.startsWith('Z2')))) {
      if (test && nom.startsWith('Z2')) continue
      const mins = g.ref.map((x) => x.wMin).filter((x): x is number => x !== undefined)
      const maxs = g.ref.map((x) => x.wMax).filter((x): x is number => x !== undefined)
      const pics = !mins.length || !maxs.length ? meilleursPics(g.idx) : undefined
      if (pics) {
        const fcs = pics.map((x) => x.fc).filter((x): x is number => x !== undefined)
        const dp = g.idx.reduce((a, i) => a + plat[i].dureeSec, 0)
        const long = Math.max(...g.idx.map((i) => plat[i].dureeSec)) > 60
        lignes.push({ libelle: nom, w: Math.round(moyenne(pics.map((x) => x.w))), wMin: 0, wMax: 0, verdict: 'ok', tenu: true, aFond: true, ...(pics.length > 1 ? { valeurs: pics.map((x) => Math.round(x.w)) } : {}), ...(fcs.length ? { fc: Math.round(moyenne(fcs)) } : {}), prevuSec: dp, faitSec: long ? Math.round(dp * Math.min(1, moyenne(pics.map((x) => x.w)) / (cpW * EFFORT_LONG_FAIT))) : Math.round((dp * pics.filter((x) => x.w >= cpW * SPRINT_FAIT).length) / g.idx.length) })
        continue
      }
      const m = groupe(g.idx)
      if (!m) continue
      if (mins.length && maxs.length) lignes.push(ligne(nom, m.w, Math.min(...mins), Math.max(...maxs), m.fc, nom.startsWith('Z2') ? undefined : plafonnee, m))
      else lignes.push({ libelle: nom, w: Math.round(m.w), wMin: 0, wMax: 0, verdict: 'ok', tenu: true, aFond: true, ...(m.fc ? { fc: m.fc } : {}), prevuSec: m.dp, faitSec: Math.round(m.d * Math.min(1, m.w / (cpW * EFFORT_LONG_FAIT))) })
    }
  }
  let idx = 0
  let serie = 0
  let bloc = 0
  for (const e of nommee ? [] : etapes) {
    if (e.dureeSec <= 0) continue
    if (e.repetition) {
      const sous = e.repetition.etapes
      const { fois, derniere = sous.length } = e.repetition
      const parSous = sous.map(() => [] as number[])
      for (let i = 0; i < fois; i++) {
        for (let j = 0; j < sous.length; j++) {
          if (i === fois - 1 && j >= derniere) break
          parSous[j].push(idx++)
        }
      }
      // Sprints de la sortie longue : à fond, pas de plage à contrôler (la Z2 entre les sprints est contrôlée)
      if (famille === 'z2-long' || famille === 'z2') {
        // Blocs au 1er seuil : une ligne par bloc (la FC du premier et du dernier dit si le cœur a dérivé)
        // Blocs de la sortie longue (« Bloc 1er seuil ») et de la séance dédiée (« 1er seuil (FC …) : … ») ; 26/11/2026 : la
        // séance dédiée n'avait jamais ses watts par bloc (son nom de bloc n'était pas reconnu)
        const b1 = sous.findIndex((x) => /^(Bloc )?1er seuil/.test(x.libelle))
        if (b1 >= 0 && sous[b1].wMin && sous[b1].wMax)
          parSous[b1].forEach((k, n) => {
            const g = groupe([k])
            if (g) lignes.push(ligne(`1er seuil ${n + 1}`, g.w, sous[b1].wMin!, sous[b1].wMax!, g.fc, true, g))
          })
        const j = sous.findIndex((x) => x.libelle === 'Z2')
        const g = j >= 0 && b1 < 0 ? groupe(parSous[j]) : undefined
        const nomZ2 = sous.some((x) => x.libelle === 'Montée') ? 'Z2 entre les montées' : sous.some((x) => x.libelle === 'Sprint à fond') ? 'Z2 entre les sprints' : 'Z2'
        if (g && sous[j].wMin && sous[j].wMax) lignes.push(ligne(nomZ2, g.w, sous[j].wMin!, sous[j].wMax!, g.fc, undefined, g))
        // Sortie longue en côtes : les montées sont contrôlées ensemble (85-95 % de la CP, sans dépasser)
        const m = sous.findIndex((x) => x.libelle === 'Montée')
        const gm = m >= 0 ? groupe(parSous[m]) : undefined
        if (gm && sous[m].wMin && sous[m].wMax) lignes.push(ligne('Montées', gm.w, sous[m].wMin!, sous[m].wMax!, gm.fc, undefined, gm))
        continue
      }
      serie++
      const nom = famille === 'seuil-variable' ? `Bloc ${serie}` : `Série ${serie}`
      const efforts = sous.filter((y) => y.wMin)
      sous.forEach((x, j) => {
        if (!x.wMin || !x.wMax) return
        const g = groupe(parSous[j])
        if (g) lignes.push(ligne(`${nom}${efforts.length > 1 ? ` · ${x.libelle.toLowerCase()}` : ' · efforts'}`, g.w, x.wMin, x.wMax, g.fc, undefined, g))
      })
    } else {
      const i = idx++
      if (!e.wMin || !e.wMax || e.dureeSec < 60) continue
      const g = groupe([i])
      if (!g) continue
      bloc++
      // Séance d'endurance : ses blocs plus durs sont au 1er seuil (26/12/2026 : nommés « Bloc », la dérive entre blocs ne les voyait pas)
      lignes.push(ligne(/^Z2/.test(e.libelle) ? 'Z2' : `${famille === 'z2' || famille === 'z2-long' ? '1er seuil' : 'Bloc'} ${bloc}`, g.w, e.wMin, e.wMax, g.fc, undefined, g))
    }
  }
  if (!lignes.length) return undefined

  // Z2 : temps au-dessus du 1er seuil sur les parties Z2 (puissance lissée sur 30 s ; seulement avec le fichier)
  let auDessusSeuil1: number | undefined
  let deriveZ2: number | undefined
  let deriveSv1: number | undefined
  if ((famille === 'z2' || famille === 'z2-long') && w1Hz.length && !test) {
    if (k !== undefined) off = (o.tours!.slice(0, k).reduce((a, t) => a + t.dureeSec, 0))
    const z2 = plat.filter((e) => e.libelle.startsWith('Z2'))
    const limite = o.sv1W ?? Math.max(SEUIL1_PCT_CP * cpW, ...z2.map((e) => e.wMax ?? 0))
    auDessusSeuil1 = 0
    // Dérive (11/12/2026, demande de Titouan) : seulement les blocs de Z2, mis bout à bout (ni la mise en route, ni les
    // récupérations, ni le retour au calme), coupés en deux moitiés
    const wZ2: number[] = []
    const fcZ2: number[] = []
    // Arrêts dans les blocs de Z2 (26/12/2026 : sortie dehors coupée de longs arrêts, 37 % lus au lieu de 0) : au-delà
    // de 10 % du temps, le cœur qui repart après chaque arrêt fausse la dérive : pas de dérive sur ces blocs
    let arretZ2 = 0
    // Z2 juste après un effort au-dessus de la Z2 (récup entre deux blocs au 1er seuil, 26/12/2026) : le cœur y
    // redescend encore, elle ferait croire à une dérive (10 % lus au lieu de 3 % sur une sortie + 3 × 20′)
    const wMaxZ2 = Math.max(0, ...z2.map((e) => e.wMax ?? 0))
    const apresEffort = (e: (typeof plat)[number]) => { const j = plat.indexOf(e); return j > 0 && (plat[j - 1].wMax ?? 0) > wMaxZ2 + 5 }
    for (const e of z2) {
      const w = fenetre(e.debutSec, e.dureeSec, W)
      for (let i = 30; i <= w.length; i++) if (moyenne(w.slice(i - 30, i)) > limite) auDessusSeuil1++
      // Seulement les vrais blocs de Z2 (5 min ou plus, 12/12/2026) : la Z2 courte entre deux sprints garde le cœur
      // monté par le sprint et ferait croire à une dérive
      if (FC?.length && e.dureeSec >= DERIVE_BLOC_MIN_SEC && !apresEffort(e)) {
        arretZ2 += fenetre(e.debutSec, e.dureeSec, arret.map(Number)).filter(Boolean).length
        const f = fenetre(e.debutSec, e.dureeSec, FC)
        const n = Math.min(w.length, f.length)
        wZ2.push(...w.slice(0, n))
        fcZ2.push(...f.slice(0, n))
      }
    }
    // Séance avec des efforts à fond (sprints) : pas de dérive (12/12/2026, demande de Titouan) : le cœur reste monté
    // après chaque effort, la mesure n'aurait pas de sens
    const aFond = plat.some((e) => /sprint|à fond/i.test(e.libelle))
    if (wZ2.length >= DERIVE_Z2_MIN_SEC && !aFond && arretZ2 <= 0.1 * wZ2.length) {
      const d = decouplage(wZ2.map((_, i) => i), fcZ2, wZ2)
      if (d !== undefined) deriveZ2 = Math.round(d * 10) / 10
    }
    // Blocs au 1er seuil (au moins 2, de 5 min ou plus) : mis bout à bout sans leurs 2 premières minutes (le cœur y
    // monte encore, à chaque reprise), coupés en deux moitiés
    const sv1 = plat.filter((e) => !e.libelle.startsWith('Z2') && e.wMin && e.wMax && e.dureeSec >= DERIVE_BLOC_MIN_SEC && !/sprint|à fond/i.test(e.libelle))
    if (FC?.length && sv1.length >= 2 && !aFond) {
      const wS: number[] = [], fcS: number[] = []
      for (const e of sv1) {
        const w = fenetre(e.debutSec + 120, e.dureeSec - 120, W), f = fenetre(e.debutSec + 120, e.dureeSec - 120, FC)
        const n = Math.min(w.length, f.length)
        wS.push(...w.slice(0, n)); fcS.push(...f.slice(0, n))
      }
      const d = wS.length >= 10 * 60 ? decouplage(wS.map((_, i) => i), fcS, wS) : undefined
      if (d !== undefined) deriveSv1 = Math.round(d * 10) / 10
    }
  }
  if (W !== w1Hz) arretSec = w1Hz.length - W.length
  return {
    lignes, ...(auDessusSeuil1 !== undefined ? { auDessusSeuil1 } : {}), ...(k !== undefined ? { parTours: true } : parBloc.size ? { blocsParTours: parBloc.size } : {}),
    ...(arretSec >= ARRET_MIN_SEC ? { arretSec } : {}), ...(deriveZ2 !== undefined ? { deriveZ2 } : {}), ...(deriveSv1 !== undefined ? { deriveSv1 } : {}),
    ...(nonFaitSec ? { nonFaitSec } : {}),
  }
}

/** Tous les blocs tenus (et une Z2 restée sous le 1er seuil) : la séance a fait le travail prévu. */
/** Watts sous la plage encore tolérés (compteurs et home-trainers diffèrent de quelques watts) */
export const TOLERANCE_BAS_W = 3

export const controleTenu = (c: Controle) => c.lignes.every((l) => l.tenu) && (c.auDessusSeuil1 ?? 0) < MAX_AU_DESSUS_SEUIL1

/** Bilan en une phrase, avec le ressenti des blocs s'il est saisi. */
export function bilanControle(c: Controle, famille: string) {
  const avecPlage = c.lignes.filter((l) => !l.aFond)
  const n = avecPlage.length
  const ok = avecPlage.filter((l) => l.verdict === 'ok').length
  const bas = avecPlage.filter((l) => l.verdict === 'bas' && !l.tenu).length
  const justeSous = avecPlage.filter((l) => l.verdict === 'bas' && l.tenu).length
  const haut = avecPlage.filter((l) => l.verdict === 'haut')
  const phrases: string[] = []
  if (!n) phrases.push('Watts tenus sur tes efforts à fond.')
  else if (bas === 0 && haut.length === 0) phrases.push(justeSous ? `${ok + justeSous}/${n} tenus, dont ${justeSous} juste sous la plage (toléré) : le bon travail a été fait.` : `${ok}/${n} dans la plage : le bon travail a été fait.`)
  else {
    phrases.push(`${ok}/${n} dans la plage${justeSous ? `, ${justeSous} juste en dessous (toléré)` : ''}.`)
    if (bas) phrases.push(`${bas} en dessous : moins de travail que prévu, l'effet visé est plus faible.`)
    const hautsPlafond = haut.filter((l) => !l.tenu).length
    if (hautsPlafond) phrases.push(famille.startsWith('z2')
      ? `${hautsPlafond} au-dessus : ta Z2 est devenue du tempo, plus de fatigue pour le même effet.`
      : `${hautsPlafond} au-dessus : tu es passé au-dessus de ton seuil, ce n'est plus le même travail (plus de fatigue).`)
    else if (haut.length) phrases.push(famille.startsWith('z2') ? `${haut.length} un peu au-dessus de la plage, mais sous ton 1er seuil : c'est toujours de l'endurance.` : `${haut.length} un peu au-dessus : sans conséquence en VO2.`)
  }
  if ((c.auDessusSeuil1 ?? 0) >= MAX_AU_DESSUS_SEUIL1) phrases.push(`${Math.round(c.auDessusSeuil1! / 60)} min au-dessus du 1er seuil : ce n'était plus vraiment une Z2.`)
  return phrases.join(' ')
}

/** Seuils d'affichage du pourcentage de réussite (choix d'entraîneur, 12/12/2026). */
export const REUSSITE = { bien: 95, moyen: 80 }

/**
 * Pourcentage de réussite d'une séance (12/12/2026, choix de Titouan) : chaque bloc contrôlé, pesé par sa durée prévue.
 * Dans la plage (ou toléré) : 100 % ; sous la plage : watts tenus / bas de la plage ; au-dessus d'une plage plafonnée
 * (Z2, 1er seuil, seuil) : haut de la plage / watts tenus ; efforts à fond : faits / prévus. Un bloc coupé compte pour
 * la part faite (90 % de la durée suffit : les arrêts sont exclus). Une Z2 passée plus de 5 min au-dessus du 1er seuil
 * perd 10 %. Échauffement et retour au calme ne comptent pas. Le ressenti n'entre pas dans le calcul.
 */
export function reussite(c: Controle): number | undefined {
  const l = c.lignes.filter((x) => x.prevuSec)
  if (!l.length) return undefined
  let total = 0
  let points = 0
  for (const x of l) {
    const fait = Math.min(1, (x.faitSec ?? x.prevuSec!) / (0.9 * x.prevuSec!))
    let note = x.aFond || x.tenu ? 1 : x.verdict === 'bas' ? x.w / x.wMin : x.verdict === 'haut' ? x.wMax / x.w : 1
    if (x.libelle.startsWith('Z2') && (c.auDessusSeuil1 ?? 0) >= MAX_AU_DESSUS_SEUIL1) note *= 0.9
    points += x.prevuSec! * fait * Math.min(1, note)
    total += x.prevuSec!
  }
  total += c.nonFaitSec ?? 0
  return Math.round((100 * points) / total)
}
