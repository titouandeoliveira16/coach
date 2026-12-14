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
    expect(() => lireCsv('a;b;c\n1;2;3')).toThrow(/ne ressemble pas à un relevé/)
  })
})

describe('relevé CSV : audit du 14/12/2026', () => {
  const comptes: Compte[] = [
    { id: 'livret-a', nom: 'Livret A', type: 'epargne', soldeInitial: 0, dateDepart: '2026-10-01', ordre: 1 },
    { id: 'joint', nom: 'Compte joint', type: 'joint', soldeInitial: 0, dateDepart: '2026-10-01', ordre: 2 },
    { id: 'pea', nom: 'PEA', type: 'investissement', soldeInitial: 0, dateDepart: '2026-10-01', ordre: 3 },
  ]

  it('Banque Populaire (format BPCE) : date d’opération, libellé simplifié, débit / crédit, catégorie de la banque', () => {
    const csv = '﻿Date de comptabilisation;Libelle simplifie;Libelle operation;Reference;Informations complementaires;Type operation;Categorie;Sous categorie;Debit;Credit;Date operation;Date de valeur;Pointage operation\n'
      + '02/12/2026;CARREFOUR CITY;CB CARREFOUR CITY FACT 301126;;;Carte bancaire;Vie quotidienne;Alimentation;-23,40;;30/11/2026;02/12/2026;0\n'
      + '03/12/2026;BOULANGERIE DU COIN;CB BOULANGERIE DU COIN;;;Carte bancaire;Vie quotidienne;Boulangerie;-4,20;;03/12/2026;03/12/2026;0\n'
      + '04/12/2026;VIR SEPA EMPLOYEUR;VIR SEPA EMPLOYEUR SALAIRE;;;Virement;Revenus;Salaires;;+1500,00;04/12/2026;04/12/2026;0\n'
    const r = lireCsv(csv)
    expect(r.fichier.mouvements).toEqual([
      { type: 'depense', montant: 23.4, date: '2026-11-30', compte: 'courant', categorie: 'courses', note: 'CARREFOUR CITY' },
      { type: 'depense', montant: 4.2, date: '2026-12-03', compte: 'courant', categorie: 'courses', note: 'BOULANGERIE DU COIN' },
      { type: 'revenu', montant: 1500, date: '2026-12-04', compte: 'courant', note: 'VIR SEPA EMPLOYEUR' },
    ])
  })

  it('remboursements et avoirs : pas des revenus ni une bourse', () => {
    const r = lireCsv('Date;Libellé;Montant\n02/12/2026;VIR LYDIA REMBOURSEMENT RESTO;15,00\n03/12/2026;CB DECATHLON AVOIR;49,99\n04/12/2026;VIR CROUS BOURSE;300,00\n')
    expect(r.fichier.mouvements.map((m) => [m.categorie, m.rembourse])).toEqual([['remboursement', undefined], ['remboursement', 'sport'], ['bourse', undefined]])
  })

  it('virements vers le compte joint et le PEA : pas des dépenses', () => {
    const r = lireCsv('Date;Libellé;Montant\n05/12/2026;VIR VERS COMPTE JOINT;-150,00\n06/12/2026;VIR PEA BOURSE;-100,00\n07/12/2026;VIR LIVRET A;-50,00\n', {}, comptes)
    expect(r.fichier.mouvements.map((m) => [m.type, m.vers])).toEqual([['virement', 'joint'], ['investissement', 'pea'], ['virement', 'livret-a']])
  })

  it('enseignes : la règle la plus précise d’abord, des mots entiers', () => {
    const r = lireCsv('Date;Libellé;Montant\n02/12/2026;CB UBER EATS;-20\n02/12/2026;CB UBER TRIP;-12\n02/12/2026;CB CARREFOUR STATION;-60\n02/12/2026;CB ORANGERIE DU PARC;-8\n')
    expect(r.fichier.mouvements.map((m) => m.categorie)).toEqual(['sorties-restaurant', 'transport-peage', 'transport-carburant', undefined])
  })

  it('PayPal : rien n’est retenu sans le nom du marchand', () => {
    expect(cleLibelle('PAYPAL EUROPE')).toBe('')
    expect(cleLibelle('PAYPAL EUROPE STEAM')).toBe('PAYPAL EUROPE STEAM')
  })

  it('achat par carte daté du jour de l’achat, pas du débit', () => {
    const r = lireCsv('Date;Libellé;Montant\n02/12/2026;CB LIDL 30/11;-12\n02/01/2027;CB LIDL 31/12;-5\n')
    expect(r.fichier.mouvements.map((m) => m.date)).toEqual(['2026-11-30', '2026-12-31'])
  })

  it('libellé sur deux lignes, colonne Sens, heure après la date, milliers avec un point', () => {
    const r = lireCsv('Date;Libellé;Montant;Sens\n"03/11/2026 14:22";"PAIEMENT PAR CARTE\nX1234 LIDL";23,40;D\n04/11/2026;VIR SALAIRE;1.500;C\n')
    expect(r.fichier.mouvements).toEqual([
      { type: 'depense', montant: 23.4, date: '2026-11-03', compte: 'courant', categorie: 'courses', note: 'PAIEMENT PAR CARTE X1234 LIDL' },
      { type: 'revenu', montant: 1500, date: '2026-11-04', compte: 'courant', categorie: 'salaire', note: 'VIR SALAIRE' },
    ])
  })

  it('libellé jamais pris dans une colonne de numéro ou de date', () => {
    const ce = lireCsv("Date;Numéro d'opération;Libellé;Débit;Crédit\n02/12/2026;1234567;CB LIDL;12,00;\n")
    expect(ce.fichier.mouvements[0].note).toBe('CB LIDL')
    const valeur = lireCsv("Date de valeur;Date d'opération;Libellé;Montant\n03/12/2026;30/11/2026;CB MAGASIN;-5\n")
    expect(valeur.fichier.mouvements[0]).toMatchObject({ note: 'CB MAGASIN', date: '2026-11-30' })
  })

  it('BoursoBank, N26, Revolut (annulées et rechargements écartés, frais comptés)', () => {
    const bourso = lireCsv('dateOp;dateVal;label;category;categoryParent;supplierFound;amount;comment;accountNum;accountLabel;accountbalance\n2026-12-02;2026-12-02;CARTE 01/12/26 LIDL;Alimentation;Vie quotidienne;lidl;-12,30;;1;Compte;100\n')
    expect(bourso.fichier.mouvements[0]).toMatchObject({ type: 'depense', montant: 12.3, categorie: 'courses' })
    const n26 = lireCsv('"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2026-12-02,2026-12-02,"Spotify",,Presentment,,Main,-10.99,,,\n')
    expect(n26.fichier.mouvements[0]).toMatchObject({ type: 'depense', montant: 10.99, categorie: 'abonnements-spotify' })
    const revolut = lireCsv('Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n'
      + 'CARD_PAYMENT,Current,2026-12-02 10:00:00,2026-12-02 11:00:00,Lidl,-20.00,0.50,EUR,COMPLETED,80\n'
      + 'CARD_PAYMENT,Current,2026-12-03 10:00:00,,Shop,-50.00,0.00,EUR,REVERTED,80\n'
      + 'TOPUP,Current,2026-12-01 10:00:00,2026-12-01 10:00:00,Top-up,100.00,0.00,EUR,COMPLETED,100\n')
    expect(revolut.fichier.mouvements).toEqual([{ type: 'depense', montant: 20.5, date: '2026-12-02', compte: 'courant', categorie: 'courses', note: 'Lidl' }])
    expect(revolut.ecartees).toBe(2)
  })

  it('relevé sans ligne de titres (LCL) : colonnes devinées', () => {
    const r = lireCsv('02/12/2026;-23,40;Carte;;CB LIDL 0212;\n03/12/2026;1500,00;Virement;;VIR SALAIRE;\n')
    expect(r.fichier.mouvements.map((m) => [m.type, m.montant, m.categorie])).toEqual([['depense', 23.4, 'courses'], ['revenu', 1500, 'salaire']])
  })

  it('correction faite en dernier, même sur un ancien mois : c’est elle qui est retenue', () => {
    const appris = apprendre([
      { id: 'a', type: 'depense', montant: 1, date: '2026-12-01', compteId: 'courant', categorieId: 'transport-peage', note: 'UBER EATS', _modifie: '2026-12-01T10:00:00Z' },
      { id: 'b', type: 'depense', montant: 1, date: '2026-11-01', compteId: 'courant', categorieId: 'sorties-restaurant', note: 'UBER EATS', _modifie: '2026-12-10T10:00:00Z' },
    ] as unknown as Mouvement[])
    expect(appris['depense|UBER EATS']).toBe('sorties-restaurant')
  })
})
