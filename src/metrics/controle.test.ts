import { describe, expect, it } from 'vitest'
import { bilanControle, controlerSeance, controleTenu, reussite } from './controle'
import { construireIntervalles, deplier, formatDe, type Etape } from './programme'

/** Fichier simulé : la séance prévue jouée telle quelle, avec un départ décalé et un facteur sur les efforts. */
function simuler(etapes: Parameters<typeof deplier>[0], decalage: number, facteurEffort = 1) {
  const w: number[] = Array.from({ length: decalage }, () => 100)
  for (const e of deplier(etapes)) for (let t = 0; t < e.dureeSec; t++) w.push(e.wMin ? (e.w ?? 0) * facteurEffort : e.w ?? 500)
  return w
}

it('30/15 : séries tenues, même avec un départ décalé de 2 min', () => {
  const s = construireIntervalles(formatDe('30-15')!, 0, 235, 0)
  const c = controlerSeance({ etapes: s.velo.etapes!, famille: 'vo2-courts', w1Hz: simuler(s.velo.etapes!, 120), cpW: 235 })!
  expect(c.lignes.map((l) => l.libelle)).toEqual(['Série 1 · efforts', 'Série 2 · efforts'])
  expect(c.lignes.every((l) => l.verdict === 'ok')).toBe(true)
  expect(controleTenu(c)).toBe(true)
})

it('seuil fait trop fort : au-dessus et pas tenu ; trop faible : en dessous', () => {
  const s = construireIntervalles(formatDe('seuil-8-10')!, 0, 235, 0)
  const fort = controlerSeance({ etapes: s.velo.etapes!, famille: 'seuil', w1Hz: simuler(s.velo.etapes!, 0, 1.08), cpW: 235 })!
  expect(fort.lignes.every((l) => l.verdict === 'haut' && !l.tenu)).toBe(true)
  expect(bilanControle(fort, 'seuil')).toMatch(/au-dessus de ton seuil/)
  const faible = controlerSeance({ etapes: s.velo.etapes!, famille: 'seuil', w1Hz: simuler(s.velo.etapes!, 0, 0.9), cpW: 235 })!
  expect(faible.lignes.every((l) => l.verdict === 'bas')).toBe(true)
})

it('over-unders : passages sous et au-dessus contrôlés séparément', () => {
  const s = construireIntervalles(formatDe('over-under')!, 0, 235, 0)
  const c = controlerSeance({ etapes: s.velo.etapes!, famille: 'seuil-variable', w1Hz: simuler(s.velo.etapes!, 30), cpW: 235 })!
  expect(c.lignes.map((l) => l.libelle)).toEqual(['Bloc 1 · sous la cp', 'Bloc 1 · au-dessus', 'Bloc 2 · sous la cp', 'Bloc 2 · au-dessus'])
})


it('avec les tours de Zwift : moyennes et FC prises tour par tour', () => {
  const s = construireIntervalles(formatDe('seuil-8-10')!, 0, 235, 0)
  const plat = deplier(s.velo.etapes!)
  // Un tour libre avant la séance, puis un tour par étape ; le 2e bloc fait trop fort
  let bloc = 0
  const tours = [{ dureeSec: 300, w: 120 }, ...plat.map((e) => {
    const effort = !!e.wMin
    if (effort) bloc++
    return { dureeSec: e.dureeSec, w: effort && bloc === 2 ? 260 : e.w ?? 0, fc: effort ? 175 + bloc : 130 }
  })]
  const c = controlerSeance({ etapes: s.velo.etapes!, famille: 'seuil', w1Hz: [], cpW: 235, tours })!
  expect(c.parTours).toBe(true)
  expect(c.lignes.map((l) => l.verdict)).toEqual(['ok', 'haut', 'ok'])
  expect(c.lignes[2].fc).toBe(178)
})


