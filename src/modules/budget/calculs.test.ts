import { describe, expect, it } from 'vitest'
import { formatEuros } from '../../core/format'
import {
  bilanMois, categoriesParUsage, dejaSaisi, interetsNetsAn, partJoint, valeurPropre, couleurJauge, decalerMois, depensesParCategorie, dernierJour, patrimoineAu, plafondDe, repartition503020,
  moisComplets, moisDePrecaution, moyennesMensuelles, regle503020, resteAVivre, resumeMois, seuilFranchi, soldeAu, verseAu, verseEpargneDuMois, type Donnees,
} from './calculs'
import type { Abonnement, Categorie, Compte, Mouvement } from './types'

const compte = (id: string, type: Compte['type'], soldeInitial: number, dateDepart = '2026-10-01'): Compte =>
  ({ id, nom: id, type, soldeInitial, dateDepart, ordre: 0 })
const cat = (id: string, extra: Partial<Categorie> = {}): Categorie =>
  ({ id, nom: id, emoji: '', couleur: '', genre: 'depense', ordre: 0, ...extra })
let n = 0
const mvt = (m: Omit<Mouvement, 'id'>): Mouvement => ({ id: String(n++), ...m })

const comptes = [compte('courant', 'courant', 100000), compte('livret', 'epargne', 500000), compte('pea', 'investissement', 200000)]
const categories = [cat('logement', { fixe: true }), cat('courses'), cat('sport'), cat('velo', { parentId: 'sport' }), cat('salaire', { genre: 'revenu' })]

describe('mois', () => {
  it('décale et trouve le dernier jour', () => {
    expect(decalerMois('2026-12', 1)).toBe('2027-01')
    expect(decalerMois('2026-01', -1)).toBe('2025-12')
    expect(dernierJour('2027-02')).toBe('2027-02-28')
  })
})

describe('soldes', () => {
  const mouvements = [
    mvt({ type: 'depense', montant: 5000, date: '2026-10-01', compteId: 'courant', categorieId: 'courses' }),
    mvt({ type: 'revenu', montant: 80000, date: '2026-10-05', compteId: 'courant', categorieId: 'salaire' }),
    mvt({ type: 'virement', montant: 20000, date: '2026-10-06', compteId: 'courant', versCompteId: 'livret' }),
    mvt({ type: 'investissement', montant: 10000, date: '2026-10-07', compteId: 'courant', versCompteId: 'pea' }),
  ]
  it('part du solde initial (début du jour de départ) et ajoute les mouvements', () => {
    expect(soldeAu(comptes[0], mouvements, [], '2026-10-01')).toBe(95000)
    expect(soldeAu(comptes[0], mouvements, [], '2026-10-31')).toBe(100000 - 5000 + 80000 - 20000 - 10000)
    expect(soldeAu(comptes[1], mouvements, [], '2026-10-31')).toBe(520000)
  })
  it('un relevé fixe la valeur, les versements suivants s’y ajoutent', () => {
    const releves = [{ id: 'pea|2026-10-06', compteId: 'pea', date: '2026-10-06', valeur: 210000 }]
    expect(soldeAu(comptes[2], mouvements, releves, '2026-10-31')).toBe(220000)
    expect(verseAu(comptes[2], mouvements, '2026-10-31')).toBe(210000)
  })
  it('patrimoine = somme des comptes', () => {
    expect(patrimoineAu(comptes, mouvements, [], '2026-10-31')).toBe(100000 + 500000 + 200000 - 5000 + 80000)
  })
})

