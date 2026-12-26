// Saison fixe (2/12/2026) : la saison écrite à la main remplace le moteur pour ce compte ; le feu adapte le jour même.
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { adapterDuJour, raccourcirFixe } from '../plan/adaptation'
import type { SeancePrevue } from '../types'
import { controlerSeance } from '../../../metrics/controle'
import { deplier, type Etape } from '../../../metrics/programme'
import { CLE_SAISON_FIXE, appliquerSaisonFixe, etapesDe, muscuDe, normaliserSaison, prevuesDeLaSaison, verifierSaisonFixe, sv1DeLaSaison, zonesAvecSv1, type JourFixe, type SaisonFixe } from './saisonFixe'

// Saison d'exemple (valeurs fictives, CP de référence 200 W)
const z2: JourFixe = { t: 'z2', titre: 'Endurance Z2', min: 60, kj: 470, det: ['Z2'], seg: [[5, 120], [9, 130], [1, 100], [9, 130], [1, 100], [9, 130], [1, 100], [9, 130], [1, 100], [9, 130], [1, 100], [2, 130], [3, 120]] }
const seuil: JourFixe = {
  t: 'dur', titre: 'Seuil · 3 × 10′', min: 60, kj: 600, det: ['3 × 10′'],
  seg: [[5, 125], [2, 200], [1, 110], [2, 200], [1, 110], [2, 200], [1, 110], [5, 130], [10, 195], [3, 100], [10, 195], [3, 100], [10, 195], [0, 130], [5, 110]],
}
const repos: JourFixe = { t: 'repos', titre: 'Repos', det: [], seg: [] }
const muscu: JourFixe = { t: 'muscu', titre: 'Muscu · entretien', min: 40, det: ['Squat 2 × 4'], seg: [] }
const SAISON: SaisonFixe = { version: 1, cpRef: 200, semaines: [{ lundi: '2026-12-07', bloc: 'base', type: 'chargee', jours: [z2, seuil, z2, repos, z2, muscu, z2] }] }