describe('arrêt pendant un bloc (pause pour parler, roue libre)', () => {
  const s = construireIntervalles(formatDe('sweet-spot')!, 0, 235, 0)
  const etapes = s.velo.etapes!
  const plat = deplier(etapes)
  const bloc1 = plat.find((e) => e.libelle.startsWith('Répétition 1'))!
  // Fichier : la séance jouée à la cible, avec 60 s à 0 W au milieu du 1er bloc
  const avecArret = (minuteurEnPause: boolean) => {
    const w: number[] = []
    for (const e of plat) {
      for (let t = 0; t < e.dureeSec; t++) {
        if (e === bloc1 && t === 420) for (let p = 0; p < 60; p++) w.push(0)
        if (e === bloc1 && !minuteurEnPause && t >= 420 && t < 480) continue
        w.push(e.w ?? 0)
      }
    }
    return w
  }

  it('minuteur arrêté pendant la pause : le reste de la séance est décalé, la minute est exclue', () => {
    const c = controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: avecArret(true), cpW: 235 })!
    expect(c.lignes.map((l) => l.verdict)).toEqual(['ok', 'ok'])
    expect(c.lignes[0].w).toBe(bloc1.w)
    expect(c.arretSec).toBe(60)
  })

  it('minuteur qui continue : la minute à 0 W est exclue de la moyenne du bloc', () => {
    const c = controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: avecArret(false), cpW: 235 })!
    expect(c.lignes.map((l) => l.verdict)).toEqual(['ok', 'ok'])
    expect(c.lignes[0].w).toBe(bloc1.w)
  })

  it('tours allongés par l’arrêt : reconnus, moyenne du tour telle quelle (comme sur la montre)', () => {
    const w = avecArret(true)
    let h = 0
    const tours = plat.map((e) => {
      const d = e.dureeSec + (e === bloc1 ? 60 : 0)
      const t = { dureeSec: d, w: moyenne(w.slice(h, h + d)) }
      h += d
      return t
    })
    const c = controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: w, cpW: 235, tours })!
    expect(c.parTours).toBe(true)
    expect(c.lignes[0].w).toBe(Math.round(tours[plat.indexOf(bloc1)].w))
    expect(c.arretSec).toBe(60)
  })

  it('circuits de la montre (un par grand morceau) : chaque bloc prend la moyenne de son circuit', () => {
    const w = avecArret(true)
    const bloc2 = plat.find((e) => e.libelle.startsWith('Répétition 2'))!
    const i1 = plat.indexOf(bloc1)
    const i2 = plat.indexOf(bloc2)
    const duree = (a: number, b: number) => plat.slice(a, b).reduce((t, e) => t + e.dureeSec, 0)
    // Échauffement en un circuit, bloc 1 (+ 60 s de pause), récup, bloc 2, retour au calme
    const tours = [
      { dureeSec: duree(0, i1), w: 150 },
      { dureeSec: bloc1.dureeSec + 60, w: 208, fc: 156 },
      { dureeSec: duree(i1 + 1, i2), w: 120 },
      { dureeSec: bloc2.dureeSec, w: 210, fc: 165 },
      { dureeSec: duree(i2 + 1, plat.length), w: 110 },
    ]
    const c = controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: w, cpW: 235, tours })!
    expect(c.parTours).toBeUndefined()
    expect(c.blocsParTours).toBe(2)
    expect(c.lignes.map((l) => [l.w, l.fc])).toEqual([[208, 156], [210, 165]])
    // Sans le fichier : même résultat, par l'ordre et la durée des circuits
    expect(controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: [], cpW: 235, tours })!.lignes.map((l) => l.w)).toEqual([208, 210])
  })

  it('un seul grand circuit : pas de tour pour les blocs, calcul sur le fichier', () => {
    const w = avecArret(true)
    const c = controlerSeance({ etapes, famille: 'sweet-spot', w1Hz: w, cpW: 235, tours: [{ dureeSec: w.length, w: 180 }] })!
    expect(c.blocsParTours).toBeUndefined()
    expect(c.lignes[0].w).toBe(bloc1.w)
  })
})

const moyenne = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length

