import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import type { Etape } from '../../../metrics/programme'
import type { SeancePrevue } from '../types'

/**
 * Version de la séance du jour choisie sur Aujourd'hui (10/12/2026) : raccourcie par le feu, ou complète si tu la gardes.
 * Zwift, la montre et le compteur reçoivent cette version, et elle n'est plus écrasée par la séance complète.
 */
export const CLE_VERSION_DU_JOUR = 'version-du-jour'
export interface VersionDuJour { date: string; prevueId: string; titre?: string; etapes?: Etape[] }

/** Séance à envoyer (titre et déroulé) : la version du jour si elle existe, sinon la séance prévue. */
export async function versionAEnvoyer(p: SeancePrevue): Promise<{ p: SeancePrevue; etapes?: Etape[] }> {
  const v = (await db.reglages.get(CLE_VERSION_DU_JOUR))?.valeur as VersionDuJour | undefined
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