describe('saison fixe', () => {
  afterEach(() => { vi.useRealTimers() })

  it('séances prévues : une par jour d’entraînement, watts recalés sur la CP actuelle', () => {
    const p = prevuesDeLaSaison(SAISON, 220)
    expect(p.map((x) => x.id)).toEqual(['auto-2026-12-07-velo', 'auto-2026-12-08-velo', 'auto-2026-12-09-velo', 'auto-2026-12-11-velo', 'auto-2026-12-12-muscu', 'auto-2026-12-13-velo'])
    const mardi = p[1]
    expect(mardi.velo?.famille).toBe('seuil')
    expect(mardi.intensite).toBe('haute')
    // +10 % de CP : 195 W → 215 W (arrondi à 5 W)
    expect(deplier(mardi.velo!.etapes!).find((e) => e.libelle === 'Seuil')?.w).toBe(215)
    // Boucles : échauffement 3 × (2′ + 1′) et 3 × (10′ + 3′) sans la dernière récup, sur une ligne chacune
    expect(mardi.velo!.etapes!.filter((e) => e.repetition).map((e) => e.libelle)).toEqual(['3 × (2′ à 220 W + 1′ à 120 W)', '3 × (10′ à 215 W + 3′ à 110 W)'])
    expect(p[0].velo?.cibleW).toBe(145)
    expect(p[4].sport).toBe('renfo')
  })

  it('muscu : exercices, séries et répétitions lus dans la saison, la semaine légère reprend les mêmes', () => {
    const lourde = muscuDe({ t: 'muscu', titre: 'Muscu · force lourde', min: 40, seg: [], det: ['Squat barre 4 × 5', 'Fentes bulgares 3 × 6 par jambe', 'Mollets 3 × 10, gainage', '1-2 répétitions en réserve ; +2,5 kg quand tout passe'] })
    expect(lourde.liste).toEqual([{ id: 'squat', series: 4, reps: 5 }, { id: 'bulgare', series: 3, reps: 6 }, { id: 'mollets1', series: 3, reps: 10 }, { id: 'planche', series: 3, reps: 40 }])
    expect(lourde.extras).toBeUndefined()
    // « Mollets, gainage » sans dose : suivis quand même (5/12/2026)
    const appr = muscuDe({ t: 'muscu', titre: 'Muscu · apprentissage', min: 40, seg: [], det: ['Squat barre 3 × 8 léger', 'Mollets, gainage'] })
    expect(appr.liste).toEqual([{ id: 'squat', series: 3, reps: 8 }, { id: 'mollets1', series: 3, reps: 10 }, { id: 'planche', series: 3, reps: 40 }])
    expect(lourde.consigne).toMatch(/réserve/)
    const legere = muscuDe({ t: 'muscu', titre: 'Muscu · légère', min: 40, seg: [], det: ['Mêmes exercices, 2 séries, loin de l’échec'] }, lourde)
    expect(legere.liste?.map((x) => x.series)).toEqual([2, 2, 2, 2])
    expect(legere.legere).toBe(true)
    // Z2 suivie de la muscu : la muscu a sa propre séance
    const avec = muscuDe({ t: 'z2', titre: 'Endurance Z2 + muscu entretien (après la Z2)', min: 55, seg: [], det: ['Z2', 'Puis muscu entretien : squat 2 × 4, soulevé de terre roumain 2 × 5, gainage'] })
    expect(avec.periode).toBe('entretien')
    const force = muscuDe({ t: 'z2', titre: 'Endurance Z2 + muscu force (après la Z2)', min: 75, seg: [], det: ['Z2', 'Puis muscu force à la maison : squat sac à dos lesté 3 × 8-12, mollets sur une jambe 3 × 12-15, gainage'] })
    expect(force.periode).toBe('lourd')
    expect(avec.liste?.map((x) => x.id)).toEqual(['squat', 'souleve', 'planche'])
    expect(prevuesDeLaSaison(SAISON, 200)[4].muscu?.liste).toEqual([{ id: 'squat', series: 2, reps: 4 }])
  })

  it('muscu : fourchette « 6-8 », force en saison, dernière séance à charges gardées (5/12/2026)', () => {
    const l = muscuDe({ t: 'muscu', titre: 'Muscu · force lourde', min: 40, seg: [], det: ['Squat barre 5 × 5', 'Fentes bulgares haltères 3 × 6-8 par jambe', 'Mollets lestés 3 × 6-10', 'Gainage'] })
    expect(l.liste).toEqual([{ id: 'squat', series: 5, reps: 5 }, { id: 'bulgare', series: 3, reps: 6, repsMax: 8 }, { id: 'mollets1', series: 3, reps: 6, repsMax: 10 }, { id: 'planche', series: 3, reps: 40 }])
    const saison = muscuDe({ t: 'muscu', titre: 'Muscu · force en saison', min: 40, seg: [], det: ['Squat barre 3 × 5'] })
    expect(saison.periode).toBe('saison')
    const z = muscuDe({ t: 'z2', titre: 'Endurance Z2 + muscu force en saison (après la Z2)', min: 55, seg: [], det: ['Z2', 'Puis muscu force en saison : squat 3 × 5, gainage'] })
    expect(z.periode).toBe('saison')
    const der = muscuDe({ t: 'z2', titre: 'Endurance Z2 + dernière muscu (après la Z2)', min: 55, seg: [], det: ['Z2', 'Puis dernière muscu avant la course, charges gardées : squat 2 × 5'] }, z)
    expect(der).toMatchObject({ garder: true, periode: 'saison' })
    expect(der.liste).toEqual([{ id: 'squat', series: 2, reps: 5 }])
  })

  it('le fichier est contrôlé : un lundi et 7 jours par semaine', () => {
    expect(() => verifierSaisonFixe({ ...SAISON, semaines: [{ ...SAISON.semaines[0], lundi: '2026-12-08' }] })).toThrow(/lundi/)
    expect(() => verifierSaisonFixe({ ...SAISON, semaines: [{ ...SAISON.semaines[0], jours: [z2] }] })).toThrow(/7 jours/)
  })

  it('feu orange : deux tiers des efforts, mêmes watts', () => {
    const p = prevuesDeLaSaison(SAISON, 200)[1]
    const r = raccourcirFixe(p.velo!.etapes!, 200)!
    expect(r.gardes).toBe(2)
    expect(deplier(r.etapes).filter((e) => e.libelle === 'Seuil').map((e) => e.w)).toEqual([195, 195])
    expect(adapterDuJour(p, 'orange').texte).toMatch(/2 efforts sur 3/)
    // Rouge : endurance basse sur la durée prévue, rien à rattraper
    expect(adapterDuJour(p, 'rouge').texte).toMatch(/Endurance basse 60 min/)
  })

  it('le moteur ne touche plus aux semaines ; les séances faites restent, les déplacées gardent leur jour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-08T07:00:00'))
    await db.prevues.clear()
    // Séance du moteur encore à venir, une séance faite, une séance déplacée à la main
    await enregistrer(db.prevues, { id: 'auto-2026-12-10-velo', date: '2026-12-10', sport: 'velo', titre: 'Ancienne séance', intensite: 'basse', dureeMin: 45, priorite: 'normale', statut: 'prevue', origine: 'auto' })
    await enregistrer(db.prevues, { id: 'auto-2026-12-08-velo', date: '2026-12-08', sport: 'velo', titre: 'Faite', intensite: 'haute', dureeMin: 60, priorite: 'cle', statut: 'faite', origine: 'auto' })
    await enregistrer(db.prevues, { id: 'auto-2026-12-09-velo', date: '2026-12-11', sport: 'velo', titre: 'Déplacée', intensite: 'basse', dureeMin: 60, priorite: 'normale', statut: 'prevue', origine: 'auto', deplacee: true })
    await enregistrer(db.reglages, { id: CLE_SAISON_FIXE, valeur: SAISON })
    await enregistrer(db.reglages, { id: 'entrainement', valeur: { cpW: 200 } })
    expect(await appliquerSaisonFixe()).toBe(true)
    const apres = await db.prevues.toArray()
    expect(apres.find((p) => p.id === 'auto-2026-12-10-velo')).toBeUndefined()
    expect(apres.find((p) => p.id === 'auto-2026-12-08-velo')?.titre).toBe('Faite')
    // Déplacée (audit du 16/12/2026) : elle garde son jour, mais son contenu suit la saison (watts, déroulé, titre)
    const deplacee = apres.find((p) => p.id === 'auto-2026-12-09-velo')
    expect(deplacee?.date).toBe('2026-12-11')
    expect(deplacee?.deplacee).toBe(true)
    expect(deplacee?.titre).toBe('Endurance Z2')
    expect(apres.find((p) => p.id === 'auto-2026-12-13-velo')?.titre).toBe('Endurance Z2')
    const avant = JSON.stringify(await db.prevues.toArray())
    // Rien ne change si on réapplique
    await appliquerSaisonFixe()
    expect(JSON.stringify(await db.prevues.toArray())).toBe(avant)
  })
})