describe('tours de la montre (24/11/2026)', () => {
  it('un tour de récupération n’est jamais pris pour un bloc d’effort', () => {
    const etapes: Etape[] = [
      { debutSec: 0, dureeSec: 600, libelle: 'Échauffement', w: 140 },
      ...[0, 1, 2, 3].flatMap((i) => [
        { debutSec: 600 + i * 360, dureeSec: 180, libelle: `Bloc ${i + 1}`, w: 270, wMin: 260, wMax: 285 },
        { debutSec: 780 + i * 360, dureeSec: 180, libelle: 'Récup', w: 120 },
      ]),
      { debutSec: 2040, dureeSec: 300, libelle: 'Retour au calme', w: 120 },
    ]
    const w1Hz = [...Array(600).fill(140), ...[0, 1, 2, 3].flatMap(() => [...Array(180).fill(270), ...Array(180).fill(120)]), ...Array(300).fill(120)]
    const tours = [{ dureeSec: 600, w: 140 }, ...[0, 1, 2, 3].flatMap(() => [{ dureeSec: 180, w: 270 }, { dureeSec: 180, w: 120 }]), { dureeSec: 300, w: 120 }]
    // Tours d'effort mal découpés (ex. un tour par circuit qui ne colle pas) : seuls les tours de récup ont la bonne durée
    const toursDecales = [{ dureeSec: 600, w: 140 }, { dureeSec: 180, w: 270 }, ...[0, 1, 2].flatMap(() => [{ dureeSec: 180, w: 120 }, { dureeSec: 170, w: 268 }]), { dureeSec: 310, w: 120 }]
    for (const t of [tours, toursDecales]) {
      const c = controlerSeance({ etapes, famille: 'vo2-longs', w1Hz, cpW: 235, tours: t })!
      const blocs = c.lignes.filter((l) => l.libelle.startsWith('Bloc'))
      expect(blocs.every((l) => l.w >= 260)).toBe(true)
    }
  })
})


