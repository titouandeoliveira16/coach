import { describe, expect, it } from 'vitest'
import { chargeAjustee, chargeProposee, echauffementDe, ecartExo, evolutionExo, dureeForce, etapesDe, EXOS, exosDe, forceEstimee, jambesLourdes, preventionDe, progression, repsVisees, type FaiteExo } from './force'
import { bilansMuscu, blocsMuscu, valeurFois } from './suivi'

const squat = EXOS.salle.find((e) => e.id === 'squat')!

describe('muscu du cycliste (13/11/2026)', () => {
  it('charge adaptée quand on passe de 10 à 6 répétitions (Epley), arrondie au pas', () => {
    expect(chargeProposee(squat, { charge: 60, repsRef: 10 }, 6)).toBe(65)
    expect(chargeProposee(squat, { charge: 60, repsRef: 10 }, 10)).toBe(60)
    expect(chargeProposee(squat, undefined, 10)).toBeUndefined()
  })
  it('environ 1 h en force lourde, prévention comprise ; une jambe à la fois compte plus long', () => {
    expect(dureeForce({ periode: 'lourd', semaine: 1, series: 3, reps: 6, lieu: 'salle' })).toBeLessThanOrEqual(70)
    expect(dureeForce({ periode: 'lourd', semaine: 1, series: 3, reps: 6, lieu: 'maison' })).toBeGreaterThan(dureeForce({ periode: 'lourd', semaine: 1, series: 3, reps: 6, lieu: 'salle' }))
  })
  it('4 exercices, soulevé et leg curl en alternance ; réduite sans soulevé ; genoux, sécurité, haut du corps en VTT (15/11/2026)', () => {
    const ids = (x: Parameters<typeof exosDe>[0]) => exosDe(x).map((e) => e.id)
    expect(ids({ lieu: 'salle', variante: 'souleve' })).toEqual(['squat', 'presse', 'souleve', 'mollets'])
    expect(ids({ lieu: 'salle', variante: 'curl' })).toEqual(['squat', 'presse', 'curl', 'mollets'])
    expect(ids({ lieu: 'maison', variante: 'souleve', reduite: true })).not.toContain('souleve1')
    expect(etapesDe(squat, true)[1]).toMatch(/moins bas/)
    expect(etapesDe(squat).at(-1)).toMatch(/gainant/)
    expect(preventionDe({ lieu: 'maison', vtt: true }).map((x) => x.nom)).toContain('Pompes')
  })
})


describe('échauffement et évolution (5/12/2026)', () => {
  const squat = EXOS.salle.find((e) => e.id === 'squat')!
  it('montée en charge sur le 1er exercice, une série d’approche ensuite', () => {
    expect(echauffementDe(squat, 65, true)).toEqual([{ reps: 15, kg: 20 }, { reps: 12, kg: 30 }, { reps: 10, kg: 40 }, { reps: 8, kg: 45 }])
    expect(echauffementDe(squat, 60, false)).toEqual([{ reps: 12, kg: 30 }, { reps: 8, kg: 40 }])
    expect(echauffementDe(squat, undefined, true)).toEqual([])
  })
  it('évolution : force estimée de la meilleure série, ou répétitions au poids du corps', () => {
    expect(evolutionExo({ charge: 63, reps: [10, 10, 10] }, { charge: 60, reps: [10, 10, 10] })).toBe(5)
    expect(evolutionExo({ charge: 60, reps: [10, 10, 9] }, { charge: 60, reps: [10, 10, 10] })).toBe(0)
    expect(evolutionExo({ reps: [11, 11] }, { reps: [10, 10] }, true)).toBe(10)
    expect(evolutionExo({ charge: 60, reps: [10] }, undefined)).toBeUndefined()
    // Sans estimation (27/12/2026) : la charge, sinon les répétitions
    expect(ecartExo({ charge: 13, reps: [6, 6, 6] }, { charge: 12, reps: [8, 8, 8] }, {})).toEqual({ texte: '+1 kg', signe: 1 })
    expect(ecartExo({ charge: 12, reps: [8, 8, 7] }, { charge: 12, reps: [7, 7, 7] }, {})).toEqual({ texte: '+2 répétitions', signe: 1 })
    expect(ecartExo({ charge: 12, reps: [7, 7, 7] }, { charge: 12, reps: [7, 7, 7] }, {})).toEqual({ texte: '=', signe: 0 })
    expect(ecartExo({ reps: [45, 45] }, { reps: [40, 40] }, { sansCharge: true, secondes: true })?.texte).toBe('+5 s')
    // Tom, 31/12/2026 : 2 × 50 s après 3 × 45 s, c'est un progrès
    expect(ecartExo({ reps: [50, 50] }, { reps: [45, 45, 45] }, { sansCharge: true, secondes: true })).toEqual({ texte: '+5 s', signe: 1 })
    expect(ecartExo({ charge: 12, reps: [8, 8] }, { charge: 12, reps: [8, 8, 8] }, {})).toEqual({ texte: '=', signe: 0 })
    expect(ecartExo({ charge: 12, reps: [8, 8] }, { charge: 12, reps: [7, 7, 7] }, {})).toEqual({ texte: '+1 répétition par série', signe: 1 })
  })
})

