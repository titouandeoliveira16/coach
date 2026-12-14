/**
 * Abonnements à confirmer (rappel du soir du Budget). Copie exacte de la règle de l'appli
 * (src/modules/budget/calculs.ts : reglesDuMois, retardsAbonnements, abonnementsAVerifier), audit du 14/12/2026 :
 * avant, le serveur demandait parfois ce que l'appli ne demandait pas. Un test (budget/rappelsServeur.test.ts)
 * vérifie que les deux donnent le même résultat. Sans import : ce fichier est déployé tel quel avec la fonction.
 */

export interface AbonnementS { id: string; nom: string; jour: number; actif: boolean; depuis: string; montant: number; categorieId: string; versCompteId?: string }
export interface MouvementS { id: string; type: string; date: string; montant: number; categorieId?: string; abonnementId?: string; versCompteId?: string }
export interface CategorieS { id: string; parentId?: string }
export type EtatsS = Record<string, { statut?: string; relance?: string }>

const JOUR_MS = 86_400_000
const MOIS_DE_RETARD = 2

function decalerMois(mois: string, n: number) {
  const d = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
const joursDansMois = (mois: string) => new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).getUTCDate()
const echeance = (a: AbonnementS, mois: string) => `${mois}-${String(Math.min(a.jour, joursDansMois(mois))).padStart(2, '0')}`
const racine = (id: string | undefined, categories: CategorieS[]) => (id ? categories.find((c) => c.id === id)?.parentId ?? id : undefined)

function reglesDuMois(abonnements: AbonnementS[], mois: string, mouvements: MouvementS[], categories: CategorieS[]) {
  const ecart = (a: AbonnementS, date: string) => Math.abs(Date.parse(date) - Date.parse(echeance(a, mois)))
  const regles = new Set<string>()
  const attente: AbonnementS[] = []
  for (const a of abonnements) {
    const virementOk = (m: MouvementS) => (a.versCompteId ? m.type === 'virement' && m.versCompteId === a.versCompteId : m.type === 'depense' || m.type === 'revenu')
    if (mouvements.some((m) => m.abonnementId === a.id && virementOk(m) && (m.date.slice(0, 7) === mois || ecart(a, m.date) <= 10 * JOUR_MS))) regles.add(a.id)
    else attente.push(a)
  }
  const candidats = attente.flatMap((a) => mouvements
    .filter((m) => !m.abonnementId && ecart(a, m.date) <= 10 * JOUR_MS && Math.abs(m.montant - a.montant) <= a.montant * 0.1
      && (a.versCompteId
        ? m.type === 'virement' && m.versCompteId === a.versCompteId
        : (m.type === 'depense' || m.type === 'revenu') && (m.categorieId === a.categorieId || m.categorieId === racine(a.categorieId, categories))))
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

function nonRegles(abonnements: AbonnementS[], etats: EtatsS, mois: string, mouvements: MouvementS[], categories: CategorieS[]) {
  const dus = abonnements.filter((a) => a.actif && echeance(a, mois) >= a.depuis && !etats[`${a.id}|${mois}`]?.statut)
  const regles = reglesDuMois(dus, mois, mouvements, categories)
  return dus.filter((a) => !regles.has(a.id))
}

/** Échéances à faire confirmer ce jour-là (une par abonnement et par mois), comme l'appli. */
export function aConfirmer(abonnements: AbonnementS[], etats: EtatsS, mouvements: MouvementS[], categories: CategorieS[], jour: string) {
  const mois = jour.slice(0, 7)
  const pret = (a: AbonnementS, m: string) => {
    const relance = etats[`${a.id}|${m}`]?.relance
    return echeance(a, m) <= jour && (!relance || relance <= jour)
  }
  return Array.from({ length: MOIS_DE_RETARD + 1 }, (_, i) => decalerMois(mois, i - MOIS_DE_RETARD))
    .flatMap((m) => nonRegles(abonnements, etats, m, mouvements, categories).filter((a) => pret(a, m)).map((a) => ({ a, mois: m })))
}

/** Premier jour du mois le plus ancien regardé (pour ne lire que les mouvements utiles). */
export const debutFenetre = (jour: string) => `${decalerMois(jour.slice(0, 7), -MOIS_DE_RETARD - 1)}-20`