describe('test DFA + sprints (9/12/2026)', () => {
  const etapes = [
    { w: 100, libelle: 'Mise en route', debutSec: 0, dureeSec: 600 },
    { w: 115, libelle: 'Souple', debutSec: 600, dureeSec: 60 },
    { w: 155, libelle: '2 × sprints', debutSec: 660, dureeSec: 360, repetition: { fois: 2, etapes: [
      { libelle: 'Sprint à fond', controle: 'Sprints', dureeSec: 8 },
      { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', dureeSec: 172 },
    ] } },
    { w: 140, libelle: 'Retour au calme', debutSec: 1020, dureeSec: 120 },
  ]
  // Fichier : sprints faits 20 s plus tard que prévu, Z2 à 120 W (cuit après le test)
  const w1Hz: number[] = Array.from({ length: 1140 }, (_, t) => (t < 600 ? 100 : t < 680 ? 115 : t < 1020 ? 120 : 140))
  // Sprints faits 2 min plus tôt que prévu (palier sauté), à 622 et 782 W
  for (const [s, w] of [[560, 622], [740, 782]]) for (let t = s; t < s + 8; t++) w1Hz[t] = w
  it('chaque sprint est lu à ses watts, même décalé de 2 min', () => {
    const c = controlerSeance({ etapes, famille: 'z2', w1Hz, cpW: 235, titre: 'Test DFA-α1 + Z2 + 2 sprints' })!
    const sprint = c.lignes.find((l) => l.libelle === 'Sprints')!
    expect(sprint.valeurs).toEqual([622, 782])
    expect(sprint.w).toBe(702)
  })
  it("pas de ligne Z2 jugée dans un test, mais bien dans une Z2 normale", () => {
    expect(controlerSeance({ etapes, famille: 'z2', w1Hz, cpW: 235, titre: 'Test DFA-α1 + Z2 + 2 sprints' })!.lignes.some((l) => l.libelle.startsWith('Z2'))).toBe(false)
    expect(controlerSeance({ etapes, famille: 'z2', w1Hz, cpW: 235, titre: 'Endurance Z2 + 2 sprints' })!.lignes.some((l) => l.libelle.startsWith('Z2'))).toBe(true)
  })
})

it('jusqu’à 3 W sous la plage : toléré (tenu, verdict « bas ») ; au-delà, pas tenu (9/12/2026)', () => {
  const s = construireIntervalles(formatDe('seuil-8-10')!, 0, 235, 0)
  const plat = deplier(s.velo.etapes!)
  const essai = (ecart: number) => {
    const tours = plat.map((e) => ({ dureeSec: e.dureeSec, w: e.wMin ? e.wMin - ecart : e.w ?? 0 }))
    return controlerSeance({ etapes: s.velo.etapes!, famille: 'seuil', w1Hz: [], cpW: 235, tours })!.lignes
  }
  expect(essai(2).every((l) => l.verdict === 'bas' && l.tenu)).toBe(true)
  expect(essai(5).every((l) => l.verdict === 'bas' && !l.tenu)).toBe(true)
})

it('dérive de la Z2 : seulement ses blocs, ni la mise en route ni les récupérations (11/12/2026)', () => {
  const z2: Etape = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', debutSec: 0, dureeSec: 540 }
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { w: 155, libelle: '3 × (9′ + 1′)', debutSec: 300, dureeSec: 1800, repetition: { fois: 3, etapes: [z2, { w: 115, libelle: 'Souple', dureeSec: 60 }] } },
    { ...z2, debutSec: 2100, dureeSec: 420 },
    { w: 140, libelle: 'Retour au calme', debutSec: 2520, dureeSec: 180 },
  ]
  const w = simuler(etapes, 0)
  // Cœur qui monte pendant la mise en route puis stable à 130 sur les blocs, plus bas pendant les récupérations
  const fc = w.map((x, t) => (t < 300 ? 100 + t / 10 : x < 150 ? 120 : 130))
  const c = controlerSeance({ etapes, famille: 'z2', w1Hz: w, fc1Hz: fc, cpW: 235 })!
  expect(c.deriveZ2).toBe(0)
  expect(c.lignes[0]).toMatchObject({ libelle: 'Z2', w: 155, fc: 130 })
})

it('dérive de la Z2 : sans les Z2 courtes entre les sprints, où le cœur reste monté (12/12/2026)', () => {
  const z2: Etape = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', debutSec: 0, dureeSec: 540 }
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { ...z2, debutSec: 300, dureeSec: 540 },
    { w: 115, libelle: 'Souple', debutSec: 840, dureeSec: 60 },
    { ...z2, debutSec: 900, dureeSec: 360 },
    { w: 155, libelle: '4 × (8″ à fond + 2′52)', debutSec: 1260, dureeSec: 720, repetition: { fois: 4, etapes: [{ libelle: 'Sprint à fond', controle: 'Sprints', debutSec: 0, dureeSec: 8 }, { ...z2, dureeSec: 172 }] } },
    { ...z2, debutSec: 1980, dureeSec: 540 },
    { w: 140, libelle: 'Retour au calme', debutSec: 2520, dureeSec: 180 },
  ]
  const w = simuler(etapes, 0)
  // Cœur stable à 130 sur les vrais blocs, 150 pendant la Z2 entre les sprints
  const fc = w.map((_, t) => (t >= 1260 && t < 1980 ? 150 : 130))
  const c = controlerSeance({ etapes, famille: 'z2', w1Hz: w, fc1Hz: fc, cpW: 235 })!
  // Avec des sprints, pas de dérive du tout (12/12/2026)
  expect(c.deriveZ2).toBeUndefined()
  expect(reussite(c)).toBe(100)
})