describe('budget', () => {
  it('plafond : repris des mois précédents, modifiable sans toucher au passé', () => {
    const plafonds = [
      { id: 'courses|2026-10', categorieId: 'courses', mois: '2026-10', montant: 20000 },
      { id: 'courses|2026-12', categorieId: 'courses', mois: '2026-12', montant: 25000 },
    ]
    expect(plafondDe('courses', '2026-09', plafonds)).toBeUndefined()
    expect(plafondDe('courses', '2026-11', plafonds)).toBe(20000)
    expect(plafondDe('courses', '2027-01', plafonds)).toBe(25000)
  })
  it('jauge : vert < 75 %, orange jusqu’à 110 %, rouge au-delà', () => {
    expect(couleurJauge(7000, 10000)).toBe('vert')
    expect(couleurJauge(7500, 10000)).toBe('orange')
    expect(couleurJauge(10000, 10000)).toBe('orange')
    expect(couleurJauge(11001, 10000)).toBe('rouge')
  })
  it('alerte à 90 % puis à 100 %', () => {
    expect(seuilFranchi(8000, 9000, 10000)).toBe(90)
    expect(seuilFranchi(9000, 9500, 10000)).toBeUndefined()
    expect(seuilFranchi(9500, 10000, 10000)).toBe(100)
    expect(seuilFranchi(5000, 12000, 10000)).toBe(100)
    expect(seuilFranchi(5000, 12000, undefined)).toBeUndefined()
  })
  it('les catégories les plus utilisées passent devant', () => {
    const m = [mvt({ type: 'depense', montant: 100, date: '2026-10-20', compteId: 'courant', categorieId: 'velo' })]
    expect(categoriesParUsage(categories, m, 'depense', '2026-10-26').map((c) => c.id)).toEqual(['sport', 'logement', 'courses'])
  })

  const d: Donnees = {
    comptes,
    categories,
    releves: [],
    plafonds: [
      { id: 'logement|2026-10', categorieId: 'logement', mois: '2026-10', montant: 40000 },
      { id: 'courses|2026-10', categorieId: 'courses', mois: '2026-10', montant: 20000 },
    ],
    mouvements: [
      mvt({ type: 'revenu', montant: 120000, date: '2026-10-02', compteId: 'courant', categorieId: 'salaire' }),
      mvt({ type: 'depense', montant: 10000, date: '2026-10-08', compteId: 'courant', categorieId: 'courses' }),
      mvt({ type: 'depense', montant: 15000, date: '2026-10-09', compteId: 'courant', categorieId: 'courses' }),
      mvt({ type: 'depense', montant: 5000, date: '2026-10-10', compteId: 'courant', categorieId: 'velo' }),
      mvt({ type: 'virement', montant: 30000, date: '2026-10-10', compteId: 'courant', versCompteId: 'livret' }),
    ],
  }
  it('résumé du mois ; reste à vivre = argent disponible (courant + espèces) − charges fixes encore prévues', () => {
    const r = resumeMois(d, '2026-10')
    // Mis de côté = ce qui est versé sur le livret (22/12/2026) ; revenus − dépenses à part
    expect(r).toMatchObject({ revenus: 120000, depenses: 30000, fixesRestantes: 40000, epargne: 30000, solde: 90000, investi: 0 })
    // 100 000 au départ + 120 000 − 30 000 − 30 000 (mis sur le livret) = 160 000 ; − 40 000 de charges fixes
    expect(resteAVivre(d, '2026-10-10')).toMatchObject({ courant: 160000, especes: 0, reste: 120000 })
  })
  it('abonnements : comptés d’avance, à vérifier dès le jour du prélèvement, sortis du système « charge fixe »', async () => {
    const { abonnementsAVenir, abonnementsAVerifier } = await import('./calculs')
    const spotify = { id: 'sp', nom: 'Spotify', montant: 1099, categorieId: 'courses', compteId: 'courant', jour: 15, actif: true, depuis: '2026-10-01' }
    const avec: Donnees = { ...d, abonnements: [spotify], etatsAbonnements: {} }
    expect(abonnementsAVenir(avec, '2026-10-10')).toHaveLength(1)
    expect(abonnementsAVerifier(avec, '2026-10-10')).toHaveLength(0)
    expect(abonnementsAVerifier(avec, '2026-10-15')).toHaveLength(1)
    // Courses (plafond fixe ? non) : seul l'abonnement est retiré en plus
    expect(resteAVivre(avec, '2026-10-10').abonnements).toBe(1099)
    // Payé, sauté ou remis à demain
    expect(abonnementsAVenir({ ...avec, etatsAbonnements: { 'sp|2026-10': { statut: 'paye' } } }, '2026-10-16')).toHaveLength(0)
    expect(abonnementsAVerifier({ ...avec, etatsAbonnements: { 'sp|2026-10': { relance: '2026-10-17' } } }, '2026-10-16')).toHaveLength(0)
    // Créé après l'échéance du mois : rien pour ce mois-là
    expect(abonnementsAVenir({ ...avec, abonnements: [{ ...spotify, depuis: '2026-10-20' }] }, '2026-10-25')).toHaveLength(0)
    // Mois court : le 31 devient le 30
    expect(abonnementsAVerifier({ ...avec, abonnements: [{ ...spotify, jour: 31 }] }, '2026-11-30').map((x) => x.mois)).toEqual(['2026-10', '2026-11'])
  })

  it('bilan : catégories dépassées ; pas de comparaison avec un mois pas encore suivi', () => {
    const b = bilanMois(d, '2026-10')
    expect(b.depassees).toEqual([{ categorieId: 'courses', depense: 25000, plafond: 20000 }])
    expect(b.hausses).toEqual([])
    expect(b.patrimoineDebut).toBeUndefined()
    const novembre = { ...d, mouvements: [...d.mouvements, mvt({ type: 'depense', montant: 40000, date: '2026-11-03', compteId: 'courant', categorieId: 'courses' })] }
    expect(bilanMois(novembre, '2026-11').hausses[0]).toEqual({ categorieId: 'courses', ecart: 15000 })
  })
})