describe('séries complètes (3/12/2026)', () => {
  const total = (e: Etape[]) => e.reduce((t, x) => t + x.dureeSec, 0)
  it('3 × 15′ : trois séries entières, la récup prise sur la Z2 qui suit', () => {
    const plats = grouperDe([[9, 145], [1, 150], [2, 155], [15, 175], [3, 155], [15, 175], [3, 155], [15, 175], [2, 155], [5, 130]])
    const boucle = plats.find((e) => e.repetition)!
    expect(boucle.libelle).toBe('3 × (15′ à 175 W + 3′ à 155 W)')
    expect(boucle.repetition!.derniere).toBeUndefined()
    expect(total(plats)).toBe((70 + 1) * 60)
  })
  it('sprints : la boucle commence au sprint, même durée, tous les sprints gardés', () => {
    const seg: [number, number][] = [[5, 140], [9, 155], [1, 115], [0.133, 650], [4.367, 155], [0.133, 650], [4.367, 155], [1, 115], [0.133, 650], [4.367, 155], [0.133, 650], [4.367, 155], [1, 115], [0.133, 650], [4.367, 155], [0.133, 650], [4.367, 155], [1, 115], [2, 155], [3, 140]]
    const e = grouperDe(seg)
    const boucle = e.find((x) => x.repetition)!
    expect(boucle.repetition!.derniere).toBeUndefined()
    expect(boucle.repetition!.fois).toBe(3)
    expect(boucle.repetition!.etapes[0].w).toBeUndefined()
    expect(total(e)).toBe(seg.reduce((t, [m]) => t + Math.round(m * 60), 0))
  })
})