describe('progression avec la réserve et la double progression (5/12/2026)', () => {
  const barre = { ...squat, pas: 2.5 }
  const bulgare = { ...EXOS.maison.find((e) => e.id === 'bulgare')!, pas: 1 }
  const fixe = (reps: number[], reserve?: (number | null)[], autres: Partial<FaiteExo> = {}) => progression(barre, { charge: 60 }, { charge: 60, reps, reserve, cible: 5, series: 4, ...autres })
  it('répétitions fixes : la dernière série décide (3+ → 2 crans, 1-2 → 1, 0 → on garde)', () => {
    expect(fixe([5, 5, 5, 5], [3, 3, 2, 3]).etat.charge).toBe(65)
    expect(fixe([5, 5, 5, 5], [2, 1, 1, 1]).etat.charge).toBe(62.5)
    expect(fixe([5, 5, 5, 5], [1, 1, 0, 0]).etat.charge).toBe(60)
    expect(fixe([5, 5, 5, 5], [1, 1, 0, 0]).texte).toMatch(/au bout/)
    // Sans réserve notée : un cran, comme avant
    expect(fixe([5, 5, 5, 5]).etat.charge).toBe(62.5)
    // Une répétition ratée : même charge, malgré la réserve
    expect(fixe([5, 5, 5, 4], [3, 3, 3, 3]).etat).toMatchObject({ charge: 60, echecs: 1 })
  })
  it('raté 2 fois : −5 % arrondi au 2,5 kg du dessous', () => {
    expect(progression(barre, { charge: 62.5, echecs: 1 }, { charge: 62.5, reps: [5, 4], cible: 5, series: 2 }).etat.charge).toBe(57.5)
  })
  it('on garde : course proche, jambes lourdes, séance légère', () => {
    expect(fixe([5, 5, 5, 5], [3, 3, 3, 3], { garder: true }).etat.charge).toBe(60)
    expect(fixe([5, 5, 5, 5], [3, 3, 3, 3], { courbatures: true }).etat.charge).toBe(60)
    expect(fixe([5, 5, 5, 5], [3, 3, 3, 3], { legere: true }).etat.charge).toBe(60)
  })
  it('fourchette 6-8 : une répétition de plus, puis la charge et retour à 6', () => {
    const f = (cible: number, reserve: number) => progression(bulgare, { charge: 14, repsCible: cible }, { charge: 14, reps: [cible, cible, cible], reserve: [reserve, reserve, reserve], cible, series: 3, min: 6, max: 8 })
    expect(f(6, 1).etat).toMatchObject({ charge: 14, repsCible: 7, repsRef: 6 })
    expect(f(6, 3).etat.repsCible).toBe(8)
    expect(f(8, 2).etat).toMatchObject({ charge: 15, repsCible: 6 })
    expect(f(8, 2).texte).toBe('15 kg × 6 (+1)')
    // Ce qui est fait compte (27/12/2026) : 3 × 8 en réserve 2 alors que 6 était visé → plus lourd ; 3 × 6 en réserve 1 → 7
    const g = (reps: number[], reserve: number, cible = 6) => progression(bulgare, { charge: 14, repsCible: cible }, { charge: 14, reps, reserve: reps.map(() => reserve), cible, series: 3, min: 6, max: 8 }).etat
    expect(g([8, 8, 8], 2)).toMatchObject({ charge: 15, repsCible: 6 })
    expect(g([7, 7, 7], 0)).toMatchObject({ charge: 14, repsCible: 7 })
    expect(g([8, 8, 7], 1)).toMatchObject({ charge: 14, repsCible: 8 })
    expect(g([10, 10, 10], 2)).toMatchObject({ charge: 16, repsCible: 6 })
    expect(g([8, 8, 8], 0)).toMatchObject({ charge: 15 })
    expect(g([6, 6, 5], 2).echecs).toBe(1)
    const s = { reps: 6, liste: [{ id: 'bulgare', series: 3, reps: 6, repsMax: 8 }] }
    expect(repsVisees(s, 'bulgare', { repsCible: 7 })).toBe(7)
    expect(repsVisees(s, 'bulgare', { repsCible: 12 })).toBe(8)
    expect(repsVisees(s, 'bulgare', undefined)).toBe(6)
    // La charge proposée ne baisse pas quand les répétitions montent dans la fourchette (référence = bas de la fourchette)
    expect(chargeProposee(bulgare, f(6, 1).etat, 6)).toBe(14)
  })
  it('haltères : le pas suit le réglage ; la barre reste à 2,5 kg', () => {
    const l = exosDe({ lieu: 'maison', liste: [{ id: 'squat', series: 3, reps: 5 }, { id: 'bulgare', series: 3, reps: 6 }, { id: 'souleve', series: 3, reps: 6 }] }, 1)
    expect(l.map((e) => e.pas)).toEqual([2.5, 1, 2.5])
  })
  it('jambes lourdes : seulement si la note est à 1-2 après les 2 dernières muscus', () => {
    const notes: Record<string, number> = { '2026-12-06': 2, '2026-12-13': 1, '2026-12-20': 4 }
    const lendemain = (d: string) => `2026-12-${String(Number(d.slice(8)) + 1).padStart(2, '0')}`
    expect(jambesLourdes(['2026-12-05', '2026-12-12'], (d) => notes[d], lendemain)).toBe(true)
    expect(jambesLourdes(['2026-12-05', '2026-12-12', '2026-12-19'], (d) => notes[d], lendemain)).toBe(false)
    expect(jambesLourdes(['2026-12-12'], (d) => notes[d], lendemain)).toBe(false)
  })
  it('force estimée avec une charge par série', () => {
    expect(forceEstimee(60, [5, 5], [60, 65])).toBeCloseTo(65 * (1 + 5 / 30))
  })
})

