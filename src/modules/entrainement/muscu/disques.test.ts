import { describe, expect, it } from 'vitest'
import { disquesParCote, DISQUES_HALTERE } from './disques'

const kg = (t: number, b = 20) => disquesParCote(t, b).disques.map((d) => d.kg)

describe('disques de chaque côté', () => {
  it('du plus lourd au plus léger', () => {
    expect(kg(77.5)).toEqual([25, 2.5, 1.25])
    expect(kg(80)).toEqual([25, 5])
    expect(kg(60)).toEqual([20])
    expect(kg(140)).toEqual([25, 25, 10])
  })
  it('barre vide, et ce qui ne tombe pas juste', () => {
    expect(kg(20)).toEqual([])
    expect(disquesParCote(21, 20).reste).toBe(0.5)
    expect(kg(40, 15)).toEqual([10, 2.5])
  })
})

describe('tonnage avec les approches cochées', () => {
  it('compte les approches en plus des séries', async () => {
    const { tonnage } = await import('./suivi')
    expect(tonnage([{ charge: 80, reps: [5, 5], approches: [{ reps: 10, kg: 40 }] }], [{}])).toBe(1200)
  })
})

describe('haltère réglable', () => {
  it('poignée de 2 kg', () => {
    const h = (t: number) => disquesParCote(t, 2, DISQUES_HALTERE).disques.map((d) => d.kg)
    expect(h(12)).toEqual([5])
    expect(h(14)).toEqual([5, 1])
    expect(h(16)).toEqual([5, 2])
  })
})
