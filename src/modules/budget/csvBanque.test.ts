import { describe, expect, it } from 'vitest'
import { apprendre, cleLibelle, lireCsv, lireDate, lireMontant } from './csvBanque'
import type { Compte, Mouvement } from './types'

describe('relevé CSV de banque', () => {
  it('montants et dates à la française', () => {
    expect(lireMontant('-1 234,56 €')).toBe(-1234.56)
    expect(lireMontant('1.234,50')).toBe(1234.5)
    expect(lireMontant('12.50')).toBe(12.5)
    expect(lireMontant('')).toBeUndefined()
    expect(lireDate('05/11/2026')).toBe('2026-11-05')
    expect(lireDate('5/11/26')).toBe('2026-11-05')
    expect(lireDate('2026-11-05')).toBe('2026-11-05')
    expect(lireDate('31/02/2026')).toBeUndefined()
  })

  it('clé du libellé sans le bruit de la banque', () => {
    expect(cleLibelle('CB CARREFOUR CITY 12/11')).toBe('CARREFOUR CITY')
    expect(cleLibelle('CARTE X1234 Carrefour City')).toBe('CARREFOUR CITY')
  })

  it('colonnes débit / crédit, lignes d’infos avant les titres, guillemets', () => {
    const csv = 'Compte courant;n° 000\n\nDate;Libellé;Débit euros;Crédit euros\n'
      + '03/11/2026;"CB LIDL; 0311";23,40;\n04/11/2026;VIR SALAIRE NOVEMBRE;;1 500,00\n05/11/2026;CB MAGASIN INCONNU;9,99;\n'
      + 'Solde;;;\n'
    const r = lireCsv(csv)
    expect(r.fichier.mouvements).toEqual([
      { type: 'depense', montant: 23.4, date: '2026-11-03', compte: 'courant', categorie: 'courses', note: 'CB LIDL; 0311' },
      { type: 'revenu', montant: 1500, date: '2026-11-04', compte: 'courant', categorie: 'salaire', note: 'VIR SALAIRE NOVEMBRE' },
      { type: 'depense', montant: 9.99, date: '2026-11-05', compte: 'courant', note: 'CB MAGASIN INCONNU' },
    ])
    expect(r.ignorees).toBe(1)
    expect(r.aCategoriser).toBe(1)
  })

  it('une seule colonne montant, séparateur virgule, livret et choix retenus', () => {
    const livret: Compte = { id: 'livret-a', nom: 'Livret A', type: 'epargne', soldeInitial: 0, dateDepart: '2026-10-01', ordre: 1 }
    const deja: Mouvement[] = [{ id: 'a', type: 'depense', montant: 500, date: '2026-10-02', compteId: 'courant', categorieId: 'sport', note: 'CB MAGASIN INCONNU 0210' }]
    const csv = 'Date,Description,Amount\n2026-11-05,CB MAGASIN INCONNU 0511,"-9,99"\n2026-11-06,VIR VERS LIVRET A,-100\n'
    const r = lireCsv(csv, apprendre(deja), [livret])
    expect(r.fichier.mouvements[0]).toMatchObject({ type: 'depense', categorie: 'sport', montant: 9.99 })
    expect(r.fichier.mouvements[1]).toMatchObject({ type: 'virement', compte: 'courant', vers: 'livret-a', montant: 100 })
  })

  it('fichier sans colonnes reconnues : erreur claire', () => {
    expect(() => lireCsv('a;b;c\n1;2;3')).toThrow(/Colonnes introuvables/)
  })
})