it('pourcentage de réussite : blocs pesés par leur durée, sous la plage en proportion, séance coupée (12/12/2026)', () => {
  const s = construireIntervalles(formatDe('30-15')!, 0, 235, 0)
  const etapes = s.velo.etapes!
  const tenue = controlerSeance({ etapes, famille: 'vo2-courts', w1Hz: simuler(etapes, 0), cpW: 235 })!
  expect(reussite(tenue)).toBe(100)
  const faible = controlerSeance({ etapes, famille: 'vo2-courts', w1Hz: simuler(etapes, 0, 0.85), cpW: 235 })!
  const r = reussite(faible)!
  expect(r).toBeGreaterThan(80)
  expect(r).toBeLessThan(95)
  // Séance arrêtée à la moitié : la 2e série ne compte pas
  const w = simuler(etapes, 0)
  const coupee = controlerSeance({ etapes, famille: 'vo2-courts', w1Hz: w.slice(0, Math.round(w.length * 0.55)), cpW: 235 })!
  expect(reussite(coupee)!).toBeLessThan(70)
})

describe('pourcentage de réussite : audit du 15/12/2026', () => {
  const z2: Etape = { w: 160, wMin: 150, wMax: 170, libelle: 'Z2', controle: 'Z2', debutSec: 0, dureeSec: 540 }
  const repetee: Etape[] = [
    { w: 145, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { w: 160, libelle: '3 × (9′ + 1′)', debutSec: 300, dureeSec: 1800, repetition: { fois: 3, etapes: [z2, { w: 120, libelle: 'Souple', dureeSec: 60 }] } },
    { ...z2, debutSec: 2100, dureeSec: 120 },
    { w: 145, libelle: 'Retour au calme', debutSec: 2220, dureeSec: 180 },
  ]

  it('séance répétitive un peu sous la plage : pas recalée une répétition plus tard (tout le temps compte)', () => {
    const c = controlerSeance({ etapes: repetee, famille: 'z2', w1Hz: simuler(repetee, 0, 0.9), cpW: 240 })!
    expect(c.lignes[0].faitSec).toBe(c.lignes[0].prevuSec)
    expect(reussite(c)).toBe(96)
  })

  it('Z2 roulée en libre, sans les 1′ souples : 100 % (pas de décalage au hasard)', () => {
    const w = Array.from({ length: 2400 }, (_, t) => 158 + ((t * 7919) % 11) - 5)
    expect(reussite(controlerSeance({ etapes: repetee, famille: 'z2', w1Hz: w, cpW: 240 })!)).toBe(100)
  })

  it('sprints oubliés : ils ne comptent plus comme faits', () => {
    const etapes: Etape[] = [
      { ...z2, debutSec: 0, dureeSec: 600 },
      { w: 160, libelle: '4 × (8″ + 2′)', debutSec: 600, dureeSec: 512, repetition: { fois: 4, etapes: [{ libelle: 'Sprint', controle: 'Sprints', debutSec: 0, dureeSec: 8 }, { ...z2, dureeSec: 120 }] } },
    ]
    const avec = controlerSeance({ etapes, famille: 'z2', w1Hz: simuler(etapes, 0), cpW: 240 })!
    expect(reussite(avec)).toBe(100)
    const sans = controlerSeance({ etapes, famille: 'z2', w1Hz: Array.from({ length: 1112 }, () => 160), cpW: 240 })!
    expect(avec.lignes.find((l) => l.aFond)!.faitSec).toBeGreaterThan(0)
    expect(sans.lignes.find((l) => l.aFond)!.faitSec).toBe(0)
    expect(reussite(sans)!).toBeLessThan(100)
  })
})

describe('test CP : meilleur effort de la durée du bloc (20/12/2026)', () => {
  const etapes: Etape[] = [
    { w: 150, wMin: 140, wMax: 170, libelle: 'Échauffement', debutSec: 0, dureeSec: 600 },
    { libelle: '3′ à fond', controle: '3′ à fond', debutSec: 600, dureeSec: 180 },
    { w: 120, libelle: 'Récup', debutSec: 780, dureeSec: 600 },
    { libelle: '12′ à fond', controle: '12′ à fond', debutSec: 1380, dureeSec: 720 },
    { w: 120, libelle: 'Retour au calme', debutSec: 2100, dureeSec: 600 },
  ]
  it('efforts partis en retard : on lit quand même 340 W et 288 W', () => {
    // 3′ parti 25 s en retard, 12′ parti 70 s en retard (l'appui sur « lap » ou le minuteur décalé)
    const w = Array.from({ length: 2700 }, (_, t) => (t >= 625 && t < 805 ? 340 : t >= 1450 && t < 2170 ? 288 : 130))
    const c = controlerSeance({ etapes, famille: 'test', w1Hz: w, cpW: 260, titre: 'Test CP · 3′ + 12′' })!
    expect(c.lignes.find((l) => l.libelle === '3′ à fond')!.w).toBe(340)
    expect(c.lignes.find((l) => l.libelle === '12′ à fond')!.w).toBe(288)
    expect(c.lignes.every((l) => l.faitSec === l.prevuSec)).toBe(true)
  })
  it('un effort plus fort ailleurs dans la sortie ne remplace jamais le bloc du test', () => {
    const w = Array.from({ length: 2700 }, (_, t) => (t >= 600 && t < 780 ? 340 : t >= 1380 && t < 2100 ? 288 : t >= 2400 && t < 2580 ? 420 : 130))
    const c = controlerSeance({ etapes, famille: 'test', w1Hz: w, cpW: 260, titre: 'Test CP · 3′ + 12′' })!
    expect(c.lignes.find((l) => l.libelle === '3′ à fond')!.w).toBe(340)
  })
})

describe('repères à fond (21/12/2026 : 10″ fait à 979 W lu à 590 W)', () => {
  const z2 = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2' }
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { ...z2, debutSec: 300, dureeSec: 840 },
    { libelle: 'Sprint à fond', controle: '10″ à fond', debutSec: 1140, dureeSec: 10 },
    { ...z2, debutSec: 1150, dureeSec: 290 },
    { libelle: 'Sprint à fond', controle: '30″ à fond', debutSec: 1440, dureeSec: 30 },
    { ...z2, debutSec: 1470, dureeSec: 270 },
    { libelle: 'Sprint à fond', controle: '1′ à fond', debutSec: 1740, dureeSec: 60 },
    { ...z2, debutSec: 1800, dureeSec: 420 },
    { w: 140, libelle: 'Retour au calme', debutSec: 2220, dureeSec: 180 },
  ]
  // Efforts faits 6 min plus tard que prévu, avec une relance à 590 W près de l'heure prévue du 10″
  const fichier = () => {
    const w = Array.from({ length: 2600 }, () => 155)
    for (let t = 1135; t < 1145; t++) w[t] = 590
    for (let t = 1500; t < 1510; t++) w[t] = 979
    for (let t = 1810; t < 1840; t++) w[t] = 576
    for (let t = 2110; t < 2170; t++) w[t] = 460
    return w
  }
  const watts = (c: ReturnType<typeof controlerSeance>, nom: string) => c!.lignes.find((l) => l.libelle === nom)!.w

  it('chaque effort est retrouvé dans toute la séance, sans reprendre celui d’un autre', () => {
    const c = controlerSeance({ etapes, famille: 'z2', w1Hz: fichier(), cpW: 235 })
    expect(watts(c, '10″ à fond')).toBe(979)
    expect(watts(c, '30″ à fond')).toBe(576)
    expect(watts(c, '1′ à fond')).toBe(460)
  })

  it('les tours (Zwift, ou les circuits du compteur) font foi, même plus bas que le fichier', () => {
    const w = fichier()
    for (let t = 1500; t < 1510; t++) w[t] = 771
    for (let t = 1810; t < 1840; t++) w[t] = 600
    const tours = [{ dureeSec: 1500, w: 155 }, { dureeSec: 10, w: 979 }, { dureeSec: 300, w: 155 }, { dureeSec: 30, w: 576 }, { dureeSec: 270, w: 150 }, { dureeSec: 60, w: 460 }, { dureeSec: 400, w: 150 }]
    const c = controlerSeance({ etapes, famille: 'z2', w1Hz: w, cpW: 235, tours })
    expect(watts(c, '10″ à fond')).toBe(979)
    expect(watts(c, '30″ à fond')).toBe(576)
    expect(watts(c, '1′ à fond')).toBe(460)
  })

})

