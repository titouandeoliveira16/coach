import type { Table } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext } from 'react'
import { aujourdhui, decalerJour } from '../../core/dates'
import { db } from '../../core/db'
import { useReglage } from '../../core/reglages'
import { enregistrer, supprimer } from '../../core/stockage'
import { decalerMois, depensesParCategorie, echeance, moisDe, partJoint, plafondDe, premierJour, racine, seuilFranchi, type Donnees } from './calculs'
import { COULEUR_A_CLASSER, fusionnerDoublons, installerCategories, migrerCategoriesV4 } from './categoriesDepart'
import type { Abonnement, Categorie, Compte, EtatAbonnement, Mouvement, Plafond, Releve, TypeCompte } from './types'

const lireTout = async (): Promise<Donnees> => ({
  comptes: (await db.comptes.toArray()).sort((a, b) => a.ordre - b.ordre),
  mouvements: (await db.mouvements.orderBy('date').reverse().toArray()),
  categories: (await db.categories.toArray()).sort((a, b) => a.ordre - b.ordre),
  plafonds: await db.plafonds.toArray(),
  releves: await db.releves.toArray(),
  ...(await lireAbonnements()),
})

/**
 * Données partagées par l'écran du Budget (audit du 14/12/2026) : ses onglets et la saisie les reprennent au lieu de
 * relire toute la base chacun de leur côté. `null` : pas d'écran du Budget autour (Réglages), lecture directe.
 */
export const ContexteBudget = createContext<Donnees | undefined | null>(null)

/** Toutes les données du module, tenues à jour (undefined pendant le chargement). */
export function useBudget(): Donnees | undefined {
  const partage = useContext(ContexteBudget)
  const lu = useLiveQuery(() => (partage !== null ? undefined : lireTout()), [partage !== null])
  return partage !== null ? partage : lu
}

/** Lecture propre à l'écran du Budget, à poser dans `ContexteBudget`. */
export function useBudgetRacine(): Donnees | undefined {
  return useLiveQuery(lireTout)
}

// ---------- Abonnements (réglage synchronisé « abonnements ») ----------

const CLE_ABONNEMENTS = 'abonnements'
interface ReglageAbonnements { abonnements: Abonnement[]; etatsAbonnements: Record<string, EtatAbonnement> }
/**
 * Avant de modifier ce réglage (un seul bloc pour tous les abonnements), on reprend d'abord la dernière version du
 * serveur, au plus 3 secondes (audit du 14/12/2026) : avec deux appareils, une copie ancienne effaçait sinon une
 * confirmation faite sur l'autre. Hors ligne : on écrit tout de suite.
 */
async function rafraichir() {
  const attente = new Promise((fin) => setTimeout(fin, 3000))
  await Promise.race([import('../../core/synchro').then((m) => m.synchroniser()).catch(() => {}), attente])
}
async function lireAbonnements(): Promise<ReglageAbonnements> {
  const v = (await db.reglages.get(CLE_ABONNEMENTS))?.valeur as Partial<ReglageAbonnements> | undefined
  return { abonnements: v?.abonnements ?? [], etatsAbonnements: v?.etatsAbonnements ?? {} }
}
const ecrireAbonnements = (v: ReglageAbonnements) => enregistrer(db.reglages, { id: CLE_ABONNEMENTS, valeur: v })

export async function enregistrerAbonnement(a: Abonnement) {
  await rafraichir()
  const v = await lireAbonnements()
  await ecrireAbonnements({ ...v, abonnements: [...v.abonnements.filter((x) => x.id !== a.id), a] })
}

/** Supprimer (résiliation) : plus rien de prévu ; les mouvements déjà enregistrés restent. */
export async function supprimerAbonnement(id: string) {
  await rafraichir()
  const v = await lireAbonnements()
  await ecrireAbonnements({ ...v, abonnements: v.abonnements.filter((x) => x.id !== id) })
}

async function noterEtat(a: Abonnement, mois: string, etat: EtatAbonnement) {
  await rafraichir()
  const v = await lireAbonnements()
  await ecrireAbonnements({ ...v, etatsAbonnements: { ...v.etatsAbonnements, [`${a.id}|${mois}`]: etat } })
}