it('format des euros à la française', () => {
  expect(formatEuros(123456).replace(/\s/g, ' ')).toBe('1 234,56 €')
  expect(formatEuros(500, { signe: true })).toMatch(/^\+5,00/)
})

describe('contrôle du dimanche', () => {
  it('à faire dès le dimanche, jusqu’à ce qu’il soit fait', async () => {
    const { controleAFaire } = await import('./calculs')
    expect(controleAFaire(undefined, '2026-11-01')).toBe(true)
    expect(controleAFaire('2026-11-01', '2026-11-01')).toBe(false)
    expect(controleAFaire('2026-11-01', '2026-11-07')).toBe(false)
    expect(controleAFaire('2026-11-01', '2026-11-08')).toBe(true)
    expect(controleAFaire('2026-10-25', '2026-11-03')).toBe(true)
  })
})

describe('revenus réguliers et fin de mois', () => {
  const d0: Donnees = { comptes: [compte('courant', 'courant', 50000)], mouvements: [], categories, plafonds: [], releves: [] }
  const salaire = { id: 'sal', nom: 'Salaire', montant: 90000, categorieId: 'salaire', compteId: 'courant', jour: 30, actif: true, depuis: '2026-10-01' }
  const job = { ...salaire, id: 'job', nom: 'Job', montant: 30000, jour: 5 }

  it('un revenu du 25 ou après compte pour le mois suivant dans les bilans', async () => {
    const { moisDuRevenu } = await import('./calculs')
    expect(moisDuRevenu('2026-10-24')).toBe('2026-10')
    expect(moisDuRevenu('2026-10-30')).toBe('2026-11')
    expect(moisDuRevenu('2026-12-31')).toBe('2027-01')
    const d: Donnees = { ...d0, mouvements: [mvt({ type: 'revenu', montant: 90000, date: '2026-10-30', compteId: 'courant', categorieId: 'salaire' })] }
    expect(resumeMois(d, '2026-10').revenus).toBe(0)
    expect(resumeMois(d, '2026-11').revenus).toBe(90000)
    // Le solde, lui, change le jour même
    expect(soldeAu(d.comptes[0], d.mouvements, [], '2026-10-30')).toBe(140000)
  })

  it('revenus attendus : ajoutés au reste à vivre, sauf ceux de fin de mois', () => {
    const d: Donnees = { ...d0, abonnements: [salaire, job], etatsAbonnements: {} }
    const r = resteAVivre(d, '2026-11-03')
    expect(r.revenusAttendus).toBe(30000)
    expect(r.abonnements).toBe(0)
    expect(r.reste).toBe(80000)
    // Arrivé et confirmé : plus attendu
    expect(resteAVivre({ ...d, etatsAbonnements: { 'job|2026-11': { statut: 'paye' } } }, '2026-11-06').revenusAttendus).toBe(0)
  })

  it('export CSV : comptes, mouvements, mois de rattachement', async () => {
    const { exporterCsv } = await import('./exporter')
    const d: Donnees = { ...d0, mouvements: [mvt({ type: 'revenu', montant: 90000, date: '2026-10-30', compteId: 'courant', categorieId: 'salaire', note: '-20 pour Léo' })] }
    const csv = exporterCsv(d, '2026-11-03')
    expect(csv).toContain('"courant";courant;2026-10-01;1400,00')
    // Une note qui commence par « - » n'est pas lue comme une formule par Excel ou Numbers
    expect(csv).toContain(`2026-10-30;revenu;900,00;"courant";"";"salaire";"'-20 pour Léo";2026-11`)
  })
})