describe('bilans de 6 semaines et blocs (5/12/2026)', () => {
  const h = new Map([
    ['squat', [{ date: '2026-12-05', charge: 50, reps: [8, 8, 8] }, { date: '2026-12-19', charge: 60, reps: [5, 5] }, { date: '2027-01-09', charge: 65, reps: [5, 5] }, { date: '2027-01-23', charge: 70, reps: [5, 5] }]],
  ])
  const exo = (id: string) => (id === 'squat' ? squat : undefined)
  it('périodes finies seulement, avant → après', () => {
    expect(bilansMuscu(h, exo, '2027-01-15')).toEqual([])
    const b = bilansMuscu(h, exo, '2027-01-20')
    expect(b).toHaveLength(1)
    expect(b[0]).toMatchObject({ n: 1, debut: '2026-12-05', fin: '2027-01-15', seances: 3 })
    expect(b[0].lignes[0]).toMatchObject({ avant: valeurFois(h.get('squat')![0], squat), apres: valeurFois(h.get('squat')![2], squat), dateApres: '2027-01-09' })
  })
  it('blocs qui se suivent', () => {
    expect(blocsMuscu([{ date: '2026-12-05', periode: 'apprentissage' }, { date: '2026-12-12', periode: 'apprentissage' }, { date: '2026-12-19', periode: 'lourd' }]).map((b) => [b.periode, b.n])).toEqual([['apprentissage', 2], ['lourd', 1]])
  })
})

