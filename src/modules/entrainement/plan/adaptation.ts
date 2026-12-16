import { duree } from '../../../core/format'
import { construireIntervalles, formatDe, palierRaccourci, type Etape } from '../../../metrics/programme'
import type { Couleur } from '../../../metrics/signal'
import type { SeancePrevue } from '../types'

interface Adaptation {
  /** Ce qu'il faut faire, en une phrase */
  texte: string
  /** Déroulé à suivre (version adaptée le cas échéant) */
  etapes?: Etape[]
  modifiee: boolean
  /** Titre de la version proposée (absent : celui de la séance) */
  titre?: string
}

const INTENSITES = ['vo2-courts', 'vo2-longs', 'seuil-plus', 'seuil', 'seuil-variable', 'sweet-spot', 'tempo', 'relances', 'sprints']
const arrondi5 = (n: number) => Math.round(n / 5) * 5

/**
 * Séance du jour selon le feu :
 *  - 🟢 séance prévue ;
 *  - 🟠 intensité raccourcie (une série en moins ou un tiers des répétitions en moins, mêmes watts) ;
 *  - 🔴 pas d'intensité aujourd'hui (01/12/2026, choix de Titouan, relu : Vesterinen 2016, Javaloyes 2019, Düking 2021 :
 *    basse intensité ou repos, décidé jour par jour) : endurance basse le temps prévu, ou repos ; l'intensité n'est ni
 *    reportée ni rattrapée. Malade : repos.
 * Une séance raccourcie ou supprimée ne compte pas pour la progression.
 */