/**
 * « Oui, c'est passé » (avec le vrai montant si différent) : le mouvement est enregistré à la date d'échéance.
 * Un seul mouvement par abonnement et par mois (identifiant fixe, audit du 14/12/2026) : un double toucher, ou une
 * confirmation sur deux appareils, ne le compte pas deux fois.
 */
export async function confirmerAbonnement(a: Abonnement, mois: string, montant = a.montant) {
  const jour = aujourdhui()
  const date = echeance(a, mois) <= jour ? echeance(a, mois) : jour
  const id = `abonnement-${a.id}-${mois}`
  if (a.versCompteId) {
    // Virement régulier (ta part du compte joint) : de l'épargne, pas une dépense
    await enregistrerMouvement({ id, type: 'virement', montant, date, compteId: a.compteId, versCompteId: a.versCompteId, note: a.nom, abonnementId: a.id })
    await noterEtat(a, mois, { statut: 'paye' })
    return
  }
  // Abonnement d'une catégorie de revenu = revenu régulier attendu (salaire, bourse…)
  const type = (await db.categories.get(a.categorieId))?.genre === 'revenu' ? 'revenu' : 'depense'
  await enregistrerMouvement({ id, type, montant, date, compteId: a.compteId, categorieId: a.categorieId, note: a.nom, abonnementId: a.id })
  await noterEtat(a, mois, { statut: 'paye' })
}
/** « Pas ce mois-ci » : rien n'est enregistré, l'abonnement reste pour les mois suivants. */
export const sauterAbonnement = (a: Abonnement, mois: string) => noterEtat(a, mois, { statut: 'saute' })
/** « Pas encore » : redemandé demain. */
export const relancerAbonnement = (a: Abonnement, mois: string) => noterEtat(a, mois, { relance: decalerJour(aujourdhui(), 1) })

// ---------- Réglages du module ----------

export interface ReglagesBudget {
  rappelActif: boolean
  /** "21:00" (par quarts d'heure) */
  rappelHeure: string
  /** Rappel des relevés le 5 du mois (par défaut : oui) */
  rappelReleves?: boolean
  /** Contrôle du solde du compte courant chaque dimanche (par défaut : oui) */
  rappelControle?: boolean
  /** Rappel « abonnements à vérifier » le jour du prélèvement (par défaut : oui) */
  rappelAbonnements?: boolean
  /** Jour du dernier contrôle du solde fait */
  dernierControle?: string
  /** « C'est à jour » touché sur « Rien noté depuis… » (14/12/2026) : rien à rattraper jusqu'à ce jour */
  aJourLe?: string
  /** Dernier bilan mensuel fermé ("2026-10") */
  bilanVu?: string
  /** Mises à jour uniques déjà faites */
  version?: number
  /** Objectifs mensuels (centimes, 3/12/2026) : versé sur les livrets, investi sur les placements */
  objectifEpargne?: number
  objectifInvest?: number
  /** Règle du calculateur en % (besoins, loisirs, mis de côté ; total 100), 14/12/2026. Par défaut 50/30/20 */
  parts?: Parts
}
/** Besoins, loisirs, mis de côté, en % */
export type Parts = [number, number, number]
export const PARTS_DEFAUT: Parts = [50, 30, 20]
export const nomParts = (p: Parts = PARTS_DEFAUT) => p.join('/')
export const useReglagesBudget = () => useReglage<ReglagesBudget>('budget', { rappelActif: false, rappelHeure: '21:00' })

// ---------- Démarrage ----------

export const COMPTES_DEPART: { id: string; nom: string; type: TypeCompte }[] = [
  { id: 'courant', nom: 'Compte courant', type: 'courant' },
  { id: 'livret-a', nom: 'Livret A', type: 'epargne' },
  { id: 'livret-jeune', nom: 'Livret Jeune', type: 'epargne' },
  { id: 'especes', nom: 'Espèces', type: 'especes' },
  { id: 'bricks', nom: 'Bricks', type: 'investissement' },
  { id: 'compte-titres', nom: 'Compte-titres', type: 'investissement' },
  { id: 'pea', nom: 'PEA', type: 'investissement' },
]

