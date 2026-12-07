import type { Intensite, Seance, SeancePrevue } from '../types'

/**
 * Contrôle FC d'une séance faite, selon le type de séance prévu. Repères d'entraîneur, pas des seuils prouvés
 * (relecture scientifique du 27/10/2026) : ils comptent surtout en tendance, sur plusieurs séances au frais.
 *  - facile : dérive cardiaque (découplage puissance ou vitesse / FC entre 1re et 2e moitié) ;
 *  - seuil, sweet spot, tempo : la FC doit faire un plateau dans chaque bloc (sous la CP, état stable) ;
 *  - VO2 longs : temps passé à 90 % ou plus de la FC max ;
 *  - intervalles courts (30/15…), over-unders, tests : pas de verdict (la FC suit avec retard).
 */
/** Découplage (Friel, TrainingPeaks) : < 5 % bonne endurance, 5-10 % limite ou fatigue, > 10 % trop dur. */
export const DERIVE_FACILE = { ok: 5, moyen: 10 }
/** Montée de FC dans un bloc sous la CP : elle monte toujours un peu (domaine lourd, Jones 2019). */
export const DERIVE_BLOC = { ok: 5, moyen: 8 }
/** « Au-dessus de la CP » seulement si la FC monte de plus de 8 % ET finit à 95 % de la FC max ou plus. */
export const FC_FIN_HAUTE = 0.95

/**
 * Dérive retenue pour une séance facile (23/11/2026, choix de Titouan, découplage de Friel mesuré sur un effort régulier) :
 *  - avec des blocs au 1er seuil : watts ÷ pouls du premier bloc comparé au dernier (la Z2 autour, après des efforts
 *    soutenus, n'est pas comparable : le pouls y reste un peu plus haut) ;
 *  - endurance seule : partie Z2 coupée en deux, sans la mise en route ni le retour au calme.
 */
export function deriveSeance(s: Pick<Seance, 'controle' | 'decouplage'>): { valeur: number; entreBlocs: boolean } | undefined {
  const blocs = (s.controle?.lignes ?? []).filter((l) => /^1er seuil/i.test(l.libelle) && l.fc && l.w)
  if (blocs.length >= 2) {
    const r = (l: (typeof blocs)[number]) => l.w / l.fc!
    const a = r(blocs[0]), z = r(blocs[blocs.length - 1])
    return { valeur: Math.round(((a - z) / a) * 1000) / 10, entreBlocs: true }
  }
  return s.decouplage === undefined ? undefined : { valeur: s.decouplage, entreBlocs: false }
}

export type Categorie = 'facile' | 'plateau' | 'vo2' | 'sans'
/** `court` : ce qu'affiche la ligne « Pouls » de la carte (7/12/2026) ; `texte` : la phrase complète, dans le « ? ». */
export type Verdict = { couleur: 'vert' | 'orange' | 'rouge' | 'gris'; texte: string; court: string }

/** Type de séance pour le contrôle FC et la question « en réserve ». */
export function categorieDe(s: Seance, prevue: SeancePrevue | undefined, domaine: Intensite): Categorie {
  // Seulement le vélo et la course : la FC d'une séance de renfo ne se juge pas ainsi
  if (s.sport !== 'velo' && s.sport !== 'course') return 'sans'
  // Séance « réalisée différente » (vue par l'appli ou indiquée dans Semaine) : seuls ses kJ comptent, aucun verdict FC
  if (prevue?.realiseDifferent) return 'sans'
  const f = prevue?.velo?.famille
  // VTT sur le terrain : FC gonflée par le stress et les bras (Burr 2012, Stapelfeldt 2004), pas de verdict
  if (f === 'vtt-terrain' || f === 'vtt-speciales' || s.terrainVtt) return 'sans'
  if (f === 'z2' || f === 'z2-long') return 'facile'
  if (f === 'seuil' || f === 'sweet-spot' || f === 'tempo') return 'plateau'
  if (f === 'vo2-longs' || f === 'seuil-plus') return 'vo2'
  if (f) return 'sans'
  if (prevue) return prevue.intensite === 'basse' ? 'facile' : 'sans'
  return domaine === 'basse' ? 'facile' : 'sans'
}