export function adapterDuJour(p: SeancePrevue, couleur: Couleur, malade = false, reprise = false): Adaptation {
  const etapes = p.velo?.etapes
  // Reprise après maladie (audit du 16/12/2026) : pas d'intensité, endurance basse de 45 min au plus, quel que soit le feu
  if (reprise && p.sport === 'velo' && p.velo?.famille !== 'course') {
    const min = Math.min(45, Math.max(30, p.dureeMin))
    const cp = p.velo?.cpW
    return { texte: `Reprise après maladie : pas d’intensité, endurance basse ${min} min au plus. Fièvre ou symptômes sous le cou (poitrine, courbatures) : pas de vélo.`, titre: `Endurance basse · ${duree(min)} (reprise)`, etapes: [{ debutSec: 0, dureeSec: min * 60, libelle: 'Endurance basse, très régulière (RPE 2-3)', w: cp ? arrondi5(cp * 0.56) : p.velo?.cibleW ? arrondi5(p.velo.cibleW * 0.85) : undefined }], modifiee: true }
  }
  if (couleur === 'vert') return { texte: 'Séance prévue maintenue.', etapes, modifiee: false }

  const intensiteVelo = p.velo && INTENSITES.includes(p.velo.famille)
  // Watts « très facile » : moitié de la CP, retrouvée depuis la cible de la séance
  const f = p.velo?.formatId ? formatDe(p.velo.formatId) : undefined
  const cpEff = p.velo?.cpW ?? (f && p.velo?.cibleW ? p.velo.cibleW / (f.pct / 100) : undefined)

  if (couleur === 'rouge') {
    // Jour de course (10/12/2026) : on ne la remplace pas par 4 h d'endurance ; malade = pas de départ
    if (p.velo?.famille === 'course') return malade
      ? { texte: 'Feu rouge, malade : pas de départ aujourd’hui, repos.', titre: 'Repos (pas de départ)', modifiee: true }
      : { texte: 'Feu rouge : écoute tes sensations à l’échauffement ; si ça ne va pas, pas de départ. Fièvre ou malade : pas de départ.', etapes, modifiee: false }
    // Malade (audit du 16/12/2026) : repos, sans déroulé ni envoi à Zwift / au compteur
    if (p.sport === 'velo' && malade) return { texte: 'Feu rouge, malade ou douleur : repos aujourd’hui.', titre: 'Repos (malade)', modifiee: true }
    if (p.sport === 'velo') {
      // Endurance basse le temps prévu, au bas de la Z2 (56 % de la CP) ; l'intensité du jour n'est pas rattrapée
      const min = Math.max(30, p.dureeMin)
      const w = cpEff ? arrondi5(cpEff * 0.56) : p.velo?.cibleW ? arrondi5(p.velo.cibleW * 0.85) : undefined
      // Titre de la version (audit du 16/12/2026) : la carte et Zwift ne gardent plus le nom de la séance dure
      return { texte: `Feu rouge : pas d’intensité aujourd’hui. Endurance basse ${min} min (bas de ta Z2), ou repos si tu te sens mal. On ne rattrape pas la séance dure.`, titre: `Endurance basse · ${duree(min)} (feu rouge)`, etapes: [{ debutSec: 0, dureeSec: min * 60, libelle: 'Endurance basse, très régulière (RPE 2-3)', w }], modifiee: true }
    }
    if (p.sport === 'course') return { texte: 'Feu rouge : remplace par 30 min de footing très facile, ou repos complet.', modifiee: true }
    return { texte: 'Feu rouge : repos ou mobilité légère.', modifiee: true }
  }

  // Orange
  // Jour de course (10/12/2026) : le feu ne change pas la course, il dit comment la courir
  if (p.velo?.famille === 'course') return { texte: 'Feu orange : course maintenue. Pars prudemment et mange tôt (dès la première demi-heure).', etapes, modifiee: false }
  const z2 = wZ2(etapes, p.velo?.cpW)
  // Test (10/12/2026) : jamais un jour orange (il faut être frais pour qu'il soit juste) ; rien n'est reporté tout seul
  if (p.velo?.famille === 'test') return {
    texte: 'Feu orange : pas de test aujourd’hui (il faut être frais pour qu’il soit juste) : 45 min de Z2. Préviens ton entraîneur pour qu’il le replace.',
    titre: 'Endurance Z2 · 45 min (pas de test)',
    etapes: [{ debutSec: 0, dureeSec: 45 * 60, libelle: 'Z2', w: z2 }], modifiee: true,
  }
  // Spéciales d'enduro : très intenses et engagées techniquement, jamais un jour orange
  if (p.velo?.famille === 'vtt-speciales') return { texte: 'Feu orange : pas de spéciales aujourd’hui (effort très intense et engagé). 45 min de VTT technique tranquille ou de Z2 à la place.', modifiee: true }
  // Séance dédiée au 1er seuil (13/11/2026) : un jour orange, de l'endurance sans les blocs, un quart plus courte
  if (p.velo?.formatId === 'sv1-dedie') {
    const min = arrondi5(p.dureeMin * 0.75)
    // Tes watts Z2 de la séance (10/12/2026) ; sinon la mise en route à 90 % de la Z2
    const w = trouverZ2(etapes) ?? (etapes?.[0]?.w ? arrondi5(etapes[0].w / 0.9) : undefined)
    return { texte: `Feu orange : endurance sans les blocs au 1er seuil (${min} min en Z2).`, titre: `Endurance Z2 · ${min} min (sans les blocs)`, etapes: [{ debutSec: 0, dureeSec: min * 60, libelle: 'Endurance Z2, sans les blocs au 1er seuil', w }], modifiee: true }
  }
  if (p.velo?.fixe && etapes && !intensiteVelo && p.velo.famille !== 'sprints') {
    // Z2 + repères à fond (10/12/2026) : un jour de fatigue, ils ne voudraient rien dire ; il reste la Z2, même durée
    if (/rep[èe]res/i.test(p.titre)) {
      const out = fusionnerZ2(etapes.map((e) => (!e.repetition && fort(e, p.velo!.cpW ?? 0) ? { ...e, libelle: 'Z2', w: z2, wMin: undefined, wMax: undefined, controle: undefined } : e)))
      return { texte: 'Feu orange : pas de repères à fond aujourd’hui (fatigué, ils ne voudraient rien dire), Z2 seulement.', titre: 'Endurance Z2 (sans les repères)', etapes: out, modifiee: true }
    }
    // Sortie longue avec des blocs au 1er seuil (10/12/2026) : la sortie reste entière, les blocs passent en Z2
    if (aSv1(etapes)) {
      const out = fusionnerZ2(etapes.map((e) => {
        if (e.repetition?.etapes.some((x) => x.libelle === '1er seuil')) return { debutSec: e.debutSec, dureeSec: e.dureeSec, libelle: 'Z2', w: z2 }
        return e.libelle === '1er seuil' ? { ...e, libelle: 'Z2', w: z2, wMin: undefined, wMax: undefined, controle: undefined } : e
      }))
      return { texte: 'Feu orange : sortie gardée en entier, les blocs au 1er seuil passent en Z2.', titre: `${p.titre.split(' + ')[0]} en Z2 (sans les blocs)`, etapes: out, modifiee: true }
    }
    // Sortie longue avec des blocs durs (2 × 20′ à 210 W) : un bloc en moins, remplacé par de la Z2 (même durée)
    if (p.velo.famille === 'z2-long') {
      const court = raccourcirFixe(etapes, p.velo.cpW ?? 0, z2)
      if (court && court.gardes < court.total) return { texte: `Feu orange : ${court.gardes} bloc${court.gardes > 1 ? 's' : ''} sur ${court.total}, le reste en Z2 (même durée).`, titre: titreRaccourci(p.titre, court.changements), etapes: court.etapes, modifiee: true }
    }
  }
  // Saison fixe (2/12/2026) : un tiers des efforts en moins, mêmes watts (les récupérations entre eux partent aussi)
  if (p.velo?.fixe && etapes && (intensiteVelo || p.velo.famille === 'sprints')) {
    const court = raccourcirFixe(etapes, p.velo.cpW ?? 0)
    // Un seul effort (« 1 × 30′ seuil », audit du 16/12/2026, choix de Titouan) : raccourci d'un tiers, mêmes watts
    const seul = court ? undefined : unEffortRaccourci(etapes, p.velo.cpW ?? 0)
    if (seul) return { texte: `Feu orange : un seul effort, raccourci d’un tiers, mêmes watts (${seul.avant}′ → ${seul.apres}′).`, titre: p.titre.replace(new RegExp(`(^|[^\\d])${seul.avant}′`), `$1${seul.apres}′`), etapes: seul.etapes, modifiee: true }
    if (court) return { texte: `Feu orange : version raccourcie, mêmes watts (${court.gardes} efforts sur ${court.total}, ${duree(Math.round(court.etapes.reduce((t, e) => t + e.dureeSec, 0) / 60))}).`, titre: titreRaccourci(p.titre, court.changements), etapes: court.etapes, modifiee: true }
  }
  if (intensiteVelo && f && cpEff) {
    // Audit du 13/11/2026 : on part de la séance vraiment prévue (déjà réduite pour le créneau ou l'affûtage) et de ses
    // watts (progression, −5 % après un raté), pas du palier et de la CP seuls
    const bonus = p.velo!.cibleW && !f.aFond ? p.velo!.cibleW / (cpEff * (f.pct / 100)) - 1 : 0
    const court = construireIntervalles(f, palierRaccourci(f, p.velo!.structure ?? p.velo!.palier ?? 0), cpEff, bonus, p.velo!.wPrimeKj)
    return { texte: `Feu orange : version raccourcie, mêmes watts (${court.titre}, ${duree(court.dureeMin)}).`, etapes: court.velo.etapes, modifiee: true }
  }
  if (p.sport === 'course' && p.intensite === 'haute') return { texte: 'Feu orange : un tiers des fractions en moins, mêmes allures.', modifiee: true }
  return { texte: 'Feu orange : séance facile maintenue, reste bien tranquille.', etapes, modifiee: false }
}

