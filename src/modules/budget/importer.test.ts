import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { aujourdhui } from '../../core/dates'
import { db } from '../../core/db'
import { enregistrer } from '../../core/stockage'
import { soldeAu } from './calculs'
import { importer, lireImport } from './importer'

it('import : mouvements ajoutés une seule fois, solde du jour recalé', async () => {
  await enregistrer(db.comptes, { id: 'courant', nom: 'Compte courant', type: 'courant', soldeInitial: 10000, dateDepart: aujourdhui(), ordre: 0 })
  await enregistrer(db.categories, { id: 'courses', nom: 'Courses', emoji: '🛒', couleur: '', genre: 'depense', ordre: 0 })
  const f = lireImport(JSON.stringify({
    mouvements: [
      { type: 'depense', montant: 12.5, date: '2026-10-15', categorie: 'courses' },
      { type: 'depense', montant: 3, date: '2026-10-15', categorie: 'inconnue', note: 'x' },
      { type: 'revenu', montant: 100, date: '2026-10-15' },
    ],
    soldes: { courant: 4.46 },
  }))
  expect(await importer(f)).toEqual({ ajoutes: 3, deja: 0, ecartes: 0 })
  expect(await importer(f)).toEqual({ ajoutes: 0, deja: 3, ecartes: 0 })
  expect((await db.mouvements.toArray()).map((m) => m.categorieId).sort()).toEqual(['autre-revenu', 'courses', 'divers'])
  expect(soldeAu((await db.comptes.get('courant'))!, await db.mouvements.toArray(), [], aujourdhui())).toBe(446)
  expect(() => lireImport('{"mouvements":[{"type":"depense","montant":-1,"date":"2026-10-15"}]}')).toThrow(/Ligne 1/)
})

it('import : vérifications, lignes identiques gardées, identifiants courts', async () => {
  const ligne = (m: object) => JSON.stringify({ mouvements: [m] })
  expect(() => lireImport(ligne({ type: 'depense', montant: '12', date: '2026-10-15' }))).toThrow(/montant/)
  expect(() => lireImport(ligne({ type: 'depense', montant: 12, date: '2026-13-45' }))).toThrow(/date/)
  expect(() => lireImport(ligne({ type: 'depense', montant: 12, date: '2026-10-15', note: 5 }))).toThrow(/texte/)
  expect(() => lireImport(ligne({ type: 'virement', montant: 12, date: '2026-10-15' }))).toThrow(/vers/)
  expect(() => lireImport(JSON.stringify({ mouvements: [], soldes: { courant: 'x' } }))).toThrow(/Soldes/)
  await expect(importer(lireImport(ligne({ type: 'virement', montant: 12, date: '2026-10-15', vers: 'nulle-part' })))).rejects.toThrow(/inconnu/)
  const cafe = { type: 'depense', montant: 1.5, date: '2026-10-16', categorie: 'courses' }
  const longue = { ...cafe, montant: 2, note: 'x'.repeat(400) }
  const f = lireImport(JSON.stringify({ mouvements: [cafe, cafe, longue] }))
  expect(await importer(f)).toEqual({ ajoutes: 3, deja: 0, ecartes: 0 })
  expect((await db.mouvements.toArray()).every((m) => m.id.length < 200)).toBe(true)
  expect(await importer(f)).toEqual({ ajoutes: 0, deja: 3, ecartes: 0 })
})

it('import CSV : corriger une catégorie puis réimporter n’ajoute rien ; une ligne supprimée ne revient pas', async () => {
  const { lireCsv } = await import('./csvBanque')
  const { supprimerMouvement } = await import('./donnees')
  await enregistrer(db.categories, { id: 'sport', nom: 'Sport', emoji: '', couleur: '', genre: 'depense', ordre: 1 })
  const csv = 'Date;Libellé;Montant\n02/12/2026;CB MAGASIN INCONNU;-12,40\n03/12/2026;CB AUTRE BOUTIQUE;-5,00\n'
  const f = lireCsv(csv).fichier
  expect(await importer(f)).toMatchObject({ ajoutes: 2 })
  // Correction de la catégorie : l'appli l'apprend, le relevé suivant la propose
  const m = (await db.mouvements.toArray()).find((x) => x.note === 'CB MAGASIN INCONNU')!
  await enregistrer(db.mouvements, { ...m, categorieId: 'sport' })
  const { apprendre } = await import('./csvBanque')
  const f2 = lireCsv(csv, apprendre(await db.mouvements.toArray())).fichier
  expect(f2.mouvements[0].categorie).toBe('sport')
  expect(await importer(f2)).toMatchObject({ ajoutes: 0, deja: 2 })
  // Supprimée à la main : elle ne revient pas
  const autre = (await db.mouvements.toArray()).find((x) => x.note === 'CB AUTRE BOUTIQUE')!
  await supprimerMouvement(autre.id)
  expect(await importer(f2)).toMatchObject({ ajoutes: 0, deja: 2 })
  expect((await db.mouvements.toArray()).filter((x) => x.note?.startsWith('CB ')).length).toBe(1)
})

it('import CSV : une ligne déjà saisie à la main (à 3 jours près) est repérée et peut être écartée', async () => {
  const { lireCsv } = await import('./csvBanque')
  const { ressemblants } = await import('./importer')
  await enregistrer(db.mouvements, { id: 'abonnement-x-2026-12', type: 'depense', montant: 1099, date: '2026-12-05', compteId: 'courant', categorieId: 'courses', abonnementId: 'x' })
  const f = lireCsv('Date;Libellé;Montant\n07/12/2026;PRLV FORFAIT;-10,99\n07/12/2026;CB AILLEURS;-3,00\n').fichier
  const doublons = await ressemblants(f)
  expect(doublons).toEqual([0])
  expect(await importer(f, new Set(doublons))).toMatchObject({ ajoutes: 1, ecartes: 1 })
})