/**
 * Crée les comptes de départ et les catégories toutes faites. Seuls le compte courant et les comptes remplis sont créés
 * (audit du 14/12/2026 : avant, les 7, avec des relevés demandés chaque mois pour des placements qu'on n'a pas).
 * Rien n'est « à faire » le premier jour : le contrôle du solde vient d'être fait (les soldes tapés) et il n'y a pas de bilan.
 */
export async function demarrer(soldes: Record<string, number>, jour = aujourdhui(), jourEpargne = jour) {
  for (const [i, c] of COMPTES_DEPART.entries()) {
    if (c.id !== 'courant' && soldes[c.id] === undefined) continue
    const dateDepart = c.type === 'epargne' || c.type === 'investissement' ? jourEpargne : jour
    await enregistrer(db.comptes, { ...c, soldeInitial: soldes[c.id] ?? 0, dateDepart, ordre: i })
  }
  await installerCategories()
  const actuel = moisDe(aujourdhui())
  const depart = jour < jourEpargne ? jour : jourEpargne
  // Les mises à jour uniques ne concernent pas un nouveau départ
  await noterVersion(VERSION, {
    dernierControle: aujourdhui(),
    // Départ dans le mois : pas de bilan du mois d'avant à montrer
    ...(depart >= premierJour(actuel) ? { bilanVu: decalerMois(actuel, -1) } : {}),
  })
}

/**
 * Remise à zéro du Budget : comptes, mouvements, relevés et plafonds effacés (sur tous les appareils).
 * Les catégories et le rappel du soir sont gardés. L'écran de départ revient.
 */
export async function remettreAZero() {
  for (const t of [db.mouvements, db.releves, db.plafonds, db.comptes] as Table<{ id: string }, string>[])
    for (const ligne of await t.toArray()) await supprimer(t, ligne.id)
  const { bilanVu: _b, ...reste } = ((await db.reglages.get('budget'))?.valeur ?? {}) as Partial<ReglagesBudget>
  await enregistrer(db.reglages, { id: 'budget', valeur: { rappelActif: false, rappelHeure: '21:00', ...reste, version: VERSION } })
}

async function noterVersion(version: number, autres: Partial<ReglagesBudget> = {}) {
  const actuel = (await db.reglages.get('budget'))?.valeur as object | undefined
  await enregistrer(db.reglages, { id: 'budget', valeur: { rappelActif: false, rappelHeure: '21:00', ...actuel, ...autres, version } })
}

/** Numéro des mises à jour uniques déjà faites (réglage « budget ») */
const VERSION = 6

/**
 * Mises à jour uniques, une fois les comptes créés (numéro gardé dans le réglage « budget »).
 * Les soldes de départ ne sont jamais dans le code : ils viennent de l'écran de départ ou d'un import.
 */
export async function mettreAJour() {
  await alignerDepartsSurReleves()
  const r = (await db.reglages.get('budget'))?.valeur as Partial<ReglagesBudget> | undefined
  if ((r?.version ?? 0) >= VERSION || !(await db.comptes.count())) return
  if ((r?.version ?? 0) < 2) await installerCategories()
  if ((r?.version ?? 0) < 4) await migrerCategoriesV4()
  // « À catégoriser » en gris (audit du 14/12/2026) : son jaune se confondait avec celui des abonnements
  if ((r?.version ?? 0) < 5) {
    const divers = await db.categories.get('divers')
    if (divers && divers.couleur === '#fbbf24') await enregistrer(db.categories, { ...divers, couleur: COULEUR_A_CLASSER })
  }
  // Catégories en double (deux « Salaire », trois « Job étudiant » : 22/12/2026) fusionnées en une
  if ((r?.version ?? 0) < 6) await fusionnerDoublons()
  await noterVersion(VERSION)
}

// ---------- Écritures ----------

export const nouvelId = () => crypto.randomUUID()

/**
 * Enregistre un mouvement. Pour une dépense, renvoie l'alerte éventuelle
 * (catégorie qui atteint 90 % ou 100 % de son plafond ce mois-ci).
 */