describe('audit Budget 11/2026', () => {
  const base: Donnees = {
    comptes: [compte('courant', 'courant', 100000, '2026-11-01'), compte('especes', 'especes', 0, '2026-11-01'), compte('pea', 'investissement', 0, '2026-11-01'), compte('livret', 'epargne', 50000, '2026-11-01')],
    mouvements: [], plafonds: [], releves: [],
    categories: [...categories, cat('sorties'), cat('abonnements', { nature: 'besoin', fixe: true }), cat('abonnements-spotify', { parentId: 'abonnements', nature: 'loisir' }),
      cat('remboursement', { genre: 'revenu' })],
  }

  it('un remboursement vient en moins de la dépense remboursée, pas dans les revenus', () => {
    const d: Donnees = { ...base, mouvements: [
      mvt({ type: 'depense', montant: 12000, date: '2026-11-20', compteId: 'courant', categorieId: 'sorties' }),
      mvt({ type: 'revenu', montant: 9000, date: '2026-11-26', compteId: 'courant', categorieId: 'remboursement', rembourse: 'sorties' }),
      mvt({ type: 'revenu', montant: 80000, date: '2026-11-02', compteId: 'courant', categorieId: 'salaire' }),
    ] }
    expect(depensesParCategorie(d.mouvements, d.categories, '2026-11').get('sorties')).toBe(3000)
    // Même reçu le 26 : il reste en novembre (ce n'est pas un salaire de fin de mois)
    expect(resumeMois(d, '2026-11')).toMatchObject({ revenus: 80000, depenses: 3000, solde: 77000 })
    expect(resumeMois(d, '2026-12').revenus).toBe(0)
    // Jamais en dessous de 0 pour une catégorie
    const seul = { ...d, mouvements: d.mouvements.slice(1) }
    expect(depensesParCategorie(seul.mouvements, seul.categories, '2026-11').has('sorties')).toBe(false)
  })

  it('livret → PEA : repris du livret, compté dans « Investi » (chaque euro une fois)', () => {
    const d: Donnees = { ...base, mouvements: [
      mvt({ type: 'revenu', montant: 80000, date: '2026-11-02', compteId: 'courant', categorieId: 'salaire' }),
      mvt({ type: 'virement', montant: 40000, date: '2026-11-05', compteId: 'livret', versCompteId: 'pea' }),
    ] }
    expect(resumeMois(d, '2026-11')).toMatchObject({ epargne: -40000, investi: 40000 })
    expect(repartition503020(d, '2026-11').epargne).toBe(0)
  })

  it('mis de côté (22/12/2026) : versé sur l’épargne, compté une fois, moins ce qui est repris', () => {
    const d: Donnees = { ...base, comptes: [...base.comptes, compte('livret2', 'epargne', 0, '2026-11-01')], mouvements: [
      mvt({ type: 'virement', montant: 60000, date: '2026-11-02', compteId: 'courant', versCompteId: 'livret' }),
      mvt({ type: 'virement', montant: 20000, date: '2026-11-05', compteId: 'livret', versCompteId: 'livret2' }),
      mvt({ type: 'virement', montant: 10000, date: '2026-11-15', compteId: 'livret', versCompteId: 'courant' }),
      mvt({ type: 'revenu', montant: 30000, date: '2026-11-09', compteId: 'pea', categorieId: 'salaire' }),
      mvt({ type: 'virement', montant: 5000, date: '2026-12-01', compteId: 'courant', versCompteId: 'livret' }),
    ] }
    // Le revenu versé sur le PEA compte dans « Investi », pas dans le mis de côté
    expect(resumeMois(d, '2026-11')).toMatchObject({ epargne: 50000, investi: 30000 })
  })

  it('salaire reçu à partir du 15 : il sert au mois suivant (un seul par mois)', () => {
    const d: Donnees = { ...base, mouvements: [
      mvt({ type: 'revenu', montant: 70000, date: '2026-11-26', compteId: 'courant', categorieId: 'salaire' }),
      mvt({ type: 'revenu', montant: 76000, date: '2026-12-22', compteId: 'courant', categorieId: 'salaire' }),
    ] }
    expect(resumeMois(d, '2026-12').revenus).toBe(70000)
    expect(resumeMois(d, '2027-01').revenus).toBe(76000)
  })

  it('50/30/20 : la nature de la sous-catégorie l’emporte (Spotify = loisir)', () => {
    const d: Donnees = { ...base, mouvements: [
      mvt({ type: 'depense', montant: 1199, date: '2026-11-05', compteId: 'courant', categorieId: 'abonnements-spotify' }),
      mvt({ type: 'depense', montant: 1000, date: '2026-11-05', compteId: 'courant', categorieId: 'abonnements' }),
    ] }
    expect(repartition503020(d, '2026-11')).toMatchObject({ loisirs: 1199, besoins: 1000 })
  })

  it('jauges : rouge seulement au-delà de 110 %', () => {
    expect(couleurJauge(10500, 10000)).toBe('orange')
    expect(couleurJauge(11001, 10000)).toBe('rouge')
  })

  it('reste à vivre : le salaire du 28 déjà reçu reste dedans (28/12/2026), il sert au mois suivant dans les bilans', () => {
    const d: Donnees = { ...base, mouvements: [mvt({ type: 'revenu', montant: 80000, date: '2026-11-28', compteId: 'courant', categorieId: 'salaire' })] }
    const r = resteAVivre(d, '2026-11-28')
    expect(r.courant).toBe(180000)
    expect(r.reste).toBe(180000)
    expect(resumeMois(d, '2026-12').revenus).toBe(80000)
  })

  it('reste à vivre : paie du mois suivant reçue → les abonnements et virements de ce mois-là sont retirés aussi (30/12/2026)', () => {
    const tel = { id: 'tel', nom: 'Téléphone', montant: 1200, categorieId: 'courses', compteId: 'courant', jour: 4, actif: true, depuis: '2026-11-01' }
    const spotify = { id: 'sp', nom: 'Spotify', montant: 1199, categorieId: 'courses', compteId: 'courant', jour: 30, actif: true, depuis: '2026-11-01', }
    const d: Donnees = { ...base, abonnements: [tel, spotify], etatsAbonnements: Object.fromEntries(['sp', 'tel'].flatMap((id) => ['2026-11', '2026-12'].map((m) => [`${id}|${m}`, { statut: 'paye' as const }]))) }
    expect(resteAVivre(d, '2026-12-23').reste).toBe(100000)
    const paye: Donnees = { ...d, mouvements: [mvt({ type: 'revenu', montant: 80000, date: '2026-12-22', compteId: 'courant', categorieId: 'salaire' })] }
    const r = resteAVivre(paye, '2026-12-23')
    expect(r.jusqua).toBe('2027-01')
    // Spotify du 30 janvier : après la paie de janvier, pas compté
    expect(r.abonnements).toBe(1200)
    expect(r.reste).toBe(180000 - 1200)
  })

  it('reste à vivre : le mois commencé, ce qui tombe après la paie attendue n\'est pas retiré (31/12/2026)', () => {
    const ab = (id: string, jour: number, montant: number) => ({ id, nom: id, montant, categorieId: 'courses', compteId: 'courant', jour, actif: true, depuis: '2026-12-31' })
    const paye = mvt({ type: 'revenu', montant: 80000, date: '2026-12-22', compteId: 'courant', categorieId: 'salaire' })
    const d: Donnees = { ...base, abonnements: [ab('tel', 4, 1200), ab('sp', 30, 2000)], etatsAbonnements: {}, mouvements: [paye] }
    const veille = resteAVivre(d, '2026-12-31'), premier = resteAVivre(d, '2027-01-01')
    expect(premier.reste).toBe(180000 - 1200)
    expect(premier.reste).toBe(veille.reste)
    expect(premier.jusqua).toBe('2027-01')
    // Date passée sans paie : dû quand même
    expect(resteAVivre(d, '2027-01-30').abonnements).toBe(3200)
    // Paie de janvier arrivée : tout janvier, plus février avant le 25
    const apres = resteAVivre({ ...d, mouvements: [paye, mvt({ type: 'revenu', montant: 80000, date: '2027-01-28', compteId: 'courant', categorieId: 'salaire' })] }, '2027-01-28')
    expect(apres).toMatchObject({ jusqua: '2027-02', abonnements: 1200 + 2000 + 1200 })
    // En retard de décembre : une seule fois, celle de fin janvier attend la paie
    const tard = { ...d, abonnements: [{ ...ab('sp', 30, 2000), depuis: '2026-12-01' }] }
    expect(resteAVivre(tard, '2027-01-02').abonnements).toBe(2000)
    // Deux mois de retard : les deux comptés
    expect(resteAVivre({ ...tard, abonnements: [{ ...ab('sp', 30, 2000), depuis: '2026-11-01' }] }, '2027-01-02').abonnements).toBe(4000)
    // Payé en début de mois (le 5) : cette paie couvre aussi la fin du mois
    const debut = { ...d, mouvements: [mvt({ type: 'revenu', montant: 80000, date: '2027-01-05', compteId: 'courant', categorieId: 'salaire' })] }
    expect(resteAVivre(debut, '2027-01-06').abonnements).toBe(3200)
  })

  it('abonnements : celui du 30 pas confirmé est redemandé le mois suivant ; une saisie à la main le règle', async () => {
    const { abonnementsAVerifier, aVenir } = await import('./calculs')
    const spotify = { id: 'sp', nom: 'Spotify', montant: 1199, categorieId: 'abonnements-spotify', compteId: 'courant', jour: 30, actif: true, depuis: '2026-11-01' }
    const d: Donnees = { ...base, abonnements: [spotify], etatsAbonnements: {} }
    expect(abonnementsAVerifier(d, '2026-12-02')).toEqual([{ a: spotify, mois: '2026-11' }])
    expect(aVenir(d, '2026-12-02').depenses.filter((a) => a.id === 'sp')).toHaveLength(2)
    const saisi = { ...d, mouvements: [mvt({ type: 'depense', montant: 1199, date: '2026-11-30', compteId: 'courant', categorieId: 'abonnements' })] }
    expect(abonnementsAVerifier(saisi, '2026-12-02')).toEqual([])
  })

  it('charge fixe + abonnement de la même catégorie : seul le reste de la charge fixe est compté en plus', async () => {
    const { detailFixesRestantes } = await import('./calculs')
    const spotify = { id: 'sp', nom: 'Spotify', montant: 1199, categorieId: 'abonnements-spotify', compteId: 'courant', jour: 30, actif: true, depuis: '2026-11-01' }
    const d: Donnees = { ...base, plafonds: [{ id: 'abonnements|2026-11', categorieId: 'abonnements', mois: '2026-11', montant: 5000 }], abonnements: [spotify], etatsAbonnements: {} }
    expect(detailFixesRestantes(d, '2026-11')[0].montant).toBe(5000 - 1199)
    expect(resteAVivre(d, '2026-11-10').reste).toBe(100000 - 5000)
  })
})

