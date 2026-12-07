import { deplier, type Etape, type SousEtape } from '../../../metrics/programme'

/** Durée lisible : 8″, 5′, 4′22, 1 h 05. */
export function dureeCourte(sec: number) {
  const s = Math.round(sec)
  if (s < 60) return `${s}″`
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
  return `${Math.floor(s / 60)}′${s % 60 ? String(s % 60).padStart(2, '0') : ''}`
}

const intensite = (e: SousEtape) => e.w ?? Number.POSITIVE_INFINITY
const memeEtape = (a: SousEtape, b: SousEtape) => a.dureeSec === b.dureeSec && a.w === b.w && a.libelle === b.libelle
const recupTexte = (e: SousEtape) => {
  const d = dureeCourte(e.dureeSec)
  if (e.libelle === 'Z2') return `${d} de Z2`
  if (/^souple/i.test(e.libelle)) return `${d} souple`
  return e.w ? `${d} à ${e.w} W` : `${d} à fond`
}

/**
 * Une série répétée dite comme à voix haute (7/12/2026, demande de Titouan) : « 4 sprints de 8″ à fond » avec, dessous,
 * « 4′22 de Z2 entre · 1′ souple toutes les 2 », au lieu de « 2 × (1′ à 115 W + 8″ à fond + 4′22 à 155 W + …) ».
 * `effort` : la sous-étape qui donne la couleur et les watts de la ligne (jamais la récup).
 */
export function ligneRepetition(e: Etape): { titre: string; sous?: string; effort: SousEtape } {
  const rep = e.repetition!
  const { fois, etapes: sousE } = rep
  const derniere = rep.derniere ?? sousE.length
  const max = Math.max(...sousE.map(intensite))
  const effort = sousE.find((x) => intensite(x) === max)!
  const estEffort = (x: SousEtape) => memeEtape(x, effort)
  // Plusieurs efforts différents au même niveau (rare) : on garde l'écriture complète
  if (sousE.some((x) => intensite(x) === max && !estEffort(x))) return { titre: e.libelle, effort }
  const k = sousE.filter(estEffort).length
  const n = (fois - 1) * k + sousE.slice(0, derniere).filter(estEffort).length
  const d = dureeCourte(effort.dureeSec)
  const titre = !effort.w
    ? /sprint/i.test(effort.libelle) ? `${n} sprint${n > 1 ? 's' : ''} de ${d} à fond` : `${n} × ${d} à fond`
    : `${n} × ${d}${effort.libelle === 'Échauffement' ? ' (échauffement)' : ''}`
  // Le reste de la série : la récup entre les efforts, et ce qui revient moins souvent
  const autres: { e: SousEtape; fois: number }[] = []
  for (const x of sousE) {
    if (estEffort(x)) continue
    const deja = autres.find((a) => memeEtape(a.e, x))
    if (deja) deja.fois++
    else autres.push({ e: x, fois: 1 })
  }
  if (!autres.length) return { titre, effort }
  // La récup la plus fréquente d'abord (« 4′22 de Z2 entre · 1′ souple toutes les 2 »)
  if (k > 1) autres.sort((a, b) => b.fois - a.fois)
  const sous = k === 1
    ? autres.length === 1 ? `${recupTexte(autres[0].e)} entre` : `puis ${autres.map((a) => recupTexte(a.e)).join(' et ')}`
    : autres.map((a) => (a.fois >= k ? `${recupTexte(a.e)} entre` : `${recupTexte(a.e)} toutes les ${k}`)).join(' · ')
  return { titre, sous, effort }
}

/**
 * Le chiffre clé de la séance, pour la carte du jour : les watts où tu passes le plus de temps hors échauffement et retour
 * au calme (« 155 W · Z2 », « 255 W · effort »), ou « à fond · sprints » pour une séance de sprints.
 */
export function chiffreCle(etapes: Etape[], cpW: number): { valeur: string; libelle: string } | null {
  const plats = deplier(etapes).filter((e) => e.dureeSec > 0 && !/^(Échauffement|Mise en route|Retour au calme)/.test(e.libelle))
  const temps = new Map<number, number>()
  let fond = 0
  for (const e of plats) {
    if (!e.w) { if (/fond|sprint/i.test(e.libelle)) fond += e.dureeSec; continue }
    if (e.w < 0.58 * cpW) continue
    temps.set(e.w, (temps.get(e.w) ?? 0) + e.dureeSec)
  }
  const efforts = [...temps].filter(([w]) => w >= 0.72 * cpW)
  if (!efforts.length && fond >= 60) return { valeur: 'à fond', libelle: 'sprints' }
  const choix = (efforts.length ? efforts : [...temps]).sort((a, b) => b[1] - a[1])[0]
  if (!choix) return null
  return { valeur: `${choix[0]} W`, libelle: choix[0] >= 0.72 * cpW ? 'effort' : 'Z2' }
}

/** Titre de la carte en deux temps : « Endurance Z2 » puis « + 4 sprints de 8″ » (ou ce qui suit « · »). */
export function decouperTitre(titre: string): { titre: string; sous?: string } {
  const i = titre.indexOf(' · ')
  if (i > 0) return { titre: titre.slice(0, i), sous: titre.slice(i + 3) }
  const j = titre.indexOf(' + ')
  if (j > 0) return { titre: titre.slice(0, j), sous: titre.slice(j + 1) }
  return { titre }
}