/** Séance à un seul effort long (≥ 5′, hors boucle) : l'effort fait deux tiers de sa durée (arrondie à la minute). */
export function unEffortRaccourci(etapes: Etape[], cpW: number) {
  const efforts = etapes.filter((e) => e.repetition ? e.repetition.etapes.some((x) => fort(x, cpW)) : fort(e, cpW))
  const e = efforts[0]
  if (efforts.length !== 1 || e.repetition || e.dureeSec < 300) return undefined
  const avant = Math.round(e.dureeSec / 60)
  const apres = Math.max(1, Math.round((avant * 2) / 3))
  return { avant, apres, etapes: recaler(etapes.map((x) => (x === e ? { ...x, dureeSec: apres * 60, libelle: x.libelle.replace(new RegExp(`(^|[^\\d])${avant}′`), `$1${apres}′`) } : x))) }
}

const fort = (e: { w?: number; libelle: string }, cpW: number) => e.libelle !== 'Échauffement' && (e.w === undefined || (cpW > 0 && e.w > cpW * 0.77))
const aSv1 = (etapes: Etape[]) => etapes.some((e) => e.libelle === '1er seuil' || e.repetition?.etapes.some((x) => x.libelle === '1er seuil'))
/** Tes watts Z2 dans la séance (étape « Z2 » la plus fréquente). */
function trouverZ2(etapes?: Etape[]) {
  const n = new Map<number, number>()
  for (const e of etapes ?? []) for (const x of e.repetition ? e.repetition.etapes : [e]) if (x.libelle === 'Z2' && x.w) n.set(x.w, (n.get(x.w) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
}
const wZ2 = (etapes?: Etape[], cpW?: number) => trouverZ2(etapes) ?? (cpW ? arrondi5(cpW * 0.66) : undefined)
const recaler = (etapes: Etape[]) => { let t = 0; return etapes.map((e) => { const x = { ...e, debutSec: t }; t += e.dureeSec; return x }) }
/** Étapes Z2 qui se suivent, au même watt, réunies en une seule. */
function fusionnerZ2(etapes: Etape[]) {
  const out: Etape[] = []
  for (const e of etapes) {
    const d = out.at(-1)
    if (d && !d.repetition && !e.repetition && d.libelle === 'Z2' && e.libelle === 'Z2' && d.w === e.w) out[out.length - 1] = { ...d, dureeSec: d.dureeSec + e.dureeSec }
    else out.push(e)
  }
  return recaler(out)
}

/** Titre de la version raccourcie : « 2 × 11 × 30/15 » → « 2 × 8 × 30/15 », « 2 × 20′ » → « 20′ ». */
export function titreRaccourci(titre: string, changements: [number, number][]) {
  let t = titre
  for (const [n, k] of changements) t = t.replace(new RegExp(`(^|[^\\d])${n} × `), (_, a: string) => (k === 1 ? a : `${a}${k} × `))
  return t
}

/**
 * Version orange d'une séance fixe, mêmes watts (10/12/2026, choix de Titouan) :
 *  - efforts longs (≥ 5′) : un en moins, au plus un tiers (3 × 8′ → 2 × 8′) ;
 *  - répétitions courtes : deux tiers dans chaque série (2 × 11 × 30/15 → 2 × 8) ;
 *  - séance mixte (blocs longs + répétitions courtes) : un bloc long en moins, les répétitions restent.
 * `remplacerParZ2` (sortie longue) : les efforts retirés deviennent de la Z2, la durée ne change pas ; sinon ils partent
 * avec leurs récupérations.
 */
export function raccourcirFixe(etapes: Etape[], cpW: number, remplacerParZ2?: number) {
  const dureeEffort = (e: Etape) => (e.repetition ? e.repetition.etapes.filter((x) => fort(x, cpW)).reduce((t, x) => t + x.dureeSec, 0) : fort(e, cpW) ? e.dureeSec : 0)
  const effortsDe = (e: Etape) => (dureeEffort(e) ? (e.repetition ? e.repetition.fois : 1) : 0)
  const total = etapes.reduce((n, e) => n + effortsDe(e), 0)
  if (total < 2) return undefined
  const long = (e: Etape) => dureeEffort(e) >= 300
  const aLong = etapes.some((e) => effortsDe(e) && long(e))
  const seuls = etapes.filter((e) => !e.repetition && effortsDe(e))
  const garder = (n: number, estLong: boolean) => (estLong ? Math.max(1, Math.min(n - 1, Math.ceil((n * 2) / 3))) : aLong ? n : Math.ceil((n * 2) / 3))
  // Efforts isolés (« 10′ » trois fois à la suite, sans boucle) : comptés ensemble
  let resteSeuls = seuls.length ? garder(seuls.length, seuls.some(long)) : 0
  const changements: [number, number][] = seuls.length && resteSeuls < seuls.length ? [[seuls.length, resteSeuls]] : []
  const z2 = (dureeSec: number): Etape => ({ debutSec: 0, dureeSec, libelle: 'Z2', w: remplacerParZ2 })
  let gardes = 0
  const out: Etape[] = []
  for (const e of etapes) {
    const n = effortsDe(e)
    if (!n) { out.push(e); continue }
    if (!e.repetition) {
      if (resteSeuls > 0) { out.push(e); resteSeuls--; gardes++ } else if (remplacerParZ2 !== undefined) out.push(z2(e.dureeSec))
      continue
    }
    const fois = garder(n, long(e))
    gardes += fois
    if (fois === n) { out.push(e); continue }
    changements.push([n, fois])
    const { etapes: sous, derniere } = e.repetition
    const bloc = sous.reduce((t, x) => t + x.dureeSec, 0)
    const dureeSec = bloc * (fois - 1) + sous.slice(0, derniere ?? sous.length).reduce((t, x) => t + x.dureeSec, 0)
    out.push({ ...e, dureeSec, libelle: e.libelle.replace(/^\d+ ×/, `${fois} ×`), repetition: { ...e.repetition, fois } })
    if (remplacerParZ2 !== undefined) out.push(z2(e.dureeSec - dureeSec))
  }
  return { gardes, total, changements, etapes: remplacerParZ2 !== undefined ? fusionnerZ2(out) : recaler(out) }
}