describe('épargne et objectifs (3/12/2026)', () => {
  const d: Donnees = {
    comptes, categories, plafonds: [], releves: [],
    mouvements: [
      mvt({ type: 'revenu', montant: 100000, date: '2026-10-05', compteId: 'courant', categorieId: 'salaire' }),
      mvt({ type: 'depense', montant: 60000, date: '2026-10-10', compteId: 'courant', categorieId: 'courses' }),
      mvt({ type: 'revenu', montant: 100000, date: '2026-11-05', compteId: 'courant', categorieId: 'salaire' }),
      mvt({ type: 'depense', montant: 80000, date: '2026-11-10', compteId: 'courant', categorieId: 'courses' }),
      mvt({ type: 'virement', montant: 15000, date: '2026-12-02', compteId: 'courant', versCompteId: 'livret' }),
      mvt({ type: 'virement', montant: 5000, date: '2026-12-04', compteId: 'livret', versCompteId: 'courant' }),
      mvt({ type: 'virement', montant: 9000, date: '2026-12-04', compteId: 'livret', versCompteId: 'pea' }),
    ],
  }
  it('moyenne des mois complets seulement (pas le mois en cours)', () => {
    expect(moyennesMensuelles(d, '2026-12-15')).toEqual({ mois: 2, depenses: 70000, revenus: 100000 })
    expect(moyennesMensuelles(d, '2026-10-20')).toBeUndefined()
  })
  it('un mois commencé en cours de route ne compte pas', () => {
    expect(moisComplets({ comptes: [compte('c', 'courant', 0, '2026-10-12')] }, '2026-12-15')).toEqual(['2026-11'])
  })
  it('matelas en mois de dépenses', () => {
    expect(moisDePrecaution(175000, 70000)).toBe(2.5)
    expect(moisDePrecaution(1000, 0)).toBeUndefined()
  })
  it('versé sur les livrets : entrées moins sorties (un passage du livret au PEA compte dans « investi », pas deux fois)', () => {
    expect(verseEpargneDuMois(d, '2026-12')).toBe(15000 - 5000 - 9000)
    expect(resumeMois(d, '2026-12').investi).toBe(9000)
  })
  it('50/30/20 et partage de l’épargne selon le matelas', () => {
    expect(regle503020(150000, 1)).toEqual({ besoins: 75000, loisirs: 45000, epargne: 30000, precaution: 30000, investissement: 0 })
    expect(regle503020(150000, 4)).toMatchObject({ precaution: 15000, investissement: 15000 })
    expect(regle503020(150000, 7)).toMatchObject({ precaution: 0, investissement: 30000 })
    // Tes propres % (14/12/2026) : 60/15/25
    expect(regle503020(150000, 7, [60, 15, 25])).toMatchObject({ besoins: 90000, loisirs: 22500, epargne: 37500, investissement: 37500 })
  })
})