function grouperDe(seg: [number, number][]): Etape[] {
  return etapesDe({ t: 'sv1', titre: '', seg, det: [] }, 235, 235)
}

it('plages de watts sur chaque bloc (contrôle bloc par bloc, 3/12/2026)', () => {
  const e = grouperDe([[9, 145], [1, 150], [2, 155], [15, 175], [3, 155], [15, 175], [3, 155], [15, 175], [3, 155], [4, 130]])
  const boucle = e.find((x) => x.repetition)!
  expect(boucle.repetition!.etapes[0]).toMatchObject({ libelle: '1er seuil', wMin: 170, wMax: 180 })
  expect(boucle.repetition!.etapes[1]).toMatchObject({ libelle: 'Z2', wMin: 145, wMax: 165 })
  expect(e[0].wMin).toBeUndefined()
})

describe('blocs montrés dans le contrôle (3/12/2026)', () => {
  const lignes = (t: JourFixe['t'], titre: string, seg: [number, number][], famille = 'z2') => {
    const e = etapesDe({ t, titre, seg, det: [] }, 235, 235)
    const w1Hz = deplier(e).flatMap((x) => Array.from({ length: x.dureeSec }, () => x.w ?? 700))
    return controlerSeance({ etapes: e, famille: famille as never, w1Hz, cpW: 235 })!.lignes.map((l) => l.libelle + (l.aFond ? ' (tenus)' : ''))
  }
  it('1er seuil : une ligne par bloc, sans la Z2', () => {
    expect(lignes('sv1', '1er seuil · 3 × 15′', [[9, 145], [1, 150], [2, 155], [15, 175], [3, 155], [15, 175], [3, 155], [15, 175], [3, 155], [4, 130]]))
      .toEqual(['1er seuil 1', '1er seuil 2', '1er seuil 3'])
  })
  it('sortie longue avec blocs au 1er seuil : « 1er seuil n » + « Z2 du reste » (26/12/2026)', () => {
    expect(lignes('long', 'Sortie longue + 2 × 20′ au 1er seuil', [[10, 140], [20, 155], [20, 180], [5, 155], [20, 180], [20, 155], [5, 130]], 'z2-long'))
      .toEqual(['1er seuil 1', '1er seuil 2', 'Z2 du reste'])
  })
  it('lactate shuttling : le 2′ et le 8′ de chaque série ; test : watts tenus', () => {
    expect(lignes('dur', 'Lactate shuttling · 3 × (2′ + 8′)', [[5, 145], [2, 235], [1, 130], [2, 235], [1, 130], [2, 235], [1, 130], [2, 155], [2, 260], [8, 175], [4, 130], [2, 260], [8, 175], [4, 130], [2, 260], [8, 175], [4, 130], [2, 130]], 'seuil'))
      .toEqual(['Série 1 · 2′', 'Série 1 · 8′', 'Série 2 · 2′', 'Série 2 · 8′', 'Série 3 · 2′', 'Série 3 · 8′'])
    expect(lignes('test', 'Test CP · 3′ + 12′', [[10, 145], [1, 260], [4, 110], [1, 260], [4, 110], [3, 300], [30, 105], [12, 245], [10, 110]], 'test'))
      .toEqual(['3′ à fond (tenus)', '12′ à fond (tenus)'])
  })
})

describe('watts du texte recalés sur la CP (7/12/2026)', () => {
  it('nombres suivis de W, plages comprises ; le reste ne bouge pas', async () => {
    const { recalerTexte } = await import('./saisonFixe')
    expect(recalerTexte('3 × 15′ à 175 W, FC 128-134 bpm, 60-90 g de glucides', 1.1)).toBe('3 × 15′ à 195 W, FC 128-134 bpm, 60-90 g de glucides')
    expect(recalerTexte('Grands cols au tempo, 190-205 W', 1.1)).toBe('Grands cols au tempo, 210-225 W')
    expect(recalerTexte('3 × 2′ à 235 W / 1′ souple ; 20 % du W′', 1)).toBe('3 × 2′ à 235 W / 1′ souple ; 20 % du W′')
    expect(recalerTexte('6 sprints de 8″, 4′ de Z2 entre ; 500 kJ', 1.2)).toBe('6 sprints de 8″, 4′ de Z2 entre ; 500 kJ')
  })
})