it('dérive de la Z2 : sans la Z2 juste après un bloc au 1er seuil, où le cœur redescend encore (26/12/2026)', () => {
  const z2: Etape = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', debutSec: 0, dureeSec: 600 }
  const seuil: Etape = { w: 180, wMin: 175, wMax: 185, libelle: '1er seuil', debutSec: 0, dureeSec: 1200 }
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { ...z2, debutSec: 300, dureeSec: 1800 },
    { ...seuil, debutSec: 2100 },
    { ...z2, debutSec: 3300, dureeSec: 600 },
    { ...seuil, debutSec: 3900 },
    { ...z2, debutSec: 5100, dureeSec: 600 },
  ]
  const w = simuler(etapes, 0)
  // Cœur à 130 en Z2, 150 au seuil, 145 dans les 5′ de Z2 qui suivent un bloc au seuil
  const fc = w.map((x, t) => (x > 170 ? 150 : (t >= 3300 && t < 3900) || t >= 5100 ? 145 : 130))
  const c = controlerSeance({ etapes, famille: 'z2-long', w1Hz: w, fc1Hz: fc, cpW: 235 })!
  expect(c.deriveZ2).toBe(0)
})

it('dérive de la Z2 : pas de dérive quand les arrêts dépassent 10 % des blocs de Z2 (26/12/2026)', () => {
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 300 },
    { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', debutSec: 300, dureeSec: 2400 },
    { w: 140, libelle: 'Retour au calme', debutSec: 2700, dureeSec: 300 },
  ]
  const w = simuler(etapes, 0).map((x, t) => (t >= 1200 && t < 1700 ? 0 : x))
  const fc = w.map((x, t) => (x === 0 ? 100 : t < 1200 ? 130 : 150))
  const c = controlerSeance({ etapes, famille: 'z2', w1Hz: w, fc1Hz: fc, cpW: 235 })!
  expect(c.deriveZ2).toBeUndefined()
})

