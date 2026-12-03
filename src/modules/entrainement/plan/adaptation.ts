import { duree } from '../../../core/format'
import { construireIntervalles, formatDe, palierRaccourci, type Etape } from '../../../metrics/programme'
import type { Couleur } from '../../../metrics/signal'
import type { SeancePrevue } from '../types'

export interface Adaptation {
  /** Ce qu'il faut faire, en une phrase */
  texte: string
  /** Déroulé à suivre (version adaptée le cas échéant) */
  etapes?: Etape[]
  modifiee: boolean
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
export function adapterDuJour(p: SeancePrevue, couleur: Couleur, malade = false): Adaptation {
  const etapes = p.velo?.etapes
  if (couleur === 'vert') return { texte: 'Séance prévue maintenue.', etapes, modifiee: false }

  const intensiteVelo = p.velo && INTENSITES.includes(p.velo.famille)
  // Watts « très facile » : moitié de la CP, retrouvée depuis la cible de la séance
  const f = p.velo?.formatId ? formatDe(p.velo.formatId) : undefined
  const cpEff = p.velo?.cpW ?? (f && p.velo?.cibleW ? p.velo.cibleW / (f.pct / 100) : undefined)
  const tresFacile = (min: number): Etape[] => [{ debutSec: 0, dureeSec: min * 60, libelle: 'Très facile, pédale souple (RPE ≤ 2)', w: cpEff ? arrondi5(cpEff * 0.5) : p.velo?.cibleW ? arrondi5(p.velo.cibleW * 0.8) : undefined }]

  if (couleur === 'rouge') {
    if (p.sport === 'velo' && malade) return { texte: 'Feu rouge, malade ou douleur : repos aujourd’hui.', etapes: tresFacile(30), modifiee: true }
    if (p.sport === 'velo') {
      // Endurance basse le temps prévu, au bas de la Z2 (56 % de la CP) ; l'intensité du jour n'est pas rattrapée
      const min = Math.max(30, p.dureeMin)
      const w = cpEff ? arrondi5(cpEff * 0.56) : p.velo?.cibleW ? arrondi5(p.velo.cibleW * 0.85) : undefined
      return { texte: `Feu rouge : pas d’intensité aujourd’hui. Endurance basse ${min} min (bas de ta Z2), ou repos si tu te sens mal. On ne rattrape pas la séance dure.`, etapes: [{ debutSec: 0, dureeSec: min * 60, libelle: 'Endurance basse, très régulière (RPE 2-3)', w }], modifiee: true }
    }
    if (p.sport === 'course') return { texte: 'Feu rouge : remplace par 30 min de footing très facile, ou repos complet.', modifiee: true }
    return { texte: 'Feu rouge : repos ou mobilité légère.', modifiee: true }
  }

  // Orange
  if (p.velo?.famille === 'test') return { texte: 'Feu orange : ton test est reporté à un autre jour de la semaine (il faut être frais pour qu’il soit juste). Fais 45 min de Z2 à la place.', modifiee: true }
  // Spéciales d'enduro : très intenses et engagées techniquement, jamais un jour orange
  if (p.velo?.famille === 'vtt-speciales') return { texte: 'Feu orange : pas de spéciales aujourd’hui (effort très intense et engagé). 45 min de VTT technique tranquille ou de Z2 à la place.', modifiee: true }
  // Séance dédiée au 1er seuil (13/11/2026) : un jour orange, de l'endurance sans les blocs, un quart plus courte
  if (p.velo?.formatId === 'sv1-dedie') {
    const min = arrondi5(p.dureeMin * 0.75)
    // Mise en route à 90 % de la Z2 (depuis le 23/11/2026) : on retrouve tes watts Z2 (avant : ÷ 0,85, 6 % trop haut)
    const w = etapes?.[0]?.w ? arrondi5(etapes[0].w / 0.9) : undefined
    return { texte: `Feu orange : endurance sans les blocs au 1er seuil (${min} min en Z2).`, etapes: [{ debutSec: 0, dureeSec: min * 60, libelle: 'Endurance Z2, sans les blocs au 1er seuil', w }], modifiee: true }
  }
  // Saison fixe (2/12/2026) : un tiers des efforts en moins, mêmes watts (les récupérations entre eux partent aussi)
  if (p.velo?.fixe && etapes && (intensiteVelo || p.velo.famille === 'sprints')) {
    const court = raccourcirFixe(etapes, p.velo.cpW ?? 0)
    if (court) return { texte: `Feu orange : version raccourcie, mêmes watts (${court.gardes} efforts sur ${court.total}, ${duree(Math.round(court.etapes.reduce((t, e) => t + e.dureeSec, 0) / 60))}).`, etapes: court.etapes, modifiee: true }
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

/** Garde les deux tiers des efforts d'une séance fixe (arrondi au-dessus), mêmes watts ; le reste du déroulé ne change pas.
 *  Une boucle d'efforts (« 3 × (15′ + 3′) ») garde les deux tiers de ses répétitions. */
export function raccourcirFixe(etapes: Etape[], cpW: number) {
  const fort = (w?: number, libelle = '') => libelle !== 'Échauffement' && (w === undefined || (cpW > 0 && w > cpW * 0.77))
  const effortsDe = (e: Etape) => (e.repetition ? (e.repetition.etapes.some((x) => fort(x.w, x.libelle)) ? e.repetition.fois : 0) : fort(e.w, e.libelle) ? 1 : 0)
  const total = etapes.reduce((n, e) => n + effortsDe(e), 0)
  if (total < 2) return undefined
  let reste = Math.ceil((total * 2) / 3)
  const gardes = reste
  const out: Etape[] = []
  for (const e of etapes) {
    const n = effortsDe(e)
    if (!n) { out.push(e); continue }
    if (reste <= 0) continue
    if (!e.repetition) { out.push(e); reste--; continue }
    const fois = Math.min(n, reste)
    reste -= fois
    const { etapes: sous, derniere } = e.repetition
    const bloc = sous.reduce((t, x) => t + x.dureeSec, 0)
    const fin = derniere ?? sous.length
    const dureeSec = bloc * (fois - 1) + sous.slice(0, fois === n ? fin : sous.length).reduce((t, x) => t + x.dureeSec, 0)
    out.push({ ...e, dureeSec, libelle: e.libelle.replace(/^\d+ ×/, `${fois} ×`), repetition: { ...e.repetition, fois, ...(fois === n ? {} : { derniere: undefined }) } })
  }
  let t = 0
  return { gardes, total, etapes: out.map((e) => { const x = { ...e, debutSec: t }; t += e.dureeSec; return x }) }
}
