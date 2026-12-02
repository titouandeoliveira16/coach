import { db } from '../core/db'
import { enregistrer } from '../core/stockage'
import { CLE_SAISON_FIXE, verifierSaisonFixe, type SaisonFixe } from '../modules/entrainement/fixe/saisonFixe'

/**
 * Import de données personnelles depuis un fichier gardé sur le téléphone (jamais dans le code, le dépôt est public).
 * Chaque partie est facultative :
 *  - profil : taille, date de naissance, FC max… (fusionné avec le profil) ;
 *  - entrainement : réglages d'entraînement (ex. zones), seulement s'ils ne sont pas déjà enregistrés ;
 *  - recordsPuissance : records de départ de la courbe de puissance (durée en s → watts et date) ;
 *  - comptesDepart : solde (€) et date de départ de comptes du Budget déjà créés ;
 *  - bornesFc : bornes hautes de FC des zones vélo Z1 à Z4 (bpm), appliquées aux zones existantes (remplacent les anciennes) ;
 *  - saisonFixe : saison écrite et vérifiée à la main (2/12/2026) : elle remplace le moteur pour ce compte.
 */
export interface FichierDonnees {
  profil?: Record<string, unknown>
  entrainement?: Record<string, unknown>
  recordsPuissance?: Record<string, { w: number; date: string }>
  comptesDepart?: Record<string, { solde: number; date: string }>
  bornesFc?: [number, number, number, number]
  saisonFixe?: SaisonFixe
}

export function lireFichierDonnees(texte: string): FichierDonnees {
  let f: FichierDonnees
  try {
    f = JSON.parse(texte)
  } catch {
    throw new Error('Fichier illisible.')
  }
  if (!f || typeof f !== 'object' || !(f.profil || f.entrainement || f.recordsPuissance || f.comptesDepart || f.bornesFc || f.saisonFixe))
    throw new Error('Rien à importer dans ce fichier.')
  // Comptes du Budget : un solde en nombre et une vraie date, sinon des soldes « NaN » partout
  for (const [id, v] of Object.entries(f.comptesDepart ?? {}))
    if (typeof v?.solde !== 'number' || !Number.isFinite(v.solde) || typeof v.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.date))
      throw new Error(`Compte « ${id} » : solde (nombre) et date (AAAA-MM-JJ) attendus.`)
  if (f.bornesFc && (!Array.isArray(f.bornesFc) || f.bornesFc.some((b) => typeof b !== 'number' || !Number.isFinite(b))))
    throw new Error('Bornes de FC : 4 nombres attendus.')
  if (f.saisonFixe) f.saisonFixe = verifierSaisonFixe(f.saisonFixe)
  return f
}

/** Applique le fichier. Renvoie la liste de ce qui a été fait (en français). */
export async function importerDonnees(f: FichierDonnees) {
  const fait: string[] = []
  const lire = async (id: string) => ((await db.reglages.get(id))?.valeur as Record<string, unknown> | undefined) ?? {}
  if (f.profil) {
    await enregistrer(db.reglages, { id: 'profil', valeur: { ...(await lire('profil')), ...f.profil } })
    fait.push('profil')
  }
  if (f.entrainement) {
    const actuel = await lire('entrainement')
    const manquants = Object.fromEntries(Object.entries(f.entrainement).filter(([k]) => actuel[k] === undefined))
    if (Object.keys(manquants).length) {
      await enregistrer(db.reglages, { id: 'entrainement', valeur: { ...actuel, ...manquants } })
      fait.push('réglages d’entraînement')
    }
  }
  if (f.recordsPuissance) {
    await enregistrer(db.reglages, { id: 'recordsPuissance', valeur: { ...(await lire('recordsPuissance')), ...f.recordsPuissance } })
    fait.push(`${Object.keys(f.recordsPuissance).length} records de puissance`)
  }
  if (f.bornesFc?.length === 4) {
    const e = await lire('entrainement')
    const zones = (e.zonesVelo as { fcMin?: number; fcMax?: number }[] | undefined) ?? []
    if (zones.length) {
      const b = f.bornesFc
      const zonesVelo = zones.map((z, i) => ({ ...z, ...(i <= 3 ? { fcMax: b[i] } : {}), ...(i >= 1 && i <= 4 ? { fcMin: b[i - 1] } : {}) }))
      await enregistrer(db.reglages, { id: 'entrainement', valeur: { ...e, zonesVelo } })
      fait.push('zones de FC')
    }
  }
  let comptes = 0
  for (const [id, { solde, date }] of Object.entries(f.comptesDepart ?? {})) {
    const c = await db.comptes.get(id)
    if (!c) continue
    const { verseInitial: _v, ...reste } = c
    await enregistrer(db.comptes, { ...reste, soldeInitial: Math.round(solde * 100), dateDepart: date })
    comptes++
  }
  if (comptes) fait.push(`${comptes} comptes du Budget`)
  if (f.saisonFixe) {
    await enregistrer(db.reglages, { id: CLE_SAISON_FIXE, valeur: f.saisonFixe })
    const { appliquerSaisonFixe } = await import('../modules/entrainement/fixe/saisonFixe')
    await appliquerSaisonFixe()
    fait.push(`ta saison (${f.saisonFixe.semaines.length} semaines)`)
  }
  return fait
}
