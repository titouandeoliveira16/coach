import { describe, expect, it } from 'vitest'
import { accuse, ligneEtat, nomAutre, nonLus, parJour, titreJour, type Message } from './calculs'

const m = (id: string, de: string, cree_le: string, x: Partial<Message> = {}): Message => ({ id, coach_id: 'c', athlete_id: 'a', de, texte: id, cree_le, ...x })

describe('messages', () => {
  it('compte les messages reçus pas lus, sans ceux en cours d’envoi', () => {
    const l = [m('1', 'c', '2026-12-07T10:00:00Z'), m('2', 'c', '2026-12-07T11:00:00Z', { lu_le: '2026-12-07T12:00:00Z' }), m('3', 'a', '2026-12-07T13:00:00Z'), m('4', 'c', '2026-12-07T14:00:00Z', { envoi: 'echec' })]
    expect(nonLus(l, 'a')).toBe(1)
    expect(nonLus(l, 'c')).toBe(1)
  })

  it('range les messages par jour, du plus ancien au plus récent', () => {
    const g = parJour([m('b', 'a', '2026-12-08T09:00:00'), m('a', 'c', '2026-12-07T09:00:00'), m('c', 'a', '2026-12-08T08:00:00')])
    expect(g.map((x) => x.jour)).toEqual(['2026-12-07', '2026-12-08'])
    expect(g[1].messages.map((x) => x.id)).toEqual(['c', 'b'])
  })

  it('dit « Envoyé » puis « Lu » sous mon dernier message', () => {
    expect(accuse([m('1', 'a', '2026-12-07T09:00:00')], 'a', '2026-12-07')).toEqual({ id: '1', texte: 'Envoyé' })
    expect(accuse([m('1', 'a', '2026-12-07T09:00:00', { lu_le: '2026-12-07T18:42:00' })], 'a', '2026-12-07')?.texte).toBe('Lu à 18:42')
    expect(accuse([m('1', 'a', '2026-12-06T09:00:00', { lu_le: '2026-12-06T20:00:00' })], 'a', '2026-12-07')?.texte).toBe('Lu hier')
    expect(accuse([m('1', 'c', '2026-12-07T09:00:00')], 'a', '2026-12-07')).toBeUndefined()
  })

  it('nomme les jours et l’autre personne', () => {
    expect(titreJour('2026-12-07', '2026-12-07')).toBe('Aujourd’hui')
    expect(titreJour('2026-12-06', '2026-12-07')).toBe('Hier')
    const l = { coach_id: 'c', athlete_id: 'a', nom_coach: 'Coach', nom_athlete: 'Athlète' }
    expect(nomAutre(l, 'a')).toBe('Coach')
    expect(nomAutre(l, 'c')).toBe('Athlète')
  })

  it('résume l’état du coaché pour l’entraîneur', () => {
    expect(ligneEtat({ jour: '2026-12-07', feu: 'vert', faites: 3, prevues: 5 }, '2026-12-07')).toBe('Feu vert aujourd’hui · 3/5 séances cette semaine')
    expect(ligneEtat({ jour: '2026-12-07', faites: 0, prevues: 0 }, '2026-12-07')).toBe('Matin pas encore rempli')
    expect(ligneEtat({ jour: '2026-12-04', faites: 1, prevues: 5 }, '2026-12-07')).toBe('Appli pas ouverte depuis 3 jours')
    expect(ligneEtat(null, '2026-12-07')).toBe('Pas encore de nouvelles de son appli')
  })
})
