import { aujourdhui } from '../../core/dates'
import { db } from '../../core/db'
import { enregistrer } from '../../core/stockage'
import { dernierReleve, soldeAu } from './calculs'
import { CLE_IMPORTS_SUPPRIMES, cleImport, empreinte } from './donnees'
import type { Mouvement, TypeMouvement } from './types'

/**
 * Import de mouvements depuis un fichier (JSON) gardé sur le téléphone : sert à rattraper un mois passé
 * sans rien écrire dans le code de l'appli (le dépôt GitHub est public).
 * Montants en euros dans le fichier ; « soldes » règle le solde actuel de certains comptes.
 */
export interface FichierImport {
  mouvements: {
    id?: string
    type: TypeMouvement
    montant: number
    date: string
    compte?: string
    vers?: string
    categorie?: string
    note?: string
    /** Revenu : catégorie de dépense remboursée (le revenu devient un « Remboursement » qui vient en moins de cette dépense) */
    rembourse?: string
  }[]
  /** Solde actuel à régler, par compte (euros) */
  soldes?: Record<string, number>
}

const TYPES: TypeMouvement[] = ['depense', 'revenu', 'virement', 'investissement']
const MONTANT_MAX = 1_000_000

/** Vraie date du calendrier ("2026-02-30" refusé). */
const dateValide = (t: unknown) => {
  if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return false
  const d = new Date(`${t}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t
}
const texteOuRien = (t: unknown) => t === undefined || typeof t === 'string'

/** Lit et vérifie tout le fichier avant d'écrire quoi que ce soit. Lève une erreur claire si quelque chose ne va pas. */
export function lireImport(texte: string): FichierImport {
  let f: FichierImport
  try {
    f = JSON.parse(texte)
  } catch {
    throw new Error('Fichier illisible. Pour le relevé de ta banque, choisis le format CSV ; sinon, il faut un fichier préparé pour l’appli.')
  }
  if (!Array.isArray(f?.mouvements)) throw new Error('Aucun mouvement dans ce fichier.')
  f.mouvements.forEach((m, i) => {
    const ligne = `Ligne ${i + 1} incorrecte`
    if (!m || typeof m !== 'object') throw new Error(`${ligne}.`)
    if (!TYPES.includes(m.type)) throw new Error(`${ligne} : le type doit être depense, revenu, virement ou investissement.`)
    if (typeof m.montant !== 'number' || !Number.isFinite(m.montant) || m.montant <= 0 || m.montant > MONTANT_MAX) throw new Error(`${ligne} : le montant doit être un nombre positif, en euros (ex. 12.5).`)
    if (!dateValide(m.date)) throw new Error(`${ligne} : la date doit s’écrire AAAA-MM-JJ (ex. 2026-12-14).`)
    if (![m.id, m.compte, m.vers, m.categorie, m.note, m.rembourse].every(texteOuRien)) throw new Error(`${ligne} : texte attendu.`)
    if ((m.type === 'virement' || m.type === 'investissement') && !m.vers) throw new Error(`${ligne} : compte d’arrivée (« vers ») manquant.`)
  })
  if (f.soldes !== undefined && (typeof f.soldes !== 'object' || Object.values(f.soldes).some((v) => typeof v !== 'number' || !Number.isFinite(v))))
    throw new Error('Soldes incorrects : un nombre par compte.')
  return f
}

/**
 * Identifiants stables, toujours moins de 200 caractères (limite du serveur). Ni la catégorie (audit du 14/12/2026 :
 * corriger une catégorie puis réimporter changeait l'identifiant et créait un doublon), ni le libellé en clair (une
 * empreinte). Deux lignes identiques du fichier (deux cafés le même jour) gardent chacune la leur (-2, -3…).
 */
function identifiants(f: FichierImport): string[] {
  const vus = new Map<string, number>()
  return f.mouvements.map((m) => {
    if (m.id) return m.id.slice(0, 190)
    // Rien de lisible dans l'identifiant (audit du 14/12/2026) : il reste sur le serveur après une suppression
    const contenu = `${m.date}|${m.type}|${Math.round(m.montant * 100)}|${m.compte ?? ''}|${m.vers ?? ''}|${m.note ?? ''}`
    const id = `import-${empreinte(contenu)}${empreinte(`#${contenu}`)}`
    const n = (vus.get(id) ?? 0) + 1
    vus.set(id, n)
    return n > 1 ? `${id}-${n}` : id
  })
}

const centimesDe = (m: FichierImport['mouvements'][number]) => Math.round(m.montant * 100)
const cleLigne = (m: FichierImport['mouvements'][number]) => cleImport({ date: m.date, type: m.type, montant: centimesDe(m), note: m.note?.slice(0, 500) })

/**
 * Lignes déjà importées : même identifiant, ou même contenu qu'un mouvement importé (même avec une catégorie corrigée,
 * ou importé avec les anciens identifiants), ou importées puis supprimées (elles ne reviennent pas). Chaque mouvement
 * déjà là ne vaut que pour une ligne (deux cafés identiques).
 */
async function dejaLa(f: FichierImport): Promise<boolean[]> {
  const ids = identifiants(f)
  const restant = new Map<string, number>()
  const ajouter = (k: string) => restant.set(k, (restant.get(k) ?? 0) + 1)
  for (const m of await db.mouvements.toArray()) if (m.id.startsWith('import-')) ajouter(cleImport(m))
  // Anciennes clés en clair (version 16.29.0) : comparées par leur empreinte
  for (const k of ((await db.reglages.get(CLE_IMPORTS_SUPPRIMES))?.valeur as string[] | undefined) ?? []) ajouter(k.includes('|') ? empreinte(k) : k)
  const res: boolean[] = []
  for (const [i, m] of f.mouvements.entries()) {
    const k = cleLigne(m)
    const n = restant.get(k) ?? 0
    if (n > 0) restant.set(k, n - 1)
    res.push(n > 0 || !!(await db.mouvements.get(ids[i])))
  }
  return res
}

/** Écart entre deux jours, en jours */
const ecart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/**
 * Lignes du fichier (indices) qui ressemblent à un mouvement saisi à la main ou confirmé : même type, même montant, à
 * 3 jours près (audit du 14/12/2026 : la banque passe souvent une ligne 1 à 2 jours après l'abonnement confirmé).
 */
export async function ressemblants(f: FichierImport): Promise<number[]> {
  const deja = await dejaLa(f)
  const libres = (await db.mouvements.toArray()).filter((x) => !x.id.startsWith('import-'))
  const pris = new Set<string>()
  const res: number[] = []
  for (const [i, m] of f.mouvements.entries()) {
    if (deja[i]) continue
    const x = libres.find((x) => !pris.has(x.id) && x.type === m.type && x.montant === centimesDe(m) && ecart(x.date, m.date) <= 3)
    if (x) { pris.add(x.id); res.push(i) }
  }
  return res
}

/** Ajoute les lignes du fichier qui ne sont pas déjà là (sauf les indices de `sauf` : lignes en double écartées). */
export async function importer(f: FichierImport, sauf: ReadonlySet<number> = new Set()) {
  const categories = new Set((await db.categories.toArray()).map((c) => c.id))
  const comptes = new Set((await db.comptes.toArray()).map((c) => c.id))
  // Tout est vérifié avant la première écriture : pas d'import à moitié fait
  f.mouvements.forEach((m, i) => {
    if (m.compte && !comptes.has(m.compte)) throw new Error(`Ligne ${i + 1} : compte « ${m.compte} » inconnu.`)
    if (m.vers && !comptes.has(m.vers)) throw new Error(`Ligne ${i + 1} : compte d’arrivée « ${m.vers} » inconnu.`)
  })
  const ids = identifiants(f)
  const deja = await dejaLa(f)
  let ajoutes = 0
  let ecartes = 0
  for (const [i, m] of f.mouvements.entries()) {
    const id = ids[i]
    if (deja[i]) continue
    if (sauf.has(i)) { ecartes++; continue }
    const compteId = m.compte ?? 'courant'
    const mouvement: Mouvement = {
      id, type: m.type, montant: Math.round(m.montant * 100), date: m.date, compteId,
      ...(m.type === 'depense' || m.type === 'revenu'
        ? { categorieId: m.categorie && categories.has(m.categorie) ? m.categorie : m.type === 'revenu' ? 'autre-revenu' : 'divers' }
        : { versCompteId: m.vers }),
      ...(m.type === 'revenu' && m.rembourse && categories.has(m.rembourse) ? { categorieId: 'remboursement', rembourse: m.rembourse } : {}),
      ...(m.note ? { note: m.note.slice(0, 500) } : {}),
    }
    await enregistrer(db.mouvements, mouvement)
    ajoutes++
  }
  // Soldes du jour : le dernier relevé du compte (s'il y en a un) ou son solde de départ est recalé pour tomber juste aujourd'hui
  const [mouvements, releves] = [await db.mouvements.toArray(), await db.releves.toArray()]
  for (const [id, euros] of Object.entries(f.soldes ?? {})) {
    const c = await db.comptes.get(id)
    if (!c) continue
    const ecart = Math.round(euros * 100) - soldeAu(c, mouvements, releves, aujourdhui())
    const releve = dernierReleve(c.id, releves.filter((r) => r.date <= aujourdhui() && r.date >= c.dateDepart))
    if (releve) await enregistrer(db.releves, { ...releve, valeur: releve.valeur + ecart })
    else await enregistrer(db.comptes, { ...c, soldeInitial: c.soldeInitial + ecart })
  }
  return { ajoutes, deja: f.mouvements.length - ajoutes - ecartes, ecartes }
}

/** Résumé avant import : nombre de lignes, dépenses et revenus. */
export function resumeImport(f: FichierImport) {
  const somme = (t: TypeMouvement) => f.mouvements.filter((m) => m.type === t).reduce((a, m) => a + Math.round(m.montant * 100), 0)
  return { lignes: f.mouvements.length, depenses: somme('depense'), revenus: somme('revenu') }
}
