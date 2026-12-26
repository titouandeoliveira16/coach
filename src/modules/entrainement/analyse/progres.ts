import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { analyserVfc } from '../../../metrics/vfc'
import { poidsAu } from '../forme/pesees'
import type { ReglagesEntrainement } from '../types'
import { analyser, feuxPasses } from './donnees'
import { indiceDurabilite } from '../../../metrics/durabilite'
import { efficaciteParSemaine } from '../../../metrics/efficacite'
import { controleTenu } from '../../../metrics/controle'
import { lundiDe } from '../seances/donnees'
import type { SeancePrevue, Seance } from '../types'
import { estimerCp } from './estimerCp'
import { mesureUtile } from '../forme/donnees'
import { apresChangementMontre } from './donnees'

const somme = (x: number[]) => x.reduce((a, b) => a + b, 0)

/**
 * Séances qui comptent pour juger un progrès (audit du 16/12/2026) : sans celles marquées « réalisé différent »
 * (autre séance que prévu : ni réussite ni échec), partout où l'appli compare (CP estimée, efficacité, victoires).
 */
export async function sansRealiseDifferent<T extends { prevueId?: string }>(seances: T[]) {
  const differentes = new Set((await db.prevues.toArray()).filter((p) => p.realiseDifferent).map((p) => p.id))
  return seances.filter((s) => !(s.prevueId && differentes.has(s.prevueId)))
}

/** Seuil de l'alerte « CP en hausse » : au-delà de l'erreur d'un test de terrain (Karsten 2015 : CV 2,4-3,5 %). */
export const HAUSSE_CP = 1.04

/** Alerte de l'écran Aujourd'hui : ta CP estimée dépasse nettement ta CP de test. */
export async function alerteCp() {
  const jour = aujourdhui()
  const r = (await db.reglages.get('entrainement'))?.valeur as Partial<ReglagesEntrainement> | undefined
  if (!r?.cpW) return undefined
  const vue = (await db.reglages.get('alerte-cp'))?.valeur as { jusquau?: string } | undefined
  if (vue?.jusquau && vue.jusquau >= jour) return undefined
  const seances = await sansRealiseDifferent(await db.seances.where('date').above(decalerJour(jour, -42)).toArray())
  const estimee = estimerCp(seances, jour)
  return estimee && estimee >= r.cpW * HAUSSE_CP ? { estimee, cpW: r.cpW } : undefined
}

