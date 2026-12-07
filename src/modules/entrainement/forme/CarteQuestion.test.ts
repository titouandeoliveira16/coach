import { describe, expect, it } from 'vitest'
import { lireQuestion } from './CarteQuestion'

describe('lireQuestion', () => {
  it('lit une question complète', () => {
    expect(lireQuestion({ id: 'q1', texte: 'Tu préfères ?', choix: [{ titre: 'A' }] })?.choix).toHaveLength(1)
  })
  it('refuse une question vide ou mal formée', () => {
    expect(lireQuestion(undefined)).toBeNull()
    expect(lireQuestion({ id: 'q1', texte: 'Tu préfères ?', choix: [] })).toBeNull()
    expect(lireQuestion({ id: 'q1', choix: [{ titre: 'A' }] })).toBeNull()
  })
})
