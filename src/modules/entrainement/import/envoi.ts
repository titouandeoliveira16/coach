import { facteurDehorsActuel, versionAEnvoyer } from '../plan/versionDuJour'
import { recalerEtapes } from '../../../metrics/lieu'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { type Etape } from '../../../metrics/programme'
import type { SeancePrevue } from '../types'
import { appeler } from './intervals'

/**
 * Envoi d'une séance vélo vers la montre (Garmin) ou Zwift, en passant par le calendrier Intervals.icu :
 * Intervals l'envoie à Garmin Connect (« Upload planned workouts ») et à Zwift si elle est marquée « intérieur ».
 * Watts réels, sans ERG. Les envois sont retenus dans un réglage synchronisé (ils survivent au recalcul de la semaine).
 */
export type Cible = 'garmin' | 'zwift'
/** `signature` : la séance telle qu'envoyée (date, titre, étapes) ; si elle change, l'envoi est mis à jour (16/11/2026) */
export interface Envoi { id: string; cible: Cible; le: string; signature?: string; date?: string }

const CLE = 'envois-intervals'
/** Réponse d'Intervals pour une séance qui n'existe plus */
const INTROUVABLE = /\b404\b|not found|introuvable/i
/** Retire une séance d'Intervals ; vrai si elle n'y est plus (déjà effacée comprise), faux si le retrait a échoué. */
const retirerDIntervals = (id: string) => appeler('retirer', { id }).then(() => true, (e: Error) => INTROUVABLE.test(e.message))
const lireEnvois = async () => ((await db.reglages.get(CLE))?.valeur as Record<string, Envoi> | undefined) ?? {}
export const useEnvoi = (prevueId: string) => useLiveQuery(async () => (await lireEnvois())[prevueId] ?? null, [prevueId])

