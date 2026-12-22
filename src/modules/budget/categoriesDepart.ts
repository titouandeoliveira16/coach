import { db } from '../../core/db'
import { enregistrer, supprimer } from '../../core/stockage'
import type { Categorie } from './types'

/** Couleurs proposées pour les catégories (lisibles sur fond sombre). */
/** Gris de « À catégoriser » : à part des couleurs des vraies catégories (audit du 14/12/2026). */
export const COULEUR_A_CLASSER = '#8e8e93'
export const COULEURS = ['#60a5fa', '#4ade80', '#fb923c', '#facc15', '#e879f9', '#f87171', '#818cf8', '#f472b6', '#2dd4bf', '#a3e635', '#94a3b8', '#38bdf8', '#fbbf24']

interface Modele {
  id: string
  nom: string
  emoji: string
  nature?: Categorie['nature']
  /** Sous-catégories : [id, nom, besoin ou loisir si différent de la catégorie] */
  sous?: [string, string, Categorie['nature']?][]
}

/** Catégories choisies avec Titouan le 26/10/2026 (toutes variables ; besoin ou loisir pour la règle 50/30/20). */
export const DEPENSES: Modele[] = [
  { id: 'courses', nom: 'Courses', emoji: '🛒', nature: 'besoin' },
  { id: 'transport', nom: 'Voiture & transport', emoji: '🚗', nature: 'besoin', sous: [['carburant', 'Carburant'], ['peage', 'Péage / transport'], ['entretien', 'Entretien']] },
  { id: 'maison', nom: 'Maison', emoji: '🏠', nature: 'besoin', sous: [['energie', 'Énergie'], ['internet', 'Internet'], ['equipement', 'Équipement']] },
  { id: 'abonnements', nom: 'Abonnements', emoji: '📱', nature: 'besoin', sous: [['telephone', 'Téléphone'], ['apple', 'Apple', 'loisir'], ['spotify', 'Spotify', 'loisir'], ['coaching', 'Coaching']] },
  { id: 'sante', nom: 'Santé & soins', emoji: '💊', nature: 'besoin', sous: [['sante', 'Santé'], ['coiffeur', 'Coiffeur / soins']] },
  { id: 'banque', nom: 'Banque & administratif', emoji: '🏦', nature: 'besoin', sous: [['frais', 'Frais bancaires'], ['administratif', 'Administratif']] },
  { id: 'animaux', nom: 'Animaux', emoji: '🐾', nature: 'besoin' },
  { id: 'sorties', nom: 'Restos & sorties', emoji: '🍽️', nature: 'loisir', sous: [['restaurant', 'Restaurant'], ['sortie', 'Sortie'], ['cinema', 'Cinéma']] },
  { id: 'shopping', nom: 'Shopping', emoji: '👕', nature: 'loisir', sous: [['vetements', 'Vêtements'], ['livres', 'Livres']] },
  { id: 'sport', nom: 'Sport', emoji: '🚴', nature: 'loisir' },
  { id: 'vacances', nom: 'Vacances & voyages', emoji: '✈️', nature: 'loisir' },
  { id: 'cadeaux', nom: 'Cadeaux & proches', emoji: '🎁', nature: 'loisir', sous: [['cadeaux', 'Cadeaux'], ['proche', 'Virement à un proche']] },
  { id: 'divers', nom: 'À catégoriser', emoji: '📦' },
]

export const REVENUS: Modele[] = [
  { id: 'salaire', nom: 'Salaire', emoji: '💼' },
  { id: 'bourse', nom: 'Bourse', emoji: '🎓' },
  { id: 'stage', nom: 'Stage', emoji: '🧑‍💼' },
  { id: 'job-etudiant', nom: 'Job étudiant', emoji: '🧑‍🍳' },
  { id: 'remboursement', nom: 'Remboursement', emoji: '↩️' },
  { id: 'cadeau-recu', nom: "Reçu d'un proche", emoji: '🤝' },
  { id: 'autre-revenu', nom: 'Autre', emoji: '➕' },
]

/** Anciennes catégories toutes faites (v0.27.0) → remplaçante. Elles sont archivées, leurs mouvements déplacés. */
const REMPLACEES: Record<string, string> = { logement: 'maison', etudes: 'divers', job: 'autre-revenu', aides: 'autre-revenu' }

/**
 * Mise à jour unique (version 4 du réglage « budget », 11/2026), sans toucher aux choix faits depuis : Spotify et Apple
 * comptés en loisir. (Elle renommait aussi d'anciennes catégories propres à un compte : retiré du code public le
 * 3/12/2026, déjà appliqué sur ce compte.)
 */
export async function migrerCategoriesV4() {
  const existantes = new Map((await db.categories.toArray()).map((c) => [c.id, c]))
  for (const id of ['abonnements-spotify', 'abonnements-apple']) {
    const c = existantes.get(id)
    if (c && !c.nature) await enregistrer(db.categories, { ...c, nature: 'loisir' })
  }
}