describe('compte joint (14/12/2026)', () => {
  // Exemple fictif : 1 000 € au départ, toi 200 €/mois, l'autre 100 €/mois → ta part 2/3
  const joint: Compte = { ...compte('joint', 'joint', 100000), joint: { avec: 'X', toi: 20000, autre: 10000, taux: 2.5 } }
  const virement = mvt({ type: 'virement', montant: 20000, date: '2026-10-05', compteId: 'courant', versCompteId: 'joint' })

  it('ta part suit les versements de chacun, moitié-moitié sans montants', () => {
    expect(partJoint(joint)).toBeCloseTo(2 / 3)
    expect(partJoint({ ...joint, joint: { avec: 'X', toi: 0, autre: 0 } })).toBe(0.5)
  })

  it('compte ta part du solde et tes versements en entier ; un relevé recale', () => {
    expect(valeurPropre(joint, [virement], [], '2026-10-10')).toBe(Math.round(100000 * 2 / 3) + 20000)
    expect(soldeAu(joint, [virement], [], '2026-10-10')).toBe(120000)
    const releve = { id: 'joint|2026-11-05', compteId: 'joint', date: '2026-11-05', valeur: 150000 }
    expect(valeurPropre(joint, [virement], [releve], '2026-11-10')).toBe(100000)
  })

  it('seule ta part compte dans le patrimoine', () => {
    expect(patrimoineAu([joint], [], [], '2026-10-10')).toBe(Math.round(100000 * 2 / 3))
  })

  it('intérêts nets après la flat tax de 31,4 %', () => {
    // 10 000 € à 2,5 % brut : 250 € bruts, 171,50 € nets
    expect(interetsNetsAn(1000000, 2.5)).toBe(17150)
  })

  it('un virement régulier vers le compte joint est compté à part dans le reste à vivre', () => {
    const a: Abonnement = { id: 'ab', nom: 'Virement vers joint', montant: 20000, categorieId: '', compteId: 'courant', versCompteId: 'joint', jour: 20, actif: true, depuis: '2026-10-01' }
    const d: Donnees = { comptes: [compte('courant', 'courant', 100000), joint], mouvements: [], categories: [], plafonds: [], releves: [], abonnements: [a] }
    const r = resteAVivre(d, '2026-10-10')
    expect(r.virements).toBe(20000)
    expect(r.abonnements).toBe(0)
    expect(r.reste).toBe(80000)
  })

  it('le virement du mois est reconnu, même saisi à la main', () => {
    const a: Abonnement = { id: 'ab', nom: 'Joint (ta part)', montant: 20000, categorieId: '', compteId: 'courant', versCompteId: 'joint', jour: 5, actif: true, depuis: '2026-10-01' }
    expect(dejaSaisi(a, '2026-10', { mouvements: [virement], categories: [] })).toBe(true)
    expect(dejaSaisi(a, '2026-11', { mouvements: [virement], categories: [] })).toBe(false)
  })
})

