import { decalerJour, depuisJour, ecartJours } from '../../core/dates'
import { teinte } from './teinte'
import type { Abonnement, Categorie, Compte, EtatAbonnement, Mouvement, Plafond, Releve, TypeCompte } from './types'

/**
 * Calculs du module Budget (fonctions pures, testées). Montants en centimes.
 * Un mois s'écrit "2026-10".
 */

// ---------- Mois ----------

export const moisDe = (jour: string) => jour.slice(0, 7)

export function decalerMois(mois: string, n: number): string {
  const [a, m] = mois.split('-').map(Number)
  const d = new Date(a, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const premierJour = (mois: string) => `${mois}-01`
export const dernierJour = (mois: string) => decalerJour(premierJour(decalerMois(mois, 1)), -1)
export const joursDansMois = (mois: string) => Number(dernierJour(mois).slice(8))

/** "2026-10" → "octobre 2026" */
export const nomMois = (mois: string) => depuisJour(premierJour(mois)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
/** "2026-10" → "oct." */
export const moisCourt = (mois: string) => depuisJour(premierJour(mois)).toLocaleDateString('fr-FR', { month: 'short' })

/** Les n derniers mois, du plus ancien au plus récent (le dernier = `jusqua`) */
export const derniersMois = (jusqua: string, n: number) => Array.from({ length: n }, (_, i) => decalerMois(jusqua, i - n + 1))

// ---------- Soldes ----------

/** Effet d'un mouvement sur un compte (centimes signés). */
export function effet(m: Mouvement, compteId: string): number {
  let e = 0
  if (m.compteId === compteId) e += m.type === 'revenu' ? m.montant : -m.montant
  if (m.versCompteId === compteId && (m.type === 'virement' || m.type === 'investissement')) e += m.montant
  return e
}

/**
 * Solde (ou valeur) d'un compte à la fin d'un jour.
 * Point de départ : le dernier relevé à cette date (fin de journée), sinon le solde initial (début du jour de départ) ;
 * on y ajoute les mouvements qui suivent.
 */
export function soldeAu(compte: Compte, mouvements: Mouvement[], releves: Releve[], jour: string): number {
  const releve = releveAu(compte, releves, jour)
  const base = releve ? releve.valeur : compte.soldeInitial
  const apres = (m: Mouvement) => (releve ? m.date > releve.date : m.date >= compte.dateDepart) && m.date <= jour
  return base + mouvements.reduce((s, m) => s + (apres(m) ? effet(m, compte.id) : 0), 0)
}

/**
 * Investissement : argent versé (départ + versements − retraits). Seuls les virements et les investissements comptent :
 * un dividende noté en revenu est un gain, pas de l'argent sorti de ta poche (audit du 14/12/2026).
 */
export function verseAu(compte: Compte, mouvements: Mouvement[], jour: string): number {
  const debut = compte.verseInitial ?? compte.soldeInitial
  return debut + mouvements.reduce((s, m) => s + ((m.type === 'virement' || m.type === 'investissement') && m.date >= compte.dateDepart && m.date <= jour ? effet(m, compte.id) : 0), 0)
}

/** Dernier relevé d'un compte à cette date, depuis son départ (ou undefined). */
const releveAu = (c: Compte, releves: Releve[], jour: string) => releves
  .filter((r) => r.compteId === c.id && r.date <= jour && r.date >= c.dateDepart)
  .reduce<Releve | undefined>((d, r) => (!d || r.date > d.date ? r : d), undefined)

/** Dernier relevé d'un compte (ou undefined). */
export const dernierReleve = (compteId: string, releves: Releve[]) =>
  releves.filter((r) => r.compteId === compteId).sort((a, b) => b.date.localeCompare(a.date))[0]

/** Compte joint : ta part (0 à 1), au prorata de ce que chacun verse par mois (moitié-moitié sans montants). */
export function partJoint(c: Compte): number {
  const j = c.joint
  if (!j || j.toi + j.autre <= 0) return 0.5
  return j.toi / (j.toi + j.autre)
}

/**
 * Ce qui t'appartient sur un compte. Compte joint : ta part du dernier relevé (ou du solde de départ), plus tes
 * versements depuis (ils sont à toi en entier). La part est celle du moment du relevé (audit du 14/12/2026 : changer
 * ton versement ne réécrit pas ta part de l'argent déjà là). Autre compte : son solde.
 */
export function valeurPropre(c: Compte, mouvements: Mouvement[], releves: Releve[], jour: string): number {
  if (c.type !== 'joint') return soldeAu(c, mouvements, releves, jour)
  const releve = releveAu(c, releves, jour)
  const base = releve ? releve.valeur : c.soldeInitial
  const part = releve ? (releve.part ?? partJoint(c)) : (c.joint?.partDepart ?? partJoint(c))
  const apres = (m: Mouvement) => (releve ? m.date > releve.date : m.date >= c.dateDepart) && m.date <= jour
  return Math.round(base * part) + mouvements.reduce((s, m) => s + (apres(m) ? effet(m, c.id) : 0), 0)
}

/**
 * Ta part de départ d'un compte joint à garder quand ses versements changent (audit du 14/12/2026) : la part actuelle,
 * figée, sauf le jour de sa création (on corrige encore une faute de frappe).
 */
export function figerPartDepart(c: Compte, jour: string): { partDepart?: number } {
  if (!c.joint) return {}
  if (c.joint.partDepart !== undefined) return { partDepart: c.joint.partDepart }
  return c.dateDepart < jour ? { partDepart: partJoint(c) } : {}
}

/** Valeur de départ d'un compte qui t'appartient (ta part pour un compte joint). */
const valeurDepart = (c: Compte) => (c.type === 'joint' ? Math.round(c.soldeInitial * (c.joint?.partDepart ?? partJoint(c))) : c.soldeInitial)

/**
 * Compte joint : solde total estimé entre deux relevés (audit du 14/12/2026). Tes virements sont notés ; celui de
 * l'autre ne l'est pas : on l'ajoute chaque mois, le jour de ton virement (le 1er sans virement régulier).
 */
export function soldeJointAu(c: Compte, mouvements: Mouvement[], releves: Releve[], jour: string, jourVersement = 1): number {
  const s = soldeAu(c, mouvements, releves, jour)
  const autre = c.joint?.autre ?? 0
  if (c.type !== 'joint' || autre <= 0) return s
  const releve = releveAu(c, releves, jour)
  // Le solde de départ est celui du début du jour de départ : un versement ce jour-là compte
  const depuis = releve ? releve.date : decalerJour(c.dateDepart, -1)
  let n = 0
  for (let m = moisDe(depuis); m <= moisDe(jour); m = decalerMois(m, 1)) {
    const ech = `${m}-${String(Math.min(jourVersement, joursDansMois(m))).padStart(2, '0')}`
    if (ech > depuis && ech <= jour) n++
  }
  return s + n * autre
}

/** Flat tax sur les intérêts d'un compte rémunéré en 2026 : 12,8 % d'impôt + 18,6 % de prélèvements sociaux. */
export const FLAT_TAX = 0.314

/** Intérêts nets estimés sur un an pour un solde et un taux brut annuel (%), après la flat tax (centimes). */
export const interetsNetsAn = (solde: number, tauxBrut: number) => Math.round(solde * (tauxBrut / 100) * (1 - FLAT_TAX))

/** Patrimoine total à la fin d'un jour (comptes déjà ouverts ce jour-là ; d'un compte joint, seulement ta part). */
export const patrimoineAu = (comptes: Compte[], mouvements: Mouvement[], releves: Releve[], jour: string) =>
  comptes.filter((c) => c.dateDepart <= jour).reduce((s, c) => s + valeurPropre(c, mouvements, releves, jour), 0)

/** Premier jour suivi (départ du plus ancien compte). */
export const debutSuivi = (comptes: Compte[]) =>
  comptes.reduce<string | undefined>((d, c) => (!d || c.dateDepart < d ? c.dateDepart : d), undefined)

// ---------- Catégories ----------

/** Catégorie principale d'une catégorie (elle-même si ce n'en est pas une sous-catégorie). */
export function racine(id: string | undefined, categories: Categorie[]): string | undefined {
  if (!id) return undefined
  return categories.find((c) => c.id === id)?.parentId ?? id
}

/** Catégories principales triées : les plus utilisées ces 90 derniers jours d'abord, puis l'ordre choisi. */
export function categoriesParUsage(categories: Categorie[], mouvements: Mouvement[], genre: Categorie['genre'], jour: string): Categorie[] {
  const depuis = decalerJour(jour, -90)
  const usage = new Map<string, number>()
  for (const m of mouvements) {
    if (m.date < depuis) continue
    const r = racine(m.categorieId, categories)
    if (r) usage.set(r, (usage.get(r) ?? 0) + 1)
  }
  return categories
    .filter((c) => c.genre === genre && !c.parentId && !c.archive)
    .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.ordre - b.ordre)
}

/** Plafond d'une catégorie pour un mois : le dernier fixé ce mois-ci ou avant. */
export function plafondDe(categorieId: string, mois: string, plafonds: Plafond[]): number | undefined {
  const p = plafonds
    .filter((x) => x.categorieId === categorieId && x.mois <= mois)
    .reduce<Plafond | undefined>((d, x) => (!d || x.mois > d.mois ? x : d), undefined)
  return p?.montant ?? undefined
}

// ---------- Mois ----------

const duMois = (mois: string) => (m: Mouvement) => moisDe(m.date) === mois

/** Remboursement rattaché à une catégorie de dépense : il vient en moins de cette dépense (pas un revenu). */
export const estRemboursement = (m: Mouvement) => m.type === 'revenu' && !!m.rembourse

/**
 * Dépenses nettes d'un mois par catégorie (principale, ou la catégorie exacte avec `exacte`) :
 * dépenses − remboursements rattachés (jamais en dessous de 0 pour une catégorie).
 */
export function depensesParCategorie(mouvements: Mouvement[], categories: Categorie[], mois: string, exacte = false): Map<string, number> {
  const cle = (id?: string) => (exacte ? id : racine(id, categories)) ?? 'sans'
  // Audit du 18/11/2026 : un remboursement compte pour le mois de la dépense remboursée (choisi à la saisie)
  const brut = (m0: string) => {
    const r = new Map<string, number>()
    for (const m of mouvements) {
      if (m.type === 'depense' && moisDe(m.date) === m0) r.set(cle(m.categorieId), (r.get(cle(m.categorieId)) ?? 0) + m.montant)
      else if (estRemboursement(m) && (m.rembourseMois ?? moisDe(m.date)) === m0) r.set(cle(m.rembourse), (r.get(cle(m.rembourse)) ?? 0) - m.montant)
    }
    return r
  }
  const r = brut(mois)
  // Remboursement plus grand que les dépenses de son mois (sans mois choisi) : le reste vient en moins du mois d'avant,
  // au lieu de disparaître
  for (const [k, v] of brut(decalerMois(mois, 1))) if (v < 0) r.set(k, (r.get(k) ?? 0) + v)
  for (const [k, v] of r) if (v <= 0) r.delete(k)
  return r
}

export type CouleurJauge = 'vert' | 'orange' | 'rouge'
/** Vert sous 75 %, orange de 75 à 110 %, rouge au-delà de 110 % (un petit dépassement n'est pas une alerte). */
export function couleurJauge(depense: number, plafond: number): CouleurJauge {
  if (depense > plafond * 1.1) return 'rouge'
  if (depense >= plafond * 0.75) return 'orange'
  return 'vert'
}

/** Seuil d'alerte franchi par une nouvelle dépense (90 % puis 100 % du plafond). */
export function seuilFranchi(avant: number, apres: number, plafond: number | undefined): 90 | 100 | undefined {
  if (!plafond) return undefined
  if (avant < plafond && apres >= plafond) return 100
  if (avant < plafond * 0.9 && apres >= plafond * 0.9) return 90
  return undefined
}

export interface Donnees {
  comptes: Compte[]
  mouvements: Mouvement[]
  categories: Categorie[]
  plafonds: Plafond[]
  releves: Releve[]
  abonnements?: Abonnement[]
  etatsAbonnements?: Record<string, EtatAbonnement>
}

// ---------- Abonnements ----------

/** Jour d'échéance d'un abonnement pour un mois ("2026-11-05"), ramené au dernier jour pour les mois courts. */
export const echeance = (a: Abonnement, mois: string) => `${mois}-${String(Math.min(a.jour, joursDansMois(mois))).padStart(2, '0')}`

const JOUR_MS = 86_400_000

/**
 * Abonnements dont l'échéance d'un mois est déjà réglée sans passer par la carte : un mouvement de cet abonnement
 * ce mois-là, ou un mouvement saisi à la main dans la même catégorie (principale) pour un montant proche (± 10 %).
 * Une saisie à la main ne règle qu'un seul abonnement, celui dont l'échéance est la plus proche (audit du 14/12/2026 :
 * deux abonnements à 10,99 € de la même catégorie étaient réglés par une seule saisie).
 */
export function reglesDuMois(abonnements: Abonnement[], mois: string, d: Pick<Donnees, 'mouvements' | 'categories'>): Set<string> {
  // Audit du 18/11/2026 : la même catégorie, ou sa catégorie principale saisie telle quelle (avant, n'importe quelle
  // sous-catégorie : Apple à 9,99 € passait pour le téléphone à 10 €), et un paiement à 10 jours de l'échéance, même le mois d'après (un abonnement du 30 payé le 2)
  const ecart = (a: Abonnement, date: string) => Math.abs(Date.parse(date) - Date.parse(echeance(a, mois)))
  const regles = new Set<string>()
  const attente: Abonnement[] = []
  for (const a of abonnements) {
    // Mouvement créé en confirmant cet abonnement
    const virementOk = (m: Mouvement) => (a.versCompteId ? m.type === 'virement' && m.versCompteId === a.versCompteId : m.type === 'depense' || m.type === 'revenu')
    if (d.mouvements.some((m) => m.abonnementId === a.id && virementOk(m) && (moisDe(m.date) === mois || ecart(a, m.date) <= 10 * JOUR_MS))) regles.add(a.id)
    else attente.push(a)
  }
  // Saisies à la main : chacune règle au plus un abonnement, le plus proche en date d'abord
  const candidats = attente.flatMap((a) => d.mouvements
    .filter((m) => !m.abonnementId && ecart(a, m.date) <= 10 * JOUR_MS && Math.abs(m.montant - a.montant) <= a.montant * 0.1
      && (a.versCompteId
        // Virement régulier (part du compte joint) : un virement vers ce compte
        ? m.type === 'virement' && m.versCompteId === a.versCompteId
        : (m.type === 'depense' || m.type === 'revenu') && (m.categorieId === a.categorieId || m.categorieId === racine(a.categorieId, d.categories))))
    .map((m) => ({ a, m, e: ecart(a, m.date) })))
    .sort((x, y) => x.e - y.e)
  const utilises = new Set<string>()
  for (const { a, m } of candidats) {
    if (regles.has(a.id) || utilises.has(m.id)) continue
    regles.add(a.id)
    utilises.add(m.id)
  }
  return regles
}

/** Échéance d'un abonnement déjà réglée sans passer par la carte (voir `reglesDuMois`). */
export const dejaSaisi = (a: Abonnement, mois: string, d: Pick<Donnees, 'mouvements' | 'categories'>) => reglesDuMois([a], mois, d).has(a.id)

/** Abonnements actifs, pas encore payés ni sautés ni saisis, pour un mois. */
function nonReglesDuMois(d: Donnees, mois: string) {
  const dus = (d.abonnements ?? []).filter((a) => a.actif && echeance(a, mois) >= a.depuis && !d.etatsAbonnements?.[`${a.id}|${mois}`]?.statut)
  const regles = reglesDuMois(dus, mois, d)
  return dus.filter((a) => !regles.has(a.id))
}

/** Abonnements du mois de `jour` pas encore payés ni sautés : comptés d'avance. */
export const abonnementsAVenir = (d: Donnees, jour: string) => nonReglesDuMois(d, moisDe(jour))

/** Mois en arrière où l'on redemande une échéance jamais traitée (audit du 14/12/2026 : avant, seulement le mois d'avant). */
const MOIS_DE_RETARD = 2

/** Échéances des mois précédents jamais traitées (ni payées, ni sautées, ni saisies) : on les redemande, avec leur mois. */
export function retardsAbonnements(d: Donnees, jour: string): { a: Abonnement; mois: string }[] {
  return Array.from({ length: MOIS_DE_RETARD }, (_, i) => decalerMois(moisDe(jour), -MOIS_DE_RETARD + i))
    .flatMap((mois) => nonReglesDuMois(d, mois).map((a) => ({ a, mois })))
}

/** Abonnements en retard (une ligne par mois en retard). */
export const abonnementsEnRetard = (d: Donnees, jour: string) => retardsAbonnements(d, jour).map((x) => x.a)

/** Abonnements à faire confirmer aujourd'hui (avec leur mois) : échéance passée, pas encore traités, pas remis à plus tard. */
export function abonnementsAVerifier(d: Donnees, jour: string): { a: Abonnement; mois: string }[] {
  const mois = moisDe(jour)
  const pret = (a: Abonnement, m: string) => {
    const relance = d.etatsAbonnements?.[`${a.id}|${m}`]?.relance
    return echeance(a, m) <= jour && (!relance || relance <= jour)
  }
  return [
    ...retardsAbonnements(d, jour).filter((x) => pret(x.a, x.mois)),
    ...abonnementsAVenir(d, jour).filter((a) => pret(a, mois)).map((a) => ({ a, mois })),
  ]
}

const sommeAbonnements = (l: Abonnement[]) => l.reduce((s, a) => s + a.montant, 0)

/**
 * Revenu de fin de mois : à partir du 25, un revenu sert à vivre le mois suivant (ex. salaire versé le 30).
 * Il compte alors pour le mois suivant dans les bilans (revenus, 50/30/20) ; le solde du compte, lui, ne change pas.
 * Un remboursement n'est pas un revenu : il n'est pas concerné.
 */
export const JOUR_REVENU_MOIS_SUIVANT = 25
export const moisDuRevenu = (date: string) => (Number(date.slice(8)) >= JOUR_REVENU_MOIS_SUIVANT ? decalerMois(moisDe(date), 1) : moisDe(date))

/**
 * Mois que sert un revenu, avec ses revenus réguliers (audit du 14/12/2026) : un revenu régulier prévu à partir du 25
 * (salaire du 28) compte pour le mois qui suit son échéance, même versé quelques jours plus tôt (le 24, avant un
 * week-end). Sinon, la règle du 25.
 */
export function moisServi(m: Mouvement, d: Pick<Donnees, 'abonnements' | 'categories'>): string {
  const proche = (a: Abonnement, mois: string) => Math.abs(Date.parse(m.date) - Date.parse(echeance(a, mois))) <= 10 * JOUR_MS
  const attendus = (d.abonnements ?? []).filter((a) => !a.versCompteId && a.jour >= JOUR_REVENU_MOIS_SUIVANT && estRevenuAttendu(a, d)
    && (m.abonnementId ? m.abonnementId === a.id
      : (m.categorieId === a.categorieId || m.categorieId === racine(a.categorieId, d.categories)) && Math.abs(m.montant - a.montant) <= a.montant * 0.1))
  for (const a of attendus)
    for (const mois of [-1, 0, 1].map((n) => decalerMois(moisDe(m.date), n)))
      if (proche(a, mois)) return decalerMois(mois, 1)
  // Salaire (22/12/2026) : celui reçu à partir du 15 sert au mois suivant, même s'il arrive avant le 25 (paye avancée
  // avant Noël) : sinon le mois en compte deux
  if (m.type === 'revenu' && racine(m.categorieId, d.categories) === 'salaire' && Number(m.date.slice(8)) >= JOUR_SALAIRE_MOIS_SUIVANT) return decalerMois(moisDe(m.date), 1)
  return moisDuRevenu(m.date)
}

/** Jour à partir duquel un salaire sert au mois suivant */
export const JOUR_SALAIRE_MOIS_SUIVANT = 15

/** Abonnement de revenu (catégorie de revenu) : un revenu régulier attendu (salaire, bourse…). */
export const estRevenuAttendu = (a: Abonnement, d: Pick<Donnees, 'categories'>) => d.categories.find((c) => c.id === a.categorieId)?.genre === 'revenu'

/**
 * À venir ce mois-ci (pas encore confirmés) : dépenses régulières (abonnements, y compris celles du mois précédent
 * jamais confirmées) et revenus réguliers attendus. Les revenus attendus à partir du 25 servent au mois suivant : pas comptés ici.
 * `garder` : tri des sorties de ce mois-ci (les retards des mois d'avant restent toujours dus).
 */
export function aVenir(d: Donnees, jour: string, sansRetards = false, garder: (a: Abonnement) => boolean = () => true) {
  const l = abonnementsAVenir(d, jour)
  const revenus = l.filter((a) => estRevenuAttendu(a, d) && a.jour < JOUR_REVENU_MOIS_SUIVANT)
  const tous = [...(sansRetards ? [] : abonnementsEnRetard(d, jour)), ...l.filter(garder)].filter((a) => !estRevenuAttendu(a, d))
  // Virements réguliers (14/12/2026) : à part des abonnements ; seuls ceux qui quittent le courant ou les espèces pèsent sur le reste à vivre
  const disponible = (id?: string) => ['courant', 'especes'].includes(d.comptes.find((c) => c.id === id)?.type ?? '')
  // Un abonnement ne sort que du compte courant (14/12/2026) : un ancien réglé sur un livret ne pèse pas sur le reste à vivre
  const depenses = tous.filter((a) => !a.versCompteId && disponible(a.compteId))
  const virements = tous.filter((a) => a.versCompteId && disponible(a.compteId) && !disponible(a.versCompteId))
  return { depenses, revenus, virements }
}

/**
 * Charges fixes encore à payer ce mois-ci, catégorie par catégorie :
 * plafond − déjà payé − abonnements de la catégorie encore à venir (comptés à part).
 */
export function detailFixesRestantes(d: Donnees, mois: string) {
  const parCat = depensesParCategorie(d.mouvements, d.categories, mois)
  const abonnes = abonnementsAVenir(d, premierJour(mois)).filter((a) => !estRevenuAttendu(a, d))
  return d.categories
    .filter((c) => c.genre === 'depense' && !c.parentId && c.fixe && !c.archive)
    .map((c) => {
      const aVenirCat = sommeAbonnements(abonnes.filter((a) => racine(a.categorieId, d.categories) === c.id))
      return { categorie: c, montant: Math.max(0, (plafondDe(c.id, mois, d.plafonds) ?? 0) - (parCat.get(c.id) ?? 0) - aVenirCat) }
    })
    .filter((x) => x.montant > 0)
}

export interface ResumeMois {
  /** Revenus qui servent à ce mois (remboursements exclus : ils viennent en moins des dépenses) */
  revenus: number
  /** Dépenses nettes des remboursements */
  depenses: number
  /** Charges fixes encore prévues ce mois-ci (plafond − déjà payé) */
  fixesRestantes: number
  /** Versé sur les comptes d'investissement (investissements et virements vers un placement) */
  investi: number
  /** Mis de côté pour de vrai (22/12/2026) : voir misDeCoteDuMois */
  epargne: number
  /** Revenus − dépenses */
  solde: number
}

/** Comptes où l'on met de côté : livrets et compte joint (les placements sont comptés dans « Investi », 22/12/2026) */
const DE_COTE: TypeCompte[] = ['epargne', 'joint']

/**
 * Mis de côté pendant un mois (22/12/2026, Titouan : « un vrai compteur d'épargne mensuel ») : tout ce qui arrive sur un
 * livret ou le compte joint depuis un autre compte, plus un revenu versé directement dessus ; moins ce qui en est repris
 * (vers le courant, les espèces, un placement) ou payé avec. Un passage d'un livret à l'autre ne compte pas : chaque
 * euro une seule fois. Les placements sont dans « Investi ».
 */
export function misDeCoteDuMois(d: Pick<Donnees, 'comptes' | 'mouvements'>, mois: string) {
  const deCote = (id?: string) => DE_COTE.includes(d.comptes.find((c) => c.id === id)?.type as TypeCompte)
  return d.mouvements.filter((m) => moisDe(m.date) === mois).reduce((s, m) => {
    if (m.type === 'virement' || m.type === 'investissement') {
      const vers = deCote(m.versCompteId), de = deCote(m.compteId)
      return s + (vers && !de ? m.montant : de && !vers ? -m.montant : 0)
    }
    if (!deCote(m.compteId)) return s
    return s + (m.type === 'revenu' ? m.montant : m.type === 'depense' ? -m.montant : 0)
  }, 0)
}

export function resumeMois(d: Donnees, mois: string): ResumeMois {
  const du = d.mouvements.filter(duMois(mois))
  const typeDe = (id?: string) => d.comptes.find((c) => c.id === id)?.type
  // Revenus : ceux qui servent à ce mois (un salaire du 30 compte pour le mois suivant)
  const revenus = d.mouvements.filter((m) => m.type === 'revenu' && !estRemboursement(m) && moisServi(m, d) === mois).reduce((s, m) => s + m.montant, 0)
  const depenses = [...depensesParCategorie(d.mouvements, d.categories, mois).values()].reduce((s, v) => s + v, 0)
  const investi = du.reduce((s, m) => {
    const vers = typeDe(m.versCompteId) === 'investissement', de = typeDe(m.compteId) === 'investissement'
    if (m.type === 'investissement' || (m.type === 'virement' && vers && !de)) return s + m.montant
    if (m.type === 'virement' && de && !vers) return s - m.montant
    // Argent reçu directement sur un placement (cadeau versé sur Bricks, 22/12/2026)
    if (m.type === 'revenu' && de) return s + m.montant
    return s
  }, 0)
  const fixesRestantes = fixesRestantesDuMois(d, mois)
  return { revenus, depenses, fixesRestantes, investi, epargne: misDeCoteDuMois(d, mois), solde: revenus - depenses }
}

/**
 * Reste à vivre (mois en cours) : l'argent disponible aujourd'hui, compte(s) courant(s) + espèces,
 * moins les charges fixes et les abonnements encore à payer ce mois-ci, plus les revenus réguliers attendus
 * avant le 25. Part de ce que tu as vraiment : un salaire déjà reçu pour le mois suivant (le 22, le 28) reste dedans
 * (28/12/2026, demande de Titouan : avant, il en était retiré et le chiffre passait en négatif ; il compte toujours
 * pour le mois suivant dans les bilans).
 */
export function resteAVivre(d: Donnees, jour: string) {
  const mois = moisDe(jour)
  const disponibles = d.comptes.filter((c) => (c.type === 'courant' || c.type === 'especes') && !c.archive && c.dateDepart <= jour)
  const solde = (type: Compte['type']) => disponibles.filter((c) => c.type === type).reduce((s, c) => s + soldeAu(c, d.mouvements, d.releves, jour), 0)
  const courant = solde('courant')
  const especes = solde('especes')
  const fixesRestantes = fixesRestantesDuMois(d, mois)
  const suivant = decalerMois(mois, 1)
  const salairePour = (m: Mouvement, servi: string) => m.type === 'revenu' && m.date <= jour
    && racine(m.categorieId, d.categories) === 'salaire' && moisServi(m, d) === servi
  const paie = d.mouvements.some((m) => moisDe(m.date) === mois && salairePour(m, suivant))
  // Mois commencé avec la paie reçue le mois d'avant, la suivante pas encore arrivée (31/12/2026, Titouan : « les
  // pédales, Zwift… faut pas retirer maintenant ») : ce qui tombe à partir du 25 sera payé par elle, pas compté tant
  // que sa date n'est pas passée. Même chiffre le 31 et le 1er.
  const attendPaie = !paie && d.mouvements.some((m) => moisDe(m.date) < mois && salairePour(m, mois))
  const v = aVenir(d, jour, false, (a) => !attendPaie || a.jour < JOUR_REVENU_MOIS_SUIVANT || echeance(a, mois) <= jour)
  const abonnements = sommeAbonnements(v.depenses)
  const virements = sommeAbonnements(v.virements)
  const revenusAttendus = sommeAbonnements(v.revenus)
  // Paie déjà reçue pour le mois suivant (30/12/2026, Titouan : « dès que le salaire arrive […] il y en a de nouveau
  // le mois prochain ») : elle doit payer tout ce mois-là, donc ses abonnements, virements, charges fixes et revenus
  // attendus comptent déjà, jusqu'à sa paie suivante (au plus tôt le 25).
  // Seulement ce qui tombe avant la paie suivante (au plus tôt le 25, 30/12/2026) : le reste, elle le paiera
  const avantPaie = (l: Abonnement[]) => l.filter((a) => a.jour < JOUR_REVENU_MOIS_SUIVANT)
  const v2 = paie ? aVenir(d, premierJour(suivant), true) : undefined
  const ensuite = v2 ? { depenses: avantPaie(v2.depenses), virements: avantPaie(v2.virements), revenus: v2.revenus, fixes: detailFixesRestantes(d, suivant) } : undefined
  const enPlus = ensuite ? {
    fixes: ensuite.fixes.reduce((s, x) => s + x.montant, 0),
    abonnements: sommeAbonnements(ensuite.depenses), virements: sommeAbonnements(ensuite.virements), revenus: sommeAbonnements(ensuite.revenus),
  } : { fixes: 0, abonnements: 0, virements: 0, revenus: 0 }
  return {
    courant, especes,
    fixesRestantes: fixesRestantes + enPlus.fixes,
    abonnements: abonnements + enPlus.abonnements,
    virements: virements + enPlus.virements,
    revenusAttendus: revenusAttendus + enPlus.revenus,
    reste: courant + especes - fixesRestantes - abonnements - virements + revenusAttendus - enPlus.fixes - enPlus.abonnements - enPlus.virements + enPlus.revenus,
    /** Compté ce mois-ci, ligne par ligne */
    ceMois: v,
    /** Mois de la paie jusqu'à laquelle va le reste à vivre ; `ensuite` : ce qui est prévu le mois suivant avant elle */
    jusqua: paie ? suivant : attendPaie ? mois : undefined,
    ensuite,
  }
}

function fixesRestantesDuMois(d: Donnees, mois: string) {
  return detailFixesRestantes(d, mois).reduce((s, x) => s + x.montant, 0)
}

/**
 * Règle 50/30/20 (E. Warren) : besoins, loisirs et épargne d'un mois, en part des revenus du mois.
 * Besoin ou loisir : celui de la sous-catégorie s'il est précisé (ex. Spotify = loisir), sinon celui de la catégorie.
 * Épargne = mis de côté pour de vrai (misDeCoteDuMois). Dépenses sans nature (ex. « À catégoriser ») : à part.
 */
export function repartition503020(d: Donnees, mois: string) {
  const parCat = depensesParCategorie(d.mouvements, d.categories, mois, true)
  const natureDe = (id: string) => {
    const c = d.categories.find((x) => x.id === id)
    return c?.nature ?? d.categories.find((x) => x.id === c?.parentId)?.nature
  }
  const somme = (nature?: Categorie['nature']) => [...parCat].filter(([id]) => natureDe(id) === nature).reduce((s, [, v]) => s + v, 0)
  const r = resumeMois(d, mois)
  return { revenus: r.revenus, besoins: somme('besoin'), loisirs: somme('loisir'), autres: somme(undefined), epargne: Math.max(0, r.epargne) }
}

// ---------- Bilan mensuel ----------

export interface Bilan {
  mois: string
  resume: ResumeMois
  /** revenus − dépenses */
  solde: number
  hausses: { categorieId: string; ecart: number }[]
  baisses: { categorieId: string; ecart: number }[]
  depassees: { categorieId: string; depense: number; plafond: number }[]
  patrimoineDebut?: number
  patrimoineFin: number
  /**
   * Ce que tu as mis de côté pour de vrai ce mois-là : revenus − dépenses à leur date réelle (sans la règle du 25), hors
   * compte joint. Le reste de la variation du patrimoine vient de la Bourse, des intérêts et du joint (audit du 14/12/2026).
   */
  flux: number
}

export function bilanMois(d: Donnees, mois: string): Bilan {
  const resume = resumeMois(d, mois)
  const ce = depensesParCategorie(d.mouvements, d.categories, mois)
  const avant = depensesParCategorie(d.mouvements, d.categories, decalerMois(mois, -1))
  // Pas de comparaison avec un mois pas encore suivi
  const debutSuiviDu = debutSuivi(d.comptes)
  const comparable = !!debutSuiviDu && debutSuiviDu <= premierJour(decalerMois(mois, -1))
  const ecarts = (comparable ? [...new Set([...ce.keys(), ...avant.keys()])] : [])
    .map((id) => ({ categorieId: id, ecart: (ce.get(id) ?? 0) - (avant.get(id) ?? 0) }))
    .filter((e) => Math.abs(e.ecart) >= 100)
  const depassees = [...ce.entries()]
    .map(([id, depense]) => ({ categorieId: id, depense, plafond: plafondDe(id, mois, d.plafonds) ?? 0 }))
    .filter((x) => x.plafond > 0 && x.depense > x.plafond)
  const finPrecedent = dernierJour(decalerMois(mois, -1))
  const debut = debutSuivi(d.comptes)
  // Un compte ajouté pendant le mois avec l'argent qu'il avait déjà (un PEA ouvert depuis longtemps) n'est pas un gain
  // du mois : sa valeur de départ compte aussi au début (audit du 14/12/2026)
  const joints = new Set(d.comptes.filter((c) => c.type === 'joint').map((c) => c.id))
  const ajouts = d.comptes.filter((c) => c.dateDepart > finPrecedent && c.dateDepart <= dernierJour(mois)).reduce((s, c) => s + valeurDepart(c), 0)
  return {
    mois,
    resume,
    solde: resume.revenus - resume.depenses,
    hausses: ecarts.filter((e) => e.ecart > 0).sort((a, b) => b.ecart - a.ecart).slice(0, 3),
    baisses: ecarts.filter((e) => e.ecart < 0).sort((a, b) => a.ecart - b.ecart).slice(0, 3),
    depassees,
    patrimoineDebut: debut && debut <= finPrecedent ? patrimoineAu(d.comptes, d.mouvements, d.releves, finPrecedent) + ajouts : undefined,
    patrimoineFin: patrimoineAu(d.comptes, d.mouvements, d.releves, dernierJour(mois)),
    flux: d.mouvements.filter((m) => moisDe(m.date) === mois && (m.type === 'revenu' || m.type === 'depense') && !joints.has(m.compteId))
      .reduce((s, m) => s + (m.type === 'revenu' ? m.montant : -m.montant), 0),
  }
}

/** Patrimoine en fin de chaque mois (au jour donné pour le mois en cours), undefined avant le début du suivi. */
export function patrimoineParMois(d: Donnees, mois: string[], jour: string): (number | undefined)[] {
  const debut = debutSuivi(d.comptes)
  return mois.map((m) => {
    const fin = dernierJour(m) < jour ? dernierJour(m) : jour
    return debut && debut <= fin ? patrimoineAu(d.comptes, d.mouvements, d.releves, fin) : undefined
  })
}

/** Nombre de jours depuis le dernier relevé (undefined s'il n'y en a pas). */
export const ageReleve = (compteId: string, releves: Releve[], jour: string) => {
  const r = dernierReleve(compteId, releves)
  return r ? ecartJours(r.date, jour) : undefined
}

/**
 * Contrôle du solde du compte courant, chaque dimanche : à faire si le dernier contrôle
 * date d'avant le dernier dimanche (la carte reste jusqu'à ce qu'il soit fait).
 */
export function controleAFaire(dernierControle: string | undefined, jour: string) {
  const d = new Date(`${jour}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - d.getUTCDay())
  const dimanche = d.toISOString().slice(0, 10)
  return !dernierControle || dernierControle < dimanche
}

/** Parts du camembert d'un mois : dépenses nettes par catégorie principale, regroupées par nom (inconnues → « Sans catégorie »). */
export function partsDuMois(d: Pick<Donnees, 'mouvements' | 'categories'>, mois: string) {
  const parts = new Map<string, { nom: string; couleur: string; valeur: number }>()
  for (const [id, valeur] of depensesParCategorie(d.mouvements, d.categories, mois)) {
    const c = d.categories.find((x) => x.id === id)
    const nom = c ? c.nom : 'Sans catégorie'
    parts.set(nom, { nom, couleur: c?.couleur ? teinte(c.couleur) : 'var(--color-texte-3)', valeur: (parts.get(nom)?.valeur ?? 0) + valeur })
  }
  return [...parts.values()]
}

// ---------- Épargne et objectifs (3/12/2026) ----------

/** Mois complets suivis avant celui de `jour` (au plus `n`, les plus récents). */
export function moisComplets(d: Pick<Donnees, 'comptes'>, jour: string, n = 3) {
  const debut = debutSuivi(d.comptes)
  if (!debut) return []
  // Un mois commencé en cours de route (suivi démarré le 12) ne compte pas : ses dépenses sont incomplètes
  return derniersMois(decalerMois(moisDe(jour), -1), n).filter((m) => premierJour(m) >= debut)
}

/** Moyenne des dépenses (nettes) et des revenus des derniers mois complets ; undefined sans mois complet. */
export function moyennesMensuelles(d: Donnees, jour: string, n = 3) {
  let mois = moisComplets(d, jour, n)
  let r = mois.map((m) => resumeMois(d, m))
  // Premier mois suivi sans aucun revenu (audit du 14/12/2026) : le salaire de la fin du mois d'avant était déjà dans le
  // solde de départ ; ce mois-là diviserait la moyenne des revenus
  const debut = debutSuivi(d.comptes)
  const premierComplet = debut && (premierJour(moisDe(debut)) === debut ? moisDe(debut) : decalerMois(moisDe(debut), 1))
  if (mois[0] === premierComplet && r[0].revenus === 0) { mois = mois.slice(1); r = r.slice(1) }
  if (!mois.length) return undefined
  const moy = (f: (x: ResumeMois) => number) => Math.round(r.reduce((s, x) => s + f(x), 0) / r.length)
  return { mois: mois.length, depenses: moy((x) => x.depenses), revenus: moy((x) => x.revenus) }
}

/** Épargne de précaution exprimée en mois de dépenses (une décimale). */
/** Épargne de précaution : ce qui est sur les livrets, sauf ceux mis de côté pour un projet (audit du 14/12/2026). */
export const epargnePrecaution = (d: Pick<Donnees, 'comptes' | 'mouvements' | 'releves'>, jour: string) =>
  d.comptes.filter((c) => c.type === 'epargne' && !c.archive && !c.projet).reduce((s, c) => s + soldeAu(c, d.mouvements, d.releves, jour), 0)

/** Ce qu'il manque pour couvrir `mois` mois de dépenses moyennes (0 si c'est déjà le cas), à l'euro près. */
export const manquePourPrecaution = (precaution: number, depensesMoyennes: number, mois = 3) =>
  Math.max(0, Math.ceil((mois * depensesMoyennes - precaution) / 100) * 100)

export const moisDePrecaution = (precaution: number, depensesMoyennes: number) =>
  depensesMoyennes > 0 ? Math.round((precaution / depensesMoyennes) * 10) / 10 : undefined

/**
 * Versé sur l'épargne (livrets et compte joint) pendant un mois : virements vers un de ces comptes depuis un compte qui
 * n'en est pas un, moins ce qui en sort (vers le courant, ou vers un placement, par virement ou par « Investir » :
 * compté alors dans « investi », pas deux fois). C'est l'argent mis de côté « pour de vrai », lisible dès le début du mois.
 * Le compte joint compte ici (ton versement est de l'épargne), mais pas dans l'épargne de précaution.
 */
export function verseEpargneDuMois(d: Pick<Donnees, 'comptes' | 'mouvements'>, mois: string) {
  const epargne = (id?: string) => ['epargne', 'joint'].includes(d.comptes.find((c) => c.id === id)?.type ?? '')
  return d.mouvements.filter((m) => (m.type === 'virement' || m.type === 'investissement') && moisDe(m.date) === mois).reduce((s, m) => {
    const vers = epargne(m.versCompteId), de = epargne(m.compteId)
    return s + (vers && !de ? m.montant : de && !vers ? -m.montant : 0)
  }, 0)
}

/**
 * Règle 50/30/20 (E. Warren), ou tes propres % (`parts`), appliquée à un revenu mensuel : besoins, loisirs, épargne (arrondis à l'euro).
 * L'épargne va d'abord au matelas de sécurité tant qu'il couvre moins de 3 mois de dépenses, moitié-moitié entre 3 et
 * 6 mois, puis tout en investissement (repère courant : 3 à 6 mois de dépenses de côté avant d'investir).
 */
export function regle503020(revenu: number, matelasMois?: number, parts: [number, number, number] = [50, 30, 20]) {
  const euro = (c: number) => Math.round(c / 100) * 100
  const epargne = euro((revenu * parts[2]) / 100)
  const besoins = euro((revenu * parts[0]) / 100)
  // Les loisirs prennent ce qui reste : les trois arrondis tombent pile sur le revenu (audit du 14/12/2026 : 1 005 € donnait 1 006 €)
  const loisirs = parts[0] + parts[1] + parts[2] === 100 ? euro(revenu) - besoins - epargne : euro((revenu * parts[1]) / 100)
  const versPrecaution = matelasMois === undefined || matelasMois < 3 ? epargne : matelasMois < 6 ? euro(epargne / 2) : 0
  return { besoins, loisirs, epargne, precaution: versPrecaution, investissement: epargne - versPrecaution }
}