/** Données de l'onglet Progrès : tests, CP estimée, efficacité aérobie et petites victoires. */
export async function donneesProgres() {
  const jour = aujourdhui()
  const a = await analyser(jour)
  const { contexte: c, seances } = a
  const r = (await db.reglages.get('entrainement'))?.valeur as Partial<ReglagesEntrainement> | undefined

  // CP : tests et évolution depuis le précédent
  // Chaque test avec son poids (saisi au test, sinon la pesée la plus proche avant) et son rapport poids / puissance
  const tests = await Promise.all((r?.tests ?? []).filter((t) => t.type === 'cp').sort((x, y) => x.date.localeCompare(y.date))
    .map(async (t) => {
      const poidsKg = t.poidsKg ?? (await poidsAu(t.date))
      return { date: t.date, w: t.valeur, poidsKg, wkg: poidsKg ? t.valeur / poidsKg : undefined }
    }))

  const comparables = await sansRealiseDifferent(seances)
  const cpEstimee = estimerCp(comparables, jour)

  // Efficacité aérobie vélo : watts par battement sur les sorties faciles de 45 min et plus (capteur + ceinture).
  // Audit du 16/12/2026 : puissance normalisée (les arrêts ne la faussent pas), sans les sorties sans ceinture, et
  // home trainer comparé au home trainer (le pouls monte plus à l'intérieur, même avec un ventilateur)
  const faciles = comparables
    .filter((s) => s.sport === 'velo' && s.puissanceMoyW && s.fcMoy && !s.sansCeinture && s.dureeSec >= 2700 &&
      (s.tempsZones ? s.tempsZones[0] + s.tempsZones[1] >= 0.8 * s.dureeSec : s.fcMoy < c.bornes[1]))
    .sort((x, y) => x.date.localeCompare(y.date))
  const dedans = !!faciles.at(-1)?.zwift
  // Efficacité standardisée (26/12/2026) : la partie d'endurance de la 10e à la 70e minute, dès qu'on l'a sur assez de
  // sorties ; sinon l'ancienne (toute la sortie facile)
  const standard = comparables.filter((s) => s.sport === 'velo' && s.efficacite && !s.sansCeinture).sort((x, y) => x.date.localeCompare(y.date))
  const dedansStd = !!standard.at(-1)?.zwift
  const stdMemeLieu = standard.filter((s) => !!s.zwift === dedansStd)
  const efficacite = stdMemeLieu.length >= 4
    ? stdMemeLieu.map((s) => ({ date: s.date, valeur: s.efficacite!.ef }))
    : faciles.filter((s) => !!s.zwift === dedans).map((s) => ({ date: s.date, valeur: (s.puissanceNormW ?? s.puissanceMoyW!) / s.fcMoy! }))
  const effDedans = stdMemeLieu.length >= 4 ? dedansStd : dedans
  // Courbe des 12 dernières semaines (moyenne par semaine)
  const effSemaines = efficaciteParSemaine(stdMemeLieu.filter((s) => s.date >= decalerJour(jour, -83)).map((s) => ({ lundi: lundiDe(s.date), ef: s.efficacite!.ef })))
  // Durabilité (26/12/2026) : 12 dernières semaines
  const durabilite = indiceDurabilite(comparables.filter((s) => s.sport === 'velo' && s.date >= decalerJour(jour, -83)))
  const moy = (x: { valeur: number }[]) => (x.length ? somme(x.map((v) => v.valeur)) / x.length : undefined)
  const effRecente = moy(efficacite.slice(-4))
  const effAvant = efficacite.length >= 6 ? moy(efficacite.slice(-8, -4)) : undefined

  // Petites victoires : même type de séance comparée à la précédente
  const prevues = new Map((await db.prevues.toArray()).map((p) => [p.id, p]))
  const familleDe = (s: (typeof seances)[number]) => (s.prevueId ? prevues.get(s.prevueId)?.velo : undefined)
  const z2 = comparables
    .filter((s) => s.sport === 'velo' && s.puissanceMoyW && s.fcMoy && !s.sansCeinture && s.dureeSec >= 2700 &&
      (['z2', 'z2-long'].includes(familleDe(s)?.famille ?? '') || (!s.prevueId && s.tempsPuissance && s.tempsPuissance[1] + s.tempsPuissance[2] < 600)))
    .sort((x, y) => x.date.localeCompare(y.date))
  const derniereZ2 = z2.at(-1)
  // La précédente de durée comparable (± 30 %)
  const precedenteZ2 = derniereZ2 && [...z2.slice(0, -1)].reverse().find((s) => Math.abs(s.dureeSec - derniereZ2.dureeSec) <= 0.3 * derniereZ2.dureeSec)
  const intervalles = comparables
    .filter((s) => s.sport === 'velo' && s.blocs && familleDe(s)?.formatId)
    .sort((x, y) => x.date.localeCompare(y.date))
  const derniereInt = intervalles.at(-1)
  const precedenteInt = derniereInt && [...intervalles.slice(0, -1)].reverse().find((s) => familleDe(s)?.formatId === familleDe(derniereInt)?.formatId)
  const resumeInt = (s?: (typeof seances)[number]) => s?.blocs && {
    date: s.date, titre: s.titre, w: Math.round(somme(s.blocs.w) / s.blocs.w.length),
    fc: s.blocs.fcFin?.length ? Math.round(somme(s.blocs.fcFin) / s.blocs.fcFin.length) : undefined, rpe: s.rpe,
  }
  const resumeZ2 = (s?: (typeof seances)[number]) => s && { date: s.date, w: s.puissanceMoyW!, fc: s.fcMoy!, decouplage: s.controle?.deriveZ2 ?? s.decouplage, dureeMin: Math.round(s.dureeSec / 60) }
  // Régularité : séances prévues faites sur les 4 dernières semaines
  const passees = [...prevues.values()].filter((p) => p.date >= decalerJour(jour, -27) && p.date < jour && p.statut !== 'reportee')
  const regularite = passees.length ? { faites: passees.filter((p) => p.statut === 'faite').length, prevues: passees.length } : undefined

  return {
    cpW: r?.cpW, poidsKg: c.poidsKg, tests, cpEstimee, effRecente, effAvant, effDedans, effSemaines, durabilite, ceQuiMarche: await ceQuiMarche(comparables, prevues), regularite,
    victoires: { z2: [resumeZ2(precedenteZ2), resumeZ2(derniereZ2)] as const, intervalles: [resumeInt(precedenteInt), resumeInt(derniereInt)] as const } }
}