export function controleFc(s: Seance, categorie: Categorie, fcMax: number): Verdict | undefined {
  if (s.sansCeinture) return { couleur: 'gris', texte: 'Sans ceinture cardio : FC non jugée, verdict sur ton ressenti.', court: 'pas jugé' }
  const sansFc = !s.fcMoy
  if (categorie === 'facile') {
    if (sansFc) return { couleur: 'gris', texte: 'Pas de FC sur cette séance : verdict sur ton ressenti.', court: 'pas de FC' }
    const der = deriveSeance(s)
    if (der === undefined) return s.dureeSec < 45 * 60 ? undefined : { couleur: 'gris', texte: 'FC trop incomplète pour juger la dérive.', court: 'incomplet' }
    const d = Math.max(0, der.valeur)
    const v = d.toFixed(1).replace('.', ',')
    const ou = der.entreBlocs ? ' entre tes blocs au 1er seuil' : ''
    if (d < DERIVE_FACILE.ok) return { couleur: 'vert', texte: `FC stable${ou} (dérive ${v} %)`, court: `dérive ${v} %` }
    if (d <= DERIVE_FACILE.moyen) return { couleur: 'orange', texte: `FC qui dérive un peu${ou} (${v} %) : chaleur, hydratation ou fatigue ?`, court: `dérive ${v} %` }
    return { couleur: 'rouge', texte: `FC qui monte trop${ou} (${v} %) : séance plus dure que prévu, ou fatigue`, court: `dérive ${v} %` }
  }
  if (categorie === 'plateau') {
    if (sansFc) return { couleur: 'gris', texte: 'Pas de FC sur cette séance : verdict sur les watts et ton ressenti.', court: 'pas de FC' }
    const d = s.blocs?.deriveFc
    if (!d?.length) return undefined
    const max = Math.max(...d)
    const n = d.length
    if (max <= DERIVE_BLOC.ok) return { couleur: 'vert', texte: `FC en plateau sur ${n > 1 ? `tes ${n} blocs` : 'ton bloc'}`, court: 'en plateau' }
    const finHaute = (s.blocs?.fcFin ?? []).some((f) => f >= FC_FIN_HAUTE * fcMax)
    if (max > DERIVE_BLOC.moyen && finHaute)
      return { couleur: 'rouge', texte: `FC qui ne se stabilise pas (+${Math.round(max)} %, jusqu'à ${Math.max(...s.blocs!.fcFin!)} bpm) : au-dessus de ton seuil, watts trop hauts ou fatigue`, court: `monte de ${Math.round(max)} %` }
    return { couleur: 'orange', texte: `FC qui monte encore en fin de bloc (+${Math.round(max)} %) : un peu plus dur que visé (chaleur, fatigue ?)`, court: `monte de ${Math.round(max)} %` }
  }
  if (categorie === 'vo2') {
    if (sansFc) return { couleur: 'gris', texte: 'Pas de FC sur cette séance : verdict sur les watts et ton ressenti.', court: 'pas de FC' }
    // VO2 jugée sur les watts tenus (24/11/2026, choix de Titouan) : le pouls n'est qu'une indication. Sur des blocs courts
    // (3-4 min), il n'atteint le haut qu'en fin de bloc : un objectif fixe de minutes à 90 % donnait « stimulus faible » à
    // une séance bien tenue
    if (s.tempsFc90 === undefined) return undefined
    const t = s.tempsFc90
    const duree = t >= 90 ? `${Math.round(t / 60)} min` : `${t} s`
    const fin = s.blocs?.fcFin?.length ? ` · pouls en fin de bloc : ${s.blocs.fcFin.join(' · ')} bpm` : ''
    return { couleur: 'gris', texte: `Pouls (indication) : ${duree} à 90 % ou plus de ta FC max (${Math.round(fcMax * 0.9)} bpm)${fin}. La séance se juge sur tes watts.`, court: `${duree} à 90 % FC max` }
  }
  return undefined
}

/**
 * Question « en réserve » selon le type de séance (proximité de l'échec ; test de la parole pour le facile).
 * Seuil, sweet spot : 1 à 3 en réserve (0 = trop dur) ; VO2 et intervalles : 0 à 1.
 */
