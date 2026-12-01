// 1/12/2026 (choix de Titouan) : deux tests CP par prépa. La migration garde les tests passés et ceux de la semaine en
// cours, et ne laisse à venir qu'un test avant la phase proche de la course (pas après une course A : elle sert de test).
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { PROGRAMME_DEFAUT } from '../reglagesEntrainement'
import { migrerTestsV8 } from './donnees'

describe('tests CP : deux par prépa (migration du 1/12/2026)', () => {
  afterEach(() => { vi.useRealTimers() })

  it('passés gardés, un seul à venir avant la phase spécifique, rien après la course A', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T07:00:00'))
    const phases = [
      { debut: '2026-11-09', type: 'base' }, { debut: '2027-01-04', type: 'seuil-tirage' }, { debut: '2027-02-01', type: 'seuil-maintien' },
      { debut: '2027-03-01', type: 'fin-prepa' }, { debut: '2027-03-22', type: 'specifique' }, { debut: '2027-04-12', type: 'affutage' },
      { debut: '2027-04-26', type: 'recuperation' }, { debut: '2027-05-03', type: 'specifique' }, { debut: '2027-05-24', type: 'affutage' },
    ]
    await enregistrer(db.reglages, { id: 'entrainement', valeur: { cpW: 260, programme: {
      ...PROGRAMME_DEFAUT, modele: 'chauvin', phases, semaineType: ['libre', 'velo-dur', 'velo-z2', 'velo-z2', 'velo-dur', 'renfo', 'velo-long'],
      testsCp: ['2026-11-15', '2026-12-27', '2027-02-21', '2027-03-23'], testsCourts: ['2027-03-23'],
    } } })
    await migrerTestsV8()
    const prog = ((await db.reglages.get('entrainement'))?.valeur as { programme: { testsCp: string[]; testsCourts: string[]; testsV8: boolean } }).programme
    // Le test passé reste ; à venir, celui déjà prévu près du début de la phase spécifique (2 semaines près) est gardé
    expect(prog.testsCp).toEqual(['2026-11-15', '2027-03-23'])
    expect(prog.testsCourts).toContain('2027-03-23')
    expect(prog.testsV8).toBe(true)
    // Une seule fois
    await enregistrer(db.reglages, { id: 'entrainement', valeur: { cpW: 260, programme: { ...prog, testsCp: [...prog.testsCp, '2027-05-01'] } } })
    await migrerTestsV8()
    expect(((await db.reglages.get('entrainement'))?.valeur as { programme: { testsCp: string[] } }).programme.testsCp).toContain('2027-05-01')
  })
})