describe('limite Z2 / Z3 qui suit le 1er seuil (9/12/2026)', () => {
  const zones = [
    { nom: 'Z1', wMin: 0, wMax: 110 }, { nom: 'Z2', wMin: 110, wMax: 150 }, { nom: 'Z3', wMin: 151, wMax: 180 },
    { nom: 'Z4', wMin: 181, wMax: 210 }, { nom: 'Z5', wMin: 211, wMax: 300 }, { nom: 'Sprint', wMin: 500 },
  ]
  const jour = (t: JourFixe['t'], seg: [number, number][]): JourFixe => ({ t, titre: 'x', seg, det: [], min: 60, kj: 0, dures: 0 } as unknown as JourFixe)
  const repos = jour('repos' as JourFixe['t'], [])
  const saison = (reperes?: { sv1W: number }): SaisonFixe => ({
    version: 1, cpRef: 200, ...(reperes ? { reperes } : {}),
    semaines: [{ lundi: '2026-12-07', jours: [repos, repos, jour('sv1', [[10, 100], [20, 140], [5, 100]]), repos, repos, repos, repos] } as unknown as SaisonFixe['semaines'][number]],
  })
  it('repère écrit, sinon le bloc au 1er seuil à venir', () => {
    expect(sv1DeLaSaison(saison({ sv1W: 145 }), '2026-12-09')).toBe(145)
    expect(sv1DeLaSaison(saison(), '2026-12-09')).toBe(140)
    expect(sv1DeLaSaison(saison(), '2026-12-10')).toBeUndefined()
  })
  it('déplace seulement la limite Z2 / Z3', () => {
    const z = zonesAvecSv1(zones, 160)
    expect(z[1]).toMatchObject({ wMin: 110, wMax: 160 })
    expect(z[2]).toMatchObject({ wMin: 161, wMax: 180 })
    expect(z[3]).toBe(zones[3])
    expect(zonesAvecSv1(z, 160)).toBe(z)
    expect(zonesAvecSv1(zones, 185)).toBe(zones)
  })
  it('le repère est gardé à l’import', () => {
    const s = verifierSaisonFixe({ ...saison({ sv1W: 145 }), reperes: { sv1W: 145, autre: 1 } })
    expect(s.reperes).toEqual({ sv1W: 145 })
  })
})

