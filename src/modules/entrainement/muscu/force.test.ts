import { describe, expect, it } from 'vitest'
import type { Role } from '../../../metrics/programme'
import { apresSeance, chargeProposee, echauffementDe, evolutionExo, dureeForce, etapesDe, EXOS, exosDe, joursMuscu, planForce, preventionDe, semainesApprentissage } from './force'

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
    expect(echauffementDe(squat, 60, false)).toEqual([{ reps: 5, kg: 35 }])
    expect(echauffementDe(squat, undefined, true)).toEqual([])
  })
  it('évolution : force estimée de la meilleure série, ou répétitions au poids du corps', () => {
    expect(evolutionExo({ charge: 63, reps: [10, 10, 10] }, { charge: 60, reps: [10, 10, 10] })).toBe(5)
    expect(evolutionExo({ charge: 60, reps: [10, 10, 9] }, { charge: 60, reps: [10, 10, 10] })).toBe(0)
    expect(evolutionExo({ reps: [11, 11] }, { reps: [10, 10] }, true)).toBe(10)
    expect(evolutionExo({ charge: 60, reps: [10] }, undefined)).toBeUndefined()
  })
})