describe('audit du 14/12/2026', () => {
  const sal = cat('salaire', { genre: 'revenu' })
  const cats = [...categories.filter((c) => c.id !== 'salaire'), sal, cat('abo')]
  const base = (extra: Partial<Donnees>): Donnees => ({ comptes, mouvements: [], categories: cats, plafonds: [], releves: [], ...extra })
  const abo = (id: string, extra: Partial<Abonnement> = {}): Abonnement =>
    ({ id, nom: id, montant: 1099, categorieId: 'abo', compteId: 'courant', jour: 5, actif: true, depuis: '2026-10-01', ...extra })

  it('salaire du 28 versé en avance le 24 : compté une seule fois, pour le mois suivant', () => {
    const salaire = abo('salaire', { categorieId: 'salaire', montant: 150000, jour: 28 })
    const d = base({
      abonnements: [salaire],
      mouvements: [
        mvt({ type: 'revenu', montant: 150000, date: '2026-10-28', compteId: 'courant', categorieId: 'salaire' }),
        mvt({ type: 'revenu', montant: 150000, date: '2026-11-24', compteId: 'courant', categorieId: 'salaire' }),
      ],
    })
    expect(resumeMois(d, '2026-11').revenus).toBe(150000)
    expect(resumeMois(d, '2026-12').revenus).toBe(150000)
  })

  it('« Investir » depuis un livret : sort des livrets, compté une seule fois', () => {
    const d = base({ mouvements: [mvt({ type: 'investissement', montant: 30000, date: '2026-11-03', compteId: 'livret', versCompteId: 'pea' })] })
    expect(verseEpargneDuMois(d, '2026-11')).toBe(-30000)
    expect(resumeMois(d, '2026-11').investi).toBe(30000)
  })

  it('compte ajouté pendant le mois avec son argent : pas un gain du mois', () => {
    const d = base({ comptes: [...comptes, compte('vieux-pea', 'investissement', 500000, '2026-11-15')] })
    const b = bilanMois(d, '2026-11')
    expect(b.patrimoineFin - b.patrimoineDebut!).toBe(0)
  })

  it('compte joint : changer son versement ne réécrit pas sa part de l’argent déjà là ; le solde ajoute le versement de l’autre', async () => {
    const { soldeJointAu, figerPartDepart } = await import('./calculs')
    const j: Compte = { ...compte('joint', 'joint', 400000, '2026-10-01'), joint: { avec: 'X', toi: 20000, autre: 20000 } }
    expect(valeurPropre(j, [], [], '2026-11-01')).toBe(200000)
    const change: Compte = { ...j, joint: { ...j.joint!, toi: 40000, ...figerPartDepart(j, '2026-11-01') } }
    expect(valeurPropre(change, [], [], '2026-11-01')).toBe(200000)
    // Relevé avec la part du moment : elle reste
    const releves = [{ id: 'joint|2026-11-02', compteId: 'joint', date: '2026-11-02', valeur: 450000, part: 0.5 }]
    expect(valeurPropre(change, [], releves, '2026-11-03')).toBe(225000)
    // Deux versements de l'autre (le 5/11 et le 5/12) depuis le relevé
    expect(soldeJointAu(change, [], releves, '2026-12-10', 5)).toBe(450000 + 2 * 20000)
  })

  it('abonnement payé depuis un livret : pas retiré du reste à vivre', () => {
    const d = base({ abonnements: [abo('livret-abo', { compteId: 'livret', jour: 20 })] })
    expect(resteAVivre(d, '2026-11-10').abonnements).toBe(0)
  })

  it('une saisie à la main ne règle qu’un seul abonnement', async () => {
    const { abonnementsAVenir } = await import('./calculs')
    const d = base({
      abonnements: [abo('a1', { jour: 5 }), abo('a2', { jour: 6 })],
      mouvements: [mvt({ type: 'depense', montant: 1099, date: '2026-11-05', compteId: 'courant', categorieId: 'abo' })],
    })
    expect(abonnementsAVenir(d, '2026-11-10').map((a) => a.id)).toEqual(['a2'])
    expect(dejaSaisi(abo('a1'), '2026-11', d)).toBe(true)
  })

  it('échéance oubliée depuis deux mois : encore redemandée', async () => {
    const { abonnementsAVerifier } = await import('./calculs')
    const d = base({ abonnements: [abo('a1', { jour: 5 })] })
    expect(abonnementsAVerifier(d, '2026-12-10').map((x) => x.mois)).toEqual(['2026-10', '2026-11', '2026-12'])
  })

  it('dividende noté en revenu sur le PEA : un gain, pas de l’argent versé', () => {
    const pea = comptes[2]
    expect(verseAu(pea, [mvt({ type: 'revenu', montant: 10000, date: '2026-11-03', compteId: 'pea', categorieId: 'salaire' })], '2026-11-30')).toBe(200000)
  })

  it('premier mois suivi sans revenu : pas dans la moyenne des revenus', () => {
    const d = base({
      comptes: comptes.map((c) => ({ ...c, dateDepart: '2026-10-01' })),
      mouvements: [mvt({ type: 'revenu', montant: 150000, date: '2026-11-10', compteId: 'courant', categorieId: 'salaire' })],
    })
    expect(moyennesMensuelles(d, '2026-12-05')).toMatchObject({ mois: 1, revenus: 150000 })
  })

  it('calculateur : les trois postes tombent pile sur le revenu', () => {
    for (const revenu of [100500, 133300]) {
      const r = regle503020(revenu)
      expect(r.besoins + r.loisirs + r.epargne).toBe(revenu)
    }
  })
})