describe('chargeAjustee (20/12/2026)', () => {
  const barre = { pas: 2.5 }
  it('répétitions manquées : −5 % sur la série suivante', () => {
    expect(chargeAjustee(barre, 60, [{ faite: true, reps: 4 }, {}, {}], 1, 5)).toEqual({ kg: 57.5, raison: '−5 % : répétitions manquées' })
  })
  it('0 en réserve isolé (pas à la 1re série) : même charge ; 2 fois de suite : on baisse', () => {
    expect(chargeAjustee(barre, 60, [{ faite: true, reserve: 2 }, { faite: true, reserve: 0 }, {}], 2, 5).kg).toBe(60)
    expect(chargeAjustee(barre, 60, [{ faite: true, reserve: 0 }, { faite: true, reserve: 0 }, {}, {}], 2, 5).kg).toBe(55)
  })
  it('3+ en réserve au début, en lourd : un pas de plus, une seule fois, jamais en léger ni sur la dernière série', () => {
    const s = [{ faite: true, reserve: 3 }, { faite: true, reserve: 3 }, {}, {}, {}]
    expect(chargeAjustee(barre, 60, s, 2, 5)).toEqual({ kg: 62.5, raison: '+2,5 kg : 3+ en réserve' })
    expect(chargeAjustee(barre, 60, s, 2, 5, true).kg).toBe(60)
    expect(chargeAjustee(barre, 60, [{ faite: true }, { faite: true, reserve: 3 }, {}], 2, 5).kg).toBe(60)
  })
  it('charge tapée : elle passe devant et sert de base ; haltères légers : pas de baisse de plus de 10 %', () => {
    expect(chargeAjustee(barre, 60, [{ kg: 65, faite: true }, {}], 1, 5).kg).toBe(65)
    expect(chargeAjustee({ pas: 2 }, 12, [{ faite: true, reps: 6 }, {}], 1, 8).kg).toBe(12)
  })
})

describe('records réels, sans estimation (27/12/2026)', async () => {
  const { recordReel } = await import('./suivi')
  const avant = [{ charge: 70, reps: [5, 5, 5] }, { charge: 60, reps: [8, 8] }]
  it('plus lourd, ou plus de répétitions à ce poids ; rien si déjà fait', () => {
    expect(recordReel({ charge: 75, reps: [5, 4] }, avant)).toEqual({ kg: 75, reps: 5, type: 'poids' })
    expect(recordReel({ charge: 70, reps: [6, 5] }, avant)).toEqual({ kg: 70, reps: 6, type: 'reps' })
    expect(recordReel({ charge: 60, reps: [8, 7] }, avant)).toBeUndefined()
    expect(recordReel({ charge: 65, reps: [5] }, avant)).toBeUndefined()
    expect(recordReel({ charge: 75, reps: [5] }, [])).toBeUndefined()
    expect(recordReel({ reps: [50] }, [{ reps: [45] }], true)?.reps).toBe(50)
  })
})

describe('tonnage (27/12/2026)', async () => {
  const { tonnage } = await import('./suivi')
  it('charge × répétitions, deux jambes à une jambe, sans le poids du corps', () => {
    expect(tonnage([{ charge: 75, charges: [70, 75], reps: [5, 5] }, { charge: 12, reps: [8, 8] }, { reps: [45] }], [{}, { unilateral: true }, { sansCharge: true }])).toBe(350 + 375 + 384)
    expect(echauffementDe({ id: 'b', nom: 'b', pas: 1 } as never, 13, false)).toEqual([{ reps: 12, kg: 7.5 }, { reps: 8, kg: 10 }])
  })
})