/**
 * Installe (ou met à jour) les catégories ci-dessus. Les couleurs déjà choisies sont gardées.
 * Sans danger si relancé : mêmes identifiants, mêmes valeurs.
 */
export async function installerCategories() {
  const existantes = new Map((await db.categories.toArray()).map((c) => [c.id, c]))
  const ecrire = async (c: Categorie) => {
    const { fixe: _fixe, archive: _archive, parentId: _parentId, nature: _nature, ...avant } = existantes.get(c.id) ?? ({} as Partial<Categorie>)
    await enregistrer(db.categories, { ...avant, ...c, couleur: avant.couleur ?? c.couleur })
  }
  for (const [genre, liste] of [['depense', DEPENSES], ['revenu', REVENUS]] as const) {
    for (const [i, m] of liste.entries()) {
      const couleur = genre === 'revenu' ? '#4ade80' : m.id === 'divers' ? COULEUR_A_CLASSER : COULEURS[i % COULEURS.length]
      await ecrire({ id: m.id, nom: m.nom, emoji: m.emoji, couleur, genre, ordre: i, ...(m.nature ? { nature: m.nature } : {}) })
      for (const [j, [id, nom, nature]] of (m.sous ?? []).entries())
        await ecrire({ id: `${m.id}-${id}`, nom, emoji: m.emoji, couleur, genre, parentId: m.id, ordre: j, ...(nature ? { nature } : {}) })
    }
  }
  for (const [ancienne, nouvelle] of Object.entries(REMPLACEES)) {
    const c = existantes.get(ancienne)
    if (c && !c.archive) await enregistrer(db.categories, { ...c, archive: true })
    for (const m of await db.mouvements.toArray()) if (m.categorieId === ancienne) await enregistrer(db.mouvements, { ...m, categorieId: nouvelle })
    for (const p of await db.plafonds.toArray()) if (p.categorieId === ancienne) await supprimer(db.plafonds, p.id)
  }
}

/**
 * Catégories en double (même nom, même genre, même parent : deux « Salaire », trois « Job étudiant » dans la saisie,
 * 22/12/2026) : on n'en garde qu'une, celle de la liste ci-dessus si elle en fait partie, sinon la plus utilisée.
 * Les mouvements, plafonds et abonnements des autres passent sur elle ; les autres sont archivées.
 */
export async function fusionnerDoublons() {
  const toutes = (await db.categories.toArray()).filter((c) => !c.archive)
  const mouvements = await db.mouvements.toArray()
  const connues = new Set([...DEPENSES, ...REVENUS].map((m) => m.id))
  const usage = (id: string) => mouvements.filter((m) => m.categorieId === id).length
  const nom = (c: Categorie) => c.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
  const groupes = new Map<string, Categorie[]>()
  for (const c of toutes) {
    const cle = `${c.genre}|${c.parentId ?? ''}|${nom(c)}`
    groupes.set(cle, [...(groupes.get(cle) ?? []), c])
  }
  const remplacer = new Map<string, string>()
  for (const g of groupes.values()) {
    if (g.length < 2) continue
    const gardee = [...g].sort((a, b) => Number(connues.has(b.id)) - Number(connues.has(a.id)) || usage(b.id) - usage(a.id))[0]
    for (const c of g) if (c.id !== gardee.id) remplacer.set(c.id, gardee.id)
  }
  if (!remplacer.size) return
  for (const [ancienne] of remplacer) await enregistrer(db.categories, { ...toutes.find((c) => c.id === ancienne)!, archive: true })
  // Sous-catégories d'une catégorie archivée : rattachées à celle gardée
  for (const c of toutes) if (c.parentId && remplacer.has(c.parentId)) await enregistrer(db.categories, { ...c, parentId: remplacer.get(c.parentId) })
  for (const m of mouvements) {
    const cat = m.categorieId && remplacer.get(m.categorieId)
    const remb = m.rembourse && remplacer.get(m.rembourse)
    if (cat || remb) await enregistrer(db.mouvements, { ...m, ...(cat ? { categorieId: cat } : {}), ...(remb ? { rembourse: remb } : {}) })
  }
  for (const p of await db.plafonds.toArray()) if (remplacer.has(p.categorieId)) await supprimer(db.plafonds, p.id)
  const ab = (await db.reglages.get('abonnements'))?.valeur as { abonnements?: { categorieId: string }[] } | undefined
  if (ab?.abonnements?.some((a) => remplacer.has(a.categorieId)))
    await enregistrer(db.reglages, { id: 'abonnements', valeur: { ...ab, abonnements: ab.abonnements.map((a) => ({ ...a, categorieId: remplacer.get(a.categorieId) ?? a.categorieId })) } })
}
