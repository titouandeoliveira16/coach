import { describe, expect, it } from 'vitest'
import { ETAPES, JE_NE_SAIS_PAS, age, alertes, etatEtape, ficheCourte, premiereEtapeOuverte, preparerEnvoi, profilDepuis, repondue, resumeJours, type Reponses } from './questions'

const complet: Reponses = {
  prenom: 'Léo', naissance: '2007-03-02', sexe: 'Un homme', taille: 178, poids: 68,
  depuis: '2 à 5 ans', heures: '3 à 5 h', plusLongue: '1 h 30 à 2 h 30', plan: 'Non', autresSports: '', arret: 'Non',
  cp: JE_NE_SAIS_PAS, fcMax: JE_NE_SAIS_PAS, fcRepos: 52, records: '',
  capteur: 'Sur le home trainer', homeTrainer: 'Oui, avec Zwift', ceinture: 'Oui', appareils: ['Garmin'], montreNuit: 'Non, pas de montre la nuit', intervals: 'Je n’en ai pas',
  course: 'Cyclo du Jura', courseDate: '2027-06-13', courseType: 'Une cyclosportive', courseKm: 120, courseDplus: 1800, but: 'La finir', licence: 'Non', autresCourses: '', forts: ['Plat'], faibles: ['Montées'],
  jours: { min: [0, 90, 60, 90, 0, 120, 999], longue: 6 }, longueMax: '4 h', ou: 'Selon la météo', contraintes: '',
  blessure: 'Oui', blessureDetail: 'Genou droit', medical: 'Non', sommeil: '7 à 8 h', stress: 'Moyen',
  muscu: 'Un peu', muscuOu: 'Chez moi', squat: 'Non', glucides: 'Un peu', ventre: 'Jamais', regime: '', aime: '',
}

describe('questionnaire d’arrivée', () => {
  it('les questions conditionnelles ne sont posées que si besoin', () => {
    const chiffres = ETAPES[2]
    expect(etatEtape(chiffres, { cp: JE_NE_SAIS_PAS }).questions.map((q) => q.cle)).not.toContain('cpOrigine')
    expect(etatEtape(chiffres, { cp: 250 }).suivante?.cle).toBe('cpOrigine')
  })
  it('une question facultative passée compte comme répondue, une obligatoire vide non', () => {
    const [prenom] = ETAPES[0].questions
    const sports = ETAPES[1].questions.find((q) => q.cle === 'autresSports')!
    expect(repondue(sports, { autresSports: '' })).toBe(true)
    expect(repondue(prenom, { prenom: '' })).toBe(false)
  })
  it('tout rempli : plus d’étape ouverte, fiche et alertes pour l’entraîneur', () => {
    expect(premiereEtapeOuverte(complet)).toBe(ETAPES.length)
    expect(premiereEtapeOuverte({ ...complet, poids: undefined })).toBe(0)
    const q = preparerEnvoi(complet, 'Stage à Pâques', '2026-12-13T10:00:00.000Z')
    expect(q.alertes).toEqual(['Pas de montre la nuit', 'Intervals.icu à créer', 'Blessure ou douleur', 'CP à tester'])
    expect(q.etapes).toHaveLength(ETAPES.length)
    expect(q.etapes[0].lignes[1].reponse).toBe('2 mars 2007 (19 ans)')
    expect(Object.fromEntries(ficheCourte(q)).CP).toBe('Inconnue → test d’abord')
    expect(q.autre).toBe('Stage à Pâques')
    expect(JSON.stringify(q).length).toBeLessThan(20_000)
  })
  it('semaine : jours, total et sortie longue', () => {
    expect(resumeJours({ min: [0, 90, 60, 90, 0, 120, 999], longue: 6 })).toBe('5 jours · environ 9 h · longue le dimanche')
    expect(alertes({ montreNuit: 'Oui', cp: 230, cpOrigine: 'Un vrai test à fond' })).toEqual([])
  })
  it('âge à une date donnée', () => {
    expect(age('2007-12-14', '2026-12-13')).toBe(18)
    expect(age('2007-12-13', '2026-12-13')).toBe(19)
  })
})

it('profil rempli depuis le questionnaire, seulement là où il est vide', () => {
  const r = { naissance: '2000-06-15', sexe: 'Une femme', taille: 170, poids: 60, fcMax: JE_NE_SAIS_PAS }
  expect(profilDepuis(r, {})).toEqual({ naissance: '2000-06-15', sexe: 'femme', tailleCm: 170, poidsKg: 60 })
  expect(profilDepuis(r, { poidsKg: 62, naissance: '1999-01-01' })).toEqual({ sexe: 'femme', tailleCm: 170 })
  expect(profilDepuis({ ...r, naissance: new Date().toISOString().slice(0, 10) }, {}).naissance).toBeUndefined()
})
