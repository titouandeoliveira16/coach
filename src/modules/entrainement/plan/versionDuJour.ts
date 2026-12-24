import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import type { Etape } from '../../../metrics/programme'
import { facteurDehors, recalerEtapes } from '../../../metrics/lieu'
import type { ReglagesEntrainement, SeancePrevue } from '../types'
import { adapterDuJour } from './adaptation'

/**
 * Version de la séance du jour choisie sur Aujourd'hui (10/12/2026) : raccourcie par le feu, ou complète si tu la gardes.
 * Zwift, la montre et le compteur reçoivent cette version, et elle n'est plus écrasée par la séance complète.
 */
export const CLE_VERSION_DU_JOUR = 'version-du-jour'
/** `repos` : malade, la séance du jour est retirée de Zwift / de la montre (audit du 16/12/2026) */
export interface VersionDuJour { date: string; prevueId: string; titre?: string; etapes?: Etape[]; repos?: boolean }

/** Séance à envoyer (titre et déroulé) : la version du jour si elle existe, sinon la séance prévue. */
export async function versionAEnvoyer(p: SeancePrevue): Promise<{ p: SeancePrevue; etapes?: Etape[]; repos?: boolean }> {
  const v = (await db.reglages.get(CLE_VERSION_DU_JOUR))?.valeur as VersionDuJour | undefined
  if (v?.repos && v.date === p.date && v.prevueId === p.id) return { p, repos: true }
  if (v?.etapes && v.date === p.date && v.prevueId === p.id) return { p: { ...p, titre: v.titre ?? p.titre }, etapes: v.etapes }
  return { p, etapes: p.velo?.etapes }
}

/** Enregistre la version du jour (si elle a changé) et met à jour les séances déjà envoyées. */
export async function noterVersionDuJour(v: VersionDuJour) {
  const avant = (await db.reglages.get(CLE_VERSION_DU_JOUR))?.valeur
  if (JSON.stringify(avant) === JSON.stringify(v)) return
  await enregistrer(db.reglages, { id: CLE_VERSION_DU_JOUR, valeur: v })
  await import('./envois').then((m) => m.mettreAJourTousEnvois()).catch(() => {})
}

/**
 * Déroulé contre lequel la séance faite est contrôlée (audit du 16/12/2026) : un jour orange sans « séance complète »,
 * la version raccourcie (sinon « Séance pas tenue » alors que tu as fait ce qui était demandé) ; un jour rouge, pas de
 * contrôle (l'endurance basse n'a pas de plage à tenir).
 */
/** Facteur des sorties dehors d'après tes réglages (1 sans CP de dehors ou si l'écart est faible). */
export async function facteurDehorsActuel() {
  const r = (await db.reglages.get('entrainement'))?.valeur as Partial<ReglagesEntrainement> | undefined
  return facteurDehors(r?.cpW, r?.cpDehorsW)
}

export async function etapesAControler(p: SeancePrevue, dehors = false): Promise<Etape[] | undefined> {
  // Sortie dehors avec une CP de dehors (24/12/2026) : plages recalées sur elle
  const k = dehors ? await facteurDehorsActuel() : 1
  const etapes = p.velo?.etapes && recalerEtapes(p.velo.etapes, k)
  const d = await db.decisions.get(p.date)
  if (!etapes || !d || d.force || d.couleur === 'vert') return etapes
  if (d.couleur === 'rouge') return undefined
  const a = adapterDuJour(p, 'orange')
  return a.modifiee && a.etapes?.length ? recalerEtapes(a.etapes, k) : etapes
}
