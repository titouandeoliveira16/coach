import { describe, expect, it } from 'vitest'
import { abonnementsAVerifier, type Donnees } from './calculs'
import { aConfirmer } from '../../../supabase/functions/rappels/abonnements.ts'
import type { Abonnement, Categorie, Mouvement } from './types'

// Le serveur (rappel du soir) et l'appli doivent demander les mêmes échéances (audit du 14/12/2026).
describe('abonnements à confirmer : même règle sur le serveur que dans l’appli', () => {
  const categories = [
    { id: 'abonnements', nom: 'Abonnements', emoji: '', couleur: '', genre: 'depense', ordre: 0 },
    { id: 'abonnements-spotify', nom: 'Spotify', emoji: '', couleur: '', genre: 'depense', ordre: 1, parentId: 'abonnements' },
    { id: 'salaire', nom: 'Salaire', emoji: '', couleur: '', genre: 'revenu', ordre: 2 },
  ] as Categorie[]
  const ab = (id: string, extra: Partial<Abonnement>): Abonnement =>
    ({ id, nom: id, montant: 1099, categorieId: 'abonnements-spotify', compteId: 'courant', jour: 15, actif: true, depuis: '2026-09-01', ...extra }) as Abonnement
  const abonnements = [
    ab('spotify', {}), ab('netflix', { jour: 3 }), ab('fin', { jour: 31 }), ab('paie', { categorieId: 'salaire', montant: 150000, jour: 28 }),
    ab('joint', { versCompteId: 'joint', montant: 20000, jour: 2 }), ab('coupe', { actif: false }),
  ]
  let n = 0
  const mvt = (m: Partial<Mouvement>): Mouvement => ({ id: `m${n++}`, type: 'depense', compteId: 'courant', montant: 1099, date: '2026-12-01', ...m }) as Mouvement
  const cas: { nom: string; mouvements: Mouvement[]; etats: Donnees['etatsAbonnements']; jours: string[] }[] = [
    { nom: 'rien de saisi', mouvements: [], etats: {}, jours: ['2026-10-02', '2026-11-15', '2026-12-01', '2026-12-16', '2026-12-31'] },
    { nom: 'une saisie pour deux abonnements', mouvements: [mvt({ date: '2026-12-14', categorieId: 'abonnements' })], etats: {}, jours: ['2026-12-16'] },
    { nom: 'confirmé, sauté, relancé', mouvements: [mvt({ date: '2026-11-15', abonnementId: 'spotify', categorieId: 'abonnements-spotify' }), mvt({ type: 'virement', versCompteId: 'joint', montant: 20000, date: '2026-12-02' })],
      etats: { 'netflix|2026-12': { statut: 'saute' }, 'fin|2026-11': { relance: '2026-12-20' }, 'paie|2026-11': { statut: 'paye' } }, jours: ['2026-12-05', '2026-12-16', '2026-12-21'] },
  ]
  for (const c of cas)
    it(c.nom, () => {
      let total = 0
      const d = { comptes: [], categories, plafonds: [], releves: [], mouvements: c.mouvements, abonnements, etatsAbonnements: c.etats } as Donnees
      for (const jour of c.jours) {
        const appli = abonnementsAVerifier(d, jour).map((x) => `${x.a.id}|${x.mois}`).sort()
        const serveur = aConfirmer(abonnements, c.etats ?? {}, c.mouvements, categories, jour).map((x) => `${x.a.id}|${x.mois}`).sort()
        expect(serveur, jour).toEqual(appli)
        total += appli.length
      }
      expect(total).toBeGreaterThan(0)
    })
})