/** VFC 7 jours (avec ta zone normale) et pouls au repos sur 60 jours (détail du feu). */
export async function physioRecente() {
  const jour = aujourdhui()
  const mesures = (await db.mesures.where('date').between(decalerJour(jour, -130), jour, true, true).toArray()).filter(await apresChangementMontre()).map(mesureUtile)
  const parDate = new Map(mesures.map((m) => [m.date, m]))
  const jv = mesures.map((m) => ({ date: m.date, rmssd: m.vfcMs, fcRepos: m.fcRepos }))
  const physio = Array.from({ length: 60 }, (_, i) => decalerJour(jour, -59 + i)).map((d) => {
    const v = analyserVfc(jv, d)
    return { date: d, ln7: v.ln7, bas: v.zoneBasse, haut: v.zoneHaute, fcRepos: parDate.get(d)?.fcRepos }
  })

  return physio
}

/**
 * « Ce qui marche pour toi » (26/12/2026) : tes séances dures des 6 derniers mois tenues ou non, selon le feu du matin
 * et ta nuit. Les modèles qui prédisent la récupération marchent pour un groupe mais mal pour une seule personne sans
 * beaucoup de données (Rothschild 2024) : un bilan à lire, qui ne change pas le feu ; affiché à partir de 8 séances,
 * chaque groupe à partir de 3.
 */
export async function ceQuiMarche(seances: Seance[], prevues: Map<string, SeancePrevue>) {
  const jour = aujourdhui()
  const dures = seances.filter((s) => {
    const p = s.prevueId ? prevues.get(s.prevueId) : undefined
    return s.controle && s.date >= decalerJour(jour, -182) && p?.velo && !['z2', 'z2-long', 'test'].includes(p.velo.famille ?? 'z2') && p.type !== 'Compétition'
  })
  if (dures.length < 8) return undefined
  const feux = await feuxPasses(dures.map((s) => s.date))
  const mesures = new Map((await db.mesures.where('date').between(decalerJour(jour, -190), jour, true, true).toArray()).map((m) => [m.date, m]))
  const groupes = new Map<string, { tenues: number; n: number }>()
  const ajouter = (cle: string, tenue: boolean) => { const g = groupes.get(cle) ?? { tenues: 0, n: 0 }; g.n++; if (tenue) g.tenues++; groupes.set(cle, g) }
  for (const s of dures) {
    const tenue = controleTenu(s.controle!)
    ajouter(`feu-${feux.get(s.date) ?? 'vert'}`, tenue)
    const m = mesures.get(s.date)
    if (m && !m.sansMontre && (m.sommeilH !== undefined || m.sommeil !== undefined)) ajouter((m.sommeilH !== undefined && m.sommeilH <= 6) || (m.sommeil !== undefined && m.sommeil <= 2) ? 'nuit-courte' : 'nuit-ok', tenue)
  }
  const LIBELLES: Record<string, string> = { 'feu-vert': 'Feu vert', 'feu-orange': 'Feu orange', 'feu-rouge': 'Feu rouge (séance gardée)', 'nuit-ok': 'Bonne nuit', 'nuit-courte': 'Nuit courte ou mauvaise' }
  const lignes = Object.keys(LIBELLES).filter((k) => (groupes.get(k)?.n ?? 0) >= 3).map((k) => ({ cle: k, libelle: LIBELLES[k], ...groupes.get(k)! }))
  return lignes.length >= 2 ? { total: dures.length, lignes } : undefined
}