describe('feu orange : chaque type de séance (10/12/2026)', () => {
  const rep = (fois: number, sous: Etape['repetition'] extends infer R ? R extends { etapes: infer S } ? S : never : never): Etape =>
    ({ debutSec: 0, dureeSec: fois * sous.reduce((t, x) => t + x.dureeSec, 0), libelle: `${fois} × (…)`, repetition: { fois, etapes: sous } })
  const base = (titre: string, famille: NonNullable<SeancePrevue['velo']>['famille'], etapes: Etape[]): SeancePrevue => ({
    id: 'x', date: '2027-01-01', sport: 'velo' as const, titre, dureeMin: Math.round(etapes.reduce((t, e) => t + e.dureeSec, 0) / 60), statut: 'prevue' as const,
    origine: 'auto' as const, intensite: 'haute' as const, priorite: 'normale' as const, velo: { famille, cpW: 200, fixe: true, etapes },
  })
  const z2 = (min: number): Etape => ({ debutSec: 0, dureeSec: min * 60, libelle: 'Z2', w: 130 })
  it('répétitions courtes : deux tiers dans chaque série, titre suivi', () => {
    const s = () => rep(11, [{ dureeSec: 30, libelle: 'Effort', w: 240 }, { dureeSec: 15, libelle: 'Souple', w: 100 }])
    const a = adapterDuJour(base('VO2 courts · 2 × 11 × 30/15', 'vo2-courts', [z2(10), s(), z2(5), s(), z2(5)]), 'orange')
    expect(a.etapes!.filter((e) => e.repetition).map((e) => e.repetition!.fois)).toEqual([8, 8])
    expect(a.titre).toBe('VO2 courts · 2 × 8 × 30/15')
  })
  it('mixte : un bloc long en moins, les répétitions restent', () => {
    const a = adapterDuJour(base('Mixte · 2 × 12′ sweet spot + 8 × 30/15', 'vo2-courts', [z2(10), rep(2, [{ dureeSec: 720, libelle: 'Sweet spot', w: 180 }, { dureeSec: 300, libelle: 'Z2', w: 130 }]), rep(8, [{ dureeSec: 30, libelle: 'Effort', w: 240 }, { dureeSec: 15, libelle: 'Souple', w: 100 }])]), 'orange')
    expect(a.etapes!.filter((e) => e.repetition).map((e) => e.repetition!.fois)).toEqual([1, 8])
    expect(a.titre).toBe('Mixte · 12′ sweet spot + 8 × 30/15')
  })
  it('sortie longue : un bloc en moins remplacé par la Z2, blocs au 1er seuil en Z2, même durée', () => {
    const p = base('Sortie longue + 2 × 20′ à 180 W', 'z2-long', [z2(60), rep(2, [{ dureeSec: 1200, libelle: 'Sweet spot', w: 180 }, { dureeSec: 300, libelle: 'Z2', w: 130 }]), z2(60)])
    const a = adapterDuJour(p, 'orange')
    expect(a.etapes!.reduce((t, e) => t + e.dureeSec, 0)).toBe(p.dureeMin * 60)
    expect(deplier(a.etapes!).filter((e) => e.w === 180)).toHaveLength(1)
    expect(a.titre).toBe('Sortie longue + 20′ à 180 W')
    const q = base('Sortie longue + 2 × 25′ au 1er seuil', 'z2-long', [z2(60), rep(2, [{ dureeSec: 1500, libelle: '1er seuil', w: 150 }, { dureeSec: 300, libelle: 'Z2', w: 130 }]), z2(30)])
    const b = adapterDuJour(q, 'orange')
    expect(b.etapes).toHaveLength(1)
    expect(b.etapes![0]).toMatchObject({ libelle: 'Z2', w: 130, dureeSec: q.dureeMin * 60 })
  })
  it('repères à fond et test : Z2 ; course : rien ne change', () => {
    const r = adapterDuJour(base('Endurance Z2 + repères à fond (10″, 30″, 1′)', 'z2', [z2(15), { debutSec: 0, dureeSec: 10, libelle: 'Sprint à fond' }, z2(5), { debutSec: 0, dureeSec: 60, libelle: 'Effort', w: 320 }, z2(10)]), 'orange')
    expect(r.etapes!.every((e) => e.libelle === 'Z2' && e.w === 130)).toBe(true)
    const t = adapterDuJour(base('Test CP · 3′ + 12′', 'test', [z2(10), { debutSec: 0, dureeSec: 180, libelle: 'Effort' }]), 'orange')
    expect(t.etapes![0]).toMatchObject({ dureeSec: 45 * 60, w: 130 })
    const c = base('Course', 'course', [z2(240)])
    expect(adapterDuJour(c, 'orange')).toMatchObject({ modifiee: false, texte: expect.stringMatching(/course maintenue/) })
    expect(adapterDuJour(c, 'rouge')).toMatchObject({ modifiee: false })
    expect(adapterDuJour(c, 'rouge', true).texte).toMatch(/pas de départ/)
  })
})

describe('normaliserSaison', () => {
  it('repères 10″ · 30″ · 1′ : les efforts courts au-dessus de 130 % de la CP passent « à fond »', () => {
    const j = { t: 'z2' as const, titre: 'Endurance Z2 + repères à fond (10″, 30″, 1′)', min: 60, kj: 0, det: [], seg: [[15, 160], [0.5, 455], [1, 385], [4, 160]] as [number, number][] }
    const autre = { ...j, titre: 'VO2max · 5 × 3′', seg: [[3, 265], [1, 385]] as [number, number][] }
    const s = normaliserSaison({ cpRef: 240, semaines: [{ lundi: '2026-12-14', bloc: 'b', type: 'chargee', jours: [j, autre, j, j, j, j, j] }] } as never)
    expect(s.semaines[0].jours[0].seg.map(([, w]) => w)).toEqual([160, 650, 650, 160])
    expect(s.semaines[0].jours[1].seg.map(([, w]) => w)).toEqual([265, 385])
  })
})