/** Durée au format d'Intervals : 30s, 10m, 1m30s, 1h40m. */
export function dureeIntervals(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${s || (!h && !m) ? `${s}s` : ''}`
}

/** Libellé court (avant les « : »), sans chiffres ni zones que le lecteur d'Intervals prendrait pour une durée, des watts ou une zone. */
const NOMS_ZONES: Record<string, string> = { Z1: 'Récup', Z2: 'Endurance', Z3: 'Tempo', Z4: 'Seuil', Z5: 'VO2' }
const libelle = (t: string) => t.split(':')[0]
  .replace(/\b1er\b/g, 'Premier').replace(/\b2e\b/g, 'Deuxième')
  .replace(/\bZ([1-5])\b/g, (z) => NOMS_ZONES[z])
  .replace(/[0-9'"%×+/()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 35)

/** Texte de la séance au format du « workout builder » d'Intervals.icu : une ligne par étape, watts absolus (milieu de la plage),
 *  repère de cadence quand il y en a un. */
/** Repère de cadence envoyé en une seule valeur (milieu de la plage) : la forme la plus simple pour Intervals. */
const cadenceMilieu = (c: string) => {
  const [a, b] = c.split('-').map(Number)
  return Math.round(((a + (b || a)) / 2) / 5) * 5
}
const ligne = (e: Pick<Etape, 'libelle' | 'dureeSec' | 'w' | 'cadence'>) =>
  `- ${libelle(e.libelle)} ${dureeIntervals(e.dureeSec)} ${e.w ? `${e.w}w` : 'freeride'}${e.cadence ? ` ${cadenceMilieu(e.cadence)}rpm` : ''}`.replace(/\s+/g, ' ')

/**
 * Séries complètes (3/12/2026, demande de Titouan) : une boucle « sans la dernière récup » part en « 3x » entier (sinon
 * Zwift et Intervals voyaient « 2x » puis un effort seul) ; la récup ajoutée est reprise sur l'étape facile qui suit.
 */
export function seriesCompletes(etapes: Etape[]): Etape[] {
  const liste = etapes.map((e) => ({ ...e }))
  for (const [i, e] of liste.entries()) {
    const r = e.repetition
    const apres = liste[i + 1]
    if (!r || r.derniere === undefined || r.derniere >= r.etapes.length || !apres || apres.repetition) continue
    const manque = r.etapes.slice(r.derniere)
    // L'étape qui suit doit être plus facile que l'effort (récup, retour au calme) : on y prend la récup ajoutée
    const ajout = manque.reduce((t, s) => t + s.dureeSec, 0)
    // Au plus 1 minute de plus sur la séance, sinon la boucle garde sa fin courte
    if (apres.w === undefined || ajout > apres.dureeSec + 60 || r.etapes.every((s) => s.w !== undefined && apres.w! >= s.w)) continue
    liste[i] = { ...e, dureeSec: e.dureeSec + ajout, repetition: { fois: r.fois, etapes: r.etapes } }
    apres.dureeSec = apres.dureeSec - ajout >= 60 ? apres.dureeSec - ajout : 0
  }
  return liste.filter((e) => e.dureeSec > 0)
}

/** Texte envoyé : une répétition part en bloc « 3x » (Zwift et Garmin le lisent), pas une ligne par minute. */
export function texteIntervals(etapes: Etape[]) {
  const blocs: string[] = []
  for (const e of seriesCompletes(etapes)) {
    if (!e.repetition) { if (e.dureeSec > 0) blocs.push(ligne(e)); continue }
    const { fois, etapes: sous, derniere } = e.repetition
    const pleines = derniere !== undefined && derniere < sous.length ? fois - 1 : fois
    const lignes = sous.filter((s) => s.dureeSec > 0).map(ligne)
    if (pleines >= 2) blocs.push(`\n${pleines}x\n${lignes.join('\n')}\n`)
    else if (pleines === 1) blocs.push(...lignes)
    if (pleines < fois) blocs.push(...sous.slice(0, derniere).filter((s) => s.dureeSec > 0).map(ligne))
  }
  return blocs.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
/** Durée de ce qui part vraiment (séries complètes comprises). */
const dureeEnvoyee = (etapes: Etape[]) => seriesCompletes(etapes).reduce((t, e) => t + e.dureeSec, 0)

export const signatureSeance = (p: Pick<SeancePrevue, 'date' | 'titre'>, etapes: Etape[]) => JSON.stringify([p.date, p.titre, texteIntervals(etapes)])

export async function envoyerSeance(p: SeancePrevue, etapes: Etape[], cible: Cible) {
  const envois = await lireEnvois()
  const avant = envois[p.id]
  // La montre, c'est dehors : watts recalés sur ta CP de dehors si tu en as une (24/12/2026) ; la signature reste celle
  // de la séance prévue, pour que la mise à jour automatique la reconnaisse
  const envoyees = cible === 'garmin' ? recalerEtapes(etapes, await facteurDehorsActuel()) : etapes
  const corps = { date: p.date, nom: p.titre, description: texteIntervals(envoyees), dureeSec: dureeEnvoyee(envoyees), indoor: cible === 'zwift' }
  // Séance effacée à la main dans Intervals (audit du 16/12/2026) : la mise à jour échoue (introuvable), on la recrée
  const { id } = await appeler<{ id: string }>('planifier', { id: avant?.id, ...corps }).catch((e: Error) => {
    if (avant?.id && INTROUVABLE.test(e.message)) return appeler<{ id: string }>('planifier', corps)
    throw e
  })
  await enregistrer(db.reglages, { id: CLE, valeur: { ...(await lireEnvois()), [p.id]: { id, cible, le: new Date().toISOString(), signature: signatureSeance(p, etapes), date: p.date } } })
}

/**
 * Séances déjà envoyées puis recalculées (16/11/2026 : une séance envoyée à Zwift à 2 h, ramenée ensuite à 95 min, était
 * restée à 2 h sur Zwift) : la nouvelle version remplace l'ancienne, toute seule, tant que la séance est à venir.
 * Un envoi d'avant cette version (sans signature) est renvoyé une fois.
 */
export async function mettreAJourEnvois() {
  const envois = await lireEnvois()
  const jour = new Date().toLocaleDateString('sv-SE')
  for (const [prevueId, envoi] of Object.entries(envois)) {
    const p = await db.prevues.get(prevueId)
    // Séance changée de jour par le recalcul, supprimée ou abandonnée (16/11/2026) : l'ancienne version est retirée de
    // Zwift / la montre, sinon elle y restait en double
    // (les envois d'avant cette version n'ont pas de date : celle de l'identifiant « auto-AAAA-MM-JJ-velo »)
    const date = envoi.date ?? prevueId.match(/\d{4}-\d{2}-\d{2}/)?.[0]
    // (et séance annulée « pas faite » ou reportée, 7/12/2026 : elle restait sur Zwift)
    if ((!p || p.statut === 'abandonnee' || p.statut === 'non-faite' || p.statut === 'reportee') && date && date >= jour) {
      // Retrait raté (pas de réseau) : l'envoi reste noté, il sera retenté à la prochaine mise à jour (audit du 16/12/2026)
      if (!(await retirerDIntervals(envoi.id))) continue
      const { [prevueId]: _retire, ...reste } = await lireEnvois()
      await enregistrer(db.reglages, { id: CLE, valeur: reste })
      continue
    }
    if (!p || p.statut !== 'prevue' || p.date < jour) continue
    // Séance du jour raccourcie par le feu (10/12/2026) : c'est elle qui part, pas la séance complète
    const { p: q, etapes, repos } = await versionAEnvoyer(p)
    // Malade (audit du 16/12/2026) : la séance du jour est retirée
    if (repos) { await retirerSeance(p); continue }
    if (!etapes?.length) continue
    if (envoi.signature === signatureSeance(q, etapes)) continue
    await envoyerSeance(q, etapes, envoi.cible).catch(() => {})
  }
}

export async function retirerSeance(p: SeancePrevue) {
  const envois = await lireEnvois()
  const envoi = envois[p.id]
  if (!envoi) return
  if (!(await retirerDIntervals(envoi.id))) return
  const { [p.id]: _retire, ...reste } = await lireEnvois()
  await enregistrer(db.reglages, { id: CLE, valeur: reste })
}