type Reponse = 'ok' | 'moyen' | 'non'
/** Question « en réserve » ; `ordre` : les réponses dans l'ordre logique (de la moins à la plus en réserve). */
export function questionReserve(categorie: Categorie): { question: string; choix: Record<Reponse, string>; ordre: Reponse[] } {
  if (categorie === 'facile') return { question: 'Tu pouvais parler en phrases complètes tout du long ?', choix: { ok: 'Oui', moyen: 'Par moments', non: 'Non' }, ordre: ['ok', 'moyen', 'non'] }
  if (categorie === 'plateau') return { question: 'Combien de minutes en réserve à la fin des blocs ?', choix: { ok: '1 à 3', moyen: '0, à bloc', non: '4 et +' }, ordre: ['moyen', 'ok', 'non'] }
  return { question: 'Combien de répétitions en réserve à la fin ?', choix: { ok: '0 à 1', moyen: '2', non: '3 et +' }, ordre: ['ok', 'moyen', 'non'] }
}

/** Ce que veut dire la réponse « en réserve ». */
export function texteReserve(categorie: Categorie, r: 'ok' | 'moyen' | 'non') {
  if (categorie === 'facile')
    return { ok: 'Parfait : vraie séance facile.', moyen: 'Un peu juste pour une séance facile : surveille ta fatigue.', non: 'Trop dur pour une séance facile : ralentis la prochaine fois, ou fatigue.' }[r]
  if (categorie === 'plateau')
    return { ok: 'Parfait : effort de seuil bien dosé.', moyen: 'À bloc : un peu trop dur pour du seuil.', non: 'Beaucoup de marge : watts peut-être trop bas.' }[r]
  return { ok: 'Parfait : proche de l’échec, comme voulu.', moyen: 'Bien, encore un peu de marge.', non: 'Il restait beaucoup de marge : watts peut-être trop bas.' }[r]
}

/**
 * Alerte « 1er seuil peut-être un peu haut » (7/12/2026, relecture scientifique ; choix de Titouan) : la dérive d'une
 * seule sortie ne veut rien dire (chaleur, boisson, glucides : Hamilton & Coyle 1991, Montain & Coyle 1992). Elle compte
 * sur les sorties longues avec blocs au 1er seuil « valides » : ceinture portée, au moins 90 % de la durée prévue, blocs
 * au 1er seuil dans leur plage, au moins 2/3 des glucides prévus (si notés). Alerte si la dérive dépasse 5 % sur les
 * 2 dernières sorties valides, ou 10 % sur la dernière (seuils de Friel, repères d'entraîneur ; lien dérive / perte de
 * watts au 1er seuil : Charoensap et al. 2025). L'appli ne change rien : on analyse les séances et on décide ensemble.
 */
export const ALERTE_DERIVE = { deuxDeSuite: 5, uneSeule: 10 }

/** La dérive de cette sortie compte-t-elle pour l'alerte ? */
export function sortieValide(s: Seance, prevue: SeancePrevue | undefined): boolean {
  if (s.sansCeinture || !prevue?.velo?.blocsSv1 || prevue.realiseDifferent) return false
  if (s.dureeSec < 0.9 * prevue.dureeMin * 60) return false
  const blocs = (s.controle?.lignes ?? []).filter((l) => /^1er seuil/i.test(l.libelle))
  if (!blocs.length || blocs.some((l) => l.verdict !== 'ok')) return false
  const g = s.glucidesEffort
  if (g && g.prevus > 0 && g.pris < (2 / 3) * g.prevus) return false
  return deriveSeance(s)?.entreBlocs === true
}

/** `derives` : dérives des sorties valides, de la plus ancienne à la plus récente (la dernière = celle qu'on regarde). */
export function alerteDerive(derives: number[]): boolean {
  const n = derives.length
  if (!n) return false
  if (derives[n - 1] > ALERTE_DERIVE.uneSeule) return true
  return n >= 2 && derives[n - 1] > ALERTE_DERIVE.deuxDeSuite && derives[n - 2] > ALERTE_DERIVE.deuxDeSuite
}