export async function enregistrerMouvement(m: Mouvement): Promise<string | undefined> {
  const avantTout = await db.mouvements.toArray()
  const categories = await db.categories.toArray()
  const plafonds = await db.plafonds.toArray()
  await enregistrer(db.mouvements, m)
  if (m.type !== 'depense') return
  const mois = moisDe(m.date)
  const cat = racine(m.categorieId, categories)
  if (!cat) return
  // « Avant » garde l'ancienne version d'un mouvement modifié : changer la note d'une dépense ne relance pas l'alerte
  const avant = depensesParCategorie(avantTout, categories, mois).get(cat) ?? 0
  const apres = depensesParCategorie([...avantTout.filter((x) => x.id !== m.id), m], categories, mois).get(cat) ?? 0
  const plafond = plafondDe(cat, mois, plafonds)
  const seuil = seuilFranchi(avant, apres, plafond)
  const c = categories.find((x) => x.id === cat)
  if (seuil === 100) return `${c?.nom} : plafond du mois atteint`
  if (seuil === 90) return `${c?.nom} : 90 % du plafond du mois`
}

/**
 * Supprime un mouvement. Un mouvement importé d'un relevé est retenu par une empreinte (rien de lisible sur le serveur) :
 * il ne revient pas au prochain import d'un relevé qui couvre les mêmes jours (audit du 14/12/2026).
 */
export async function supprimerMouvement(id: string) {
  const m = await db.mouvements.get(id)
  if (m && id.startsWith('import-')) {
    const v = (await db.reglages.get(CLE_IMPORTS_SUPPRIMES))?.valeur as string[] | undefined
    await enregistrer(db.reglages, { id: CLE_IMPORTS_SUPPRIMES, valeur: [...(v ?? []).map((k) => (k.includes('|') ? empreinte(k) : k)), cleImport(m)].slice(-2000) })
  }
  await supprimer(db.mouvements, id)
}

/** Réglage synchronisé : mouvements importés puis supprimés (clés `cleImport`). */
export const CLE_IMPORTS_SUPPRIMES = 'budget-imports-supprimes'

/** Empreinte courte d'un texte (FNV-1a). */
export const empreinte = (t: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

/** Contenu d'un mouvement importé : même jour, même type, même montant, même libellé (la catégorie peut avoir été corrigée). */
export const cleImport = (m: Pick<Mouvement, 'date' | 'type' | 'montant' | 'note'>) => empreinte(`${m.date}|${m.type}|${m.montant}|${empreinte(m.note ?? '')}`)

export const enregistrerCompte = (c: Compte) => enregistrer(db.comptes, c)
export const enregistrerCategorie = (c: Categorie) => enregistrer(db.categories, c)

/** Fixe le plafond d'une catégorie à partir d'un mois (les mois passés gardent le leur). */
export const fixerPlafond = (categorieId: string, mois: string, montant: number | null) =>
  enregistrer(db.plafonds, { id: `${categorieId}|${mois}`, categorieId, mois, montant } satisfies Plafond)

export async function enregistrerReleve(compteId: string, date: string, valeur: number, ajustement?: Pick<Releve, 'ecart' | 'note'>) {
  // Compte joint : la part du moment est gardée avec le relevé (elle ne change plus si les versements changent)
  const c = await db.comptes.get(compteId)
  const part = c?.type === 'joint' ? { part: partJoint(c) } : {}
  await enregistrer(db.releves, { id: `${compteId}|${date}`, compteId, date, valeur, ...ajustement, ...part } satisfies Releve)
  await alignerDepartsSurReleves()
}

/**
 * Un relevé daté d'avant le départ d'un compte devient son point de départ (date et solde) :
 * sinon il serait ignoré. Ex. comptes démarrés le 1/11 avec des relevés au 1/10 → départ au 1/10.
 * Les relevés suivants (ex. celui du 5/11) prennent ensuite le relais.
 */
export async function alignerDepartsSurReleves() {
  const releves = await db.releves.toArray()
  for (const c of await db.comptes.toArray()) {
    const premier = releves.filter((r) => r.compteId === c.id && r.date < c.dateDepart).sort((a, b) => a.date.localeCompare(b.date))[0]
    if (premier) await enregistrer(db.comptes, {
      ...c, dateDepart: premier.date, soldeInitial: premier.valeur,
      ...(c.joint && premier.part !== undefined ? { joint: { ...c.joint, partDepart: premier.part } } : {}),
    })
  }
}
export const supprimerReleve = (id: string) => supprimer(db.releves, id)
