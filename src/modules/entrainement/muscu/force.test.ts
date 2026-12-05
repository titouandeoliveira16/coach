import { describe, expect, it } from 'vitest'
import type { Role } from '../../../metrics/programme'
import { apresSeance, chargeProposee, echauffementDe, evolutionExo, dureeForce, etapesDe, EXOS, exosDe, forceEstimee, jambesLourdes, joursMuscu, planForce, preventionDe, progression, repsVisees, semainesApprentissage, type FaiteExo } from './force'
import { bilansMuscu, blocsMuscu, valeurFois } from './suivi'

const squat = EXOS.salle.find((e) => e.id === 'squat')!
const curlSol = EXOS.maison.find((e) => e.id === 'curlsol')!

describe('muscu du cycliste (13/11/2026)', () => {
  it('périodes : apprentissage 2 semaines, force lourde 10 → 6 → 5, entretien 1 fois, allégée 2 séries, repos après la course', () => {
    const p = (semainesFaites: number, phase = 'base' as const, allegee = false) => planForce({ semainesFaites, phase, allegee, seancesVoulues: 2 })
    expect(p(0)).toMatchObject({ periode: 'apprentissage', series: 2, reps: 12, legere: true, seances: 2 })
    expect(p(2)).toMatchObject({ periode: 'lourd', semaine: 1, series: 3, reps: 10 })
    expect(p(6)).toMatchObject({ periode: 'lourd', reps: 6 })
    expect(p(10)).toMatchObject({ periode: 'lourd', reps: 5 })
    // Entretien : 2 séries à la même charge (15/11/2026)
    expect(p(14)).toMatchObject({ periode: 'entretien', seances: 1, series: 2 })
    expect(p(6, 'base', true).series).toBe(2)
    expect(p(6, 'fin-prepa' as never).periode).toBe('entretien')
    expect(p(8, 'affutage' as never)).toMatchObject({ periode: 'affutage', series: 2, seances: 1 })
    // Semaine d'après la course : 1 séance d'entretien (3 jours après au plus tôt, joursMuscu) ; rien en apprentissage
    expect(p(8, 'recuperation' as never)).toMatchObject({ periode: 'entretien', seances: 1, series: 2 })
    expect(p(1, 'recuperation' as never).seances).toBe(0)
    // Jamais fait de squat : 4 semaines d'apprentissage
    expect(planForce({ semainesFaites: 3, phase: 'base', allegee: false, seancesVoulues: 2, apprentissage: semainesApprentissage('jamais') }).periode).toBe('apprentissage')
  })
  it('arrêt : jusqu’à 3 semaines même charge, 4 à 8 semaines −10 % et 2 séries, au-delà −20 % et 2 semaines légères', () => {
    const p = (semainesSans: number, repriseEnCours = false) => planForce({ semainesFaites: 6, semainesSans, repriseEnCours, phase: 'base', allegee: false, seancesVoulues: 1 })
    expect(p(3)).toMatchObject({ periode: 'lourd', series: 3 })
    expect(p(3).facteur).toBeUndefined()
    expect(p(5)).toMatchObject({ periode: 'lourd', series: 2, facteur: 0.9 })
    expect(p(10)).toMatchObject({ periode: 'reprise', series: 2, legere: true, facteur: 0.8, longue: true })
    expect(p(0, true)).toMatchObject({ periode: 'reprise', series: 3, legere: true })
    expect(p(0)).toMatchObject({ periode: 'lourd' })
    expect(chargeProposee(squat, { charge: 60, repsRef: 6 }, 6, 0.9)).toBe(50)
  })
  it('jours : sans vélo, jamais la veille d’une séance clé ni dans les 4 jours avant une course, 2 jours d’écart', () => {
    const roles: Role[] = ['libre', 'velo-dur', 'libre', 'velo-z2', 'libre', 'velo-z2', 'velo-long']
    const dates = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']
    // Lundi = veille du mardi dur : exclu ; mercredi et vendredi possibles
    expect(joursMuscu({ roles, dates, n: 1, cles: ['2027-01-05', '2027-01-10'], durs: ['2027-01-05'], courses: [] })).toEqual([{ date: '2027-01-06', soir: false }])
    expect(joursMuscu({ roles, dates, n: 2, cles: ['2027-01-05', '2027-01-10'], durs: ['2027-01-05'], courses: [] }).map((j) => j.date)).toEqual(['2027-01-06', '2027-01-08'])
    // Course le samedi : rien à partir du mardi ; plus de jour sans vélo → pas de séance (le jour dur est aussi trop près)
    expect(joursMuscu({ roles, dates, n: 1, cles: ['2027-01-05', '2027-01-09'], durs: ['2027-01-05'], courses: ['2027-01-09'] })).toEqual([])
    // Course le dimanche d'avant : rien avant le mercredi (3 jours après)
    expect(joursMuscu({ roles, dates, n: 1, cles: ['2027-01-10'], durs: [], courses: ['2027-01-03'] }).map((j) => j.date)).toEqual(['2027-01-06'])
    // Aucun jour libre : le soir de la séance dure
    const plein: Role[] = ['velo-z2', 'velo-dur', 'velo-z2', 'velo-z2', 'velo-z2', 'velo-z2', 'velo-long']
    expect(joursMuscu({ roles: plein, dates, n: 1, cles: ['2027-01-05', '2027-01-10'], durs: ['2027-01-05'], courses: [] })).toEqual([{ date: '2027-01-05', soir: true }])
  })
  it('surcharge progressive : +5 kg réussi, même charge raté, −5 % après 2 ratés, +1 répétition au poids du corps', () => {
    expect(apresSeance(squat, { charge: 60 }, { charge: 60, reps: [10, 10, 10], cible: 10, series: 3 })).toMatchObject({ charge: 65, echecs: 0 })
    const rate = apresSeance(squat, { charge: 60 }, { charge: 60, reps: [10, 9, 8], cible: 10, series: 3 })
    expect(rate).toMatchObject({ charge: 60, echecs: 1 })
    expect(apresSeance(squat, rate, { charge: 60, reps: [10, 8, 8], cible: 10, series: 3 })).toMatchObject({ charge: 55, echecs: 0 })
    expect(apresSeance(curlSol, { repsEnPlus: 2 }, { reps: [14, 14, 14], cible: 14, series: 3 }).repsEnPlus).toBe(3)
    // Apprentissage : la charge trouvée est retenue sans hausse
    expect(apresSeance(squat, undefined, { charge: 40, reps: [12, 12], cible: 12, series: 2, legere: true })).toMatchObject({ charge: 40, repsRef: 12 })
  })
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

describe('audit du 18/11/2026', () => {
  const roles: Role[] = ['renfo', 'velo-dur', 'renfo', 'velo-z2', 'libre', 'velo-long', 'libre']
  const dates = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
  it('ne propose jamais un jour passé ni un jour qui a déjà sa muscu', () => {
    const j = joursMuscu({ roles, dates, n: 1, cles: ['2026-11-17', '2026-11-21'], durs: ['2026-11-17'], courses: [], avant: '2026-11-18', deja: ['2026-11-16'] })
    expect(j.every((x) => x.date >= '2026-11-18' && x.date !== '2026-11-16')).toBe(true)
    expect(j.every((x) => Math.abs(Date.parse(x.date) - Date.parse('2026-11-16')) >= 2 * 86_400_000)).toBe(true)
  })
  it('−5 % après deux échecs baisse vraiment la charge, même sous 50 kg', () => {
    const exo = EXOS.salle.find((e) => e.pas === 5 && !e.sansCharge)!
    const r = apresSeance(exo, { charge: 45, echecs: 1 }, { charge: 45, reps: [6, 5, 4], cible: 6, series: 3 })
    expect(r.charge).toBe(40)
  })
})

describe('échauffement et évolution (5/12/2026)', () => {
  const squat = EXOS.salle.find((e) => e.id === 'squat')!
  it('montée en charge sur le 1er exercice, une série d’approche ensuite', () => {
    expect(echauffementDe(squat, 60, true)).toEqual([{ reps: 8, kg: 30 }, { reps: 4, kg: 40 }, { reps: 2, kg: 50 }])
    expect(echauffementDe(squat, 60, false)).toEqual([{ reps: 5, kg: 35 }, { reps: 3, kg: 50 }])
    expect(echauffementDe(squat, undefined, true)).toEqual([])
  })
  it('évolution : force estimée de la meilleure série, ou répétitions au poids du corps', () => {
    expect(evolutionExo({ charge: 63, reps: [10, 10, 10] }, { charge: 60, reps: [10, 10, 10] })).toBe(5)
    expect(evolutionExo({ charge: 60, reps: [10, 10, 9] }, { charge: 60, reps: [10, 10, 10] })).toBe(0)
    expect(evolutionExo({ reps: [11, 11] }, { reps: [10, 10] }, true)).toBe(10)
    expect(evolutionExo({ charge: 60, reps: [10] }, undefined)).toBeUndefined()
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