it('dérive au 1er seuil : tous les blocs bout à bout, en deux moitiés, sans les 2 premières minutes de chaque bloc (30/12/2026)', () => {
  const z2: Etape = { w: 155, wMin: 145, wMax: 165, libelle: 'Z2', controle: 'Z2', debutSec: 0, dureeSec: 180 }
  const seuil: Etape = { w: 180, wMin: 175, wMax: 185, libelle: '1er seuil', debutSec: 0, dureeSec: 1200 }
  const etapes: Etape[] = [
    { w: 140, libelle: 'Mise en route', debutSec: 0, dureeSec: 600 },
    { ...seuil, debutSec: 600 }, { ...z2, debutSec: 1800 },
    { ...seuil, debutSec: 1980 }, { ...z2, debutSec: 3180 },
    { ...seuil, debutSec: 3360 },
    { w: 140, libelle: 'Retour au calme', debutSec: 4560, dureeSec: 300 },
  ]
  const w = simuler(etapes, 0)
  // Le cœur monte pendant les 2 premières minutes de chaque bloc (ignorées), puis 144 / 150 / 150 : les 3 blocs comptent
  const debut = (t: number) => [600, 1980, 3360].some((d) => t >= d && t < d + 120)
  const fc = w.map((x, t) => (x < 170 ? 130 : debut(t) ? 120 : t < 1800 ? 144 : 150))
  const c = controlerSeance({ etapes, famille: 'z2', w1Hz: w, fc1Hz: fc, cpW: 235 })!
  // 1re moitié : bloc 1 (144) et moitié du bloc 2 (150), soit 146 en moyenne ; 2de : 150 → 1 − 146 / 150 = 2,7 %
  expect(c.deriveSv1).toBe(2.7)
})