describe('idées de l’audit du 14/12/2026', () => {
  const base: Donnees = {
    comptes: [compte('courant', 'courant', 100000), { ...compte('livret', 'epargne', 300000) }, { ...compte('voyage', 'epargne', 200000), projet: true }, compte('pea', 'investissement', 100000)],
    categories, plafonds: [], releves: [], mouvements: [],
  }
  it('épargne de précaution : sans les livrets pour un projet ; ce qu’il manque pour 3 mois', async () => {
    const { epargnePrecaution, manquePourPrecaution } = await import('./calculs')
    expect(epargnePrecaution(base, '2026-11-15')).toBe(300000)
    expect(manquePourPrecaution(300000, 150000)).toBe(150000)
    expect(manquePourPrecaution(500000, 150000)).toBe(0)
    expect(manquePourPrecaution(300000, 133333)).toBe(100000)
  })
  it('bilan : ton épargne du mois à part de la Bourse', () => {
    const d: Donnees = {
      ...base,
      mouvements: [
        mvt({ type: 'revenu', montant: 150000, date: '2026-11-28', compteId: 'courant', categorieId: 'salaire' }),
        mvt({ type: 'depense', montant: 40000, date: '2026-11-10', compteId: 'courant', categorieId: 'courses' }),
      ],
      releves: [{ id: 'r1', compteId: 'pea', date: '2026-11-30', valeur: 90000 }],
    }
    const b = bilanMois(d, '2026-11')
    // Salaire du 28 : compté pour décembre dans les revenus, mais bien arrivé en novembre sur le compte
    expect(b.flux).toBe(110000)
    expect(b.patrimoineFin - b.patrimoineDebut!).toBe(110000 - 10000)
  })
})
