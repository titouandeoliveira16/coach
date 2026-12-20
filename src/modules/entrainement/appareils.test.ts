import { expect, it } from 'vitest'
import { appliInterieur, avecZwift, conseilsConnexions, libelleEnvoiMontre } from './appareils'

it('appareils : boutons d’envoi et conseils de connexion selon le matériel (16/11/2026)', () => {
  expect(libelleEnvoiMontre(undefined)).toBe('Envoyer à Garmin')
  expect(libelleEnvoiMontre(['COROS', 'iGPSPORT'])).toBe('Envoyer à ma COROS')
  expect(libelleEnvoiMontre(['Polar'])).toBeUndefined()
  expect(avecZwift(['COROS'])).toBe(false)
  expect(avecZwift(['Zwift'])).toBe(true)
  // MyWhoosh (20/12/2026) : même envoi par Intervals, bouton à son nom
  expect(appliInterieur(['Garmin', 'MyWhoosh'])).toBe('MyWhoosh')
  expect(appliInterieur(['Zwift', 'MyWhoosh'])).toBe('Zwift et MyWhoosh')
  expect(appliInterieur(['Garmin'])).toBeUndefined()
  expect(appliInterieur(undefined)).toBe('Zwift')
  expect(conseilsConnexions(['Garmin', 'MyWhoosh']).join(' ')).toMatch(/MyWhoosh/)
  expect(conseilsConnexions(['Garmin', 'MyWhoosh']).join(' ')).not.toMatch(/un seul des deux/)
  const c = conseilsConnexions(['COROS', 'iGPSPORT'])
  expect(c.join(' ')).toMatch(/COROS/)
  expect(c.join(' ')).toMatch(/Compteur iGPSPORT/)
  expect(c.join(' ')).toMatch(/un seul des deux enregistre/)
  expect(conseilsConnexions(['Polar']).join(' ')).toMatch(/n’accepte pas/)
})
