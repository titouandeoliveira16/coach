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
const DERIVE_FACILE = { ok: 5, moyen: 10 }
/** Montée de FC dans un bloc sous la CP : elle monte toujours un peu (domaine lourd, Jones 2019). */
const DERIVE_BLOC = { ok: 5, moyen: 8 }
/** « Au-dessus de la CP » seulement si la FC monte de plus de 8 % ET finit à 95 % de la FC max ou plus. */
const FC_FIN_HAUTE = 0.95

/**
 * Dérive retenue pour une séance facile (23/11/2026, choix de Titouan, découplage de Friel mesuré sur un effort régulier) :
 *  - avec des blocs au 1er seuil : watts ÷ pouls du premier bloc comparé au dernier (la Z2 autour, après des efforts
 *    soutenus, n'est pas comparable : le pouls y reste un peu plus haut) ;
 *  - endurance seule : les blocs de Z2 de la séance prévue mis bout à bout et coupés en deux (11/12/2026) ; sans séance
 *    prévue, toute la sortie sans ses 10 premières et 5 dernières minutes.
 */
/** Bloc au 1er seuil d'une sortie d'endurance : « 1er seuil N », ou « Bloc N » des contrôles d'avant le 26/12/2026. */
const estBlocSv1 = (l: { libelle: string; aFond?: boolean }) => !l.aFond && /^(1er seuil|Bloc \d)/i.test(l.libelle)

export function deriveSeance(s: Pick<Seance, 'controle' | 'decouplage'>): { valeur: number; entreBlocs: boolean } | undefined {
  // Séance avec des efforts à fond (sprints) : pas de dérive (12/12/2026, demande de Titouan)
  if (s.controle?.lignes.some((l) => l.aFond)) return undefined
  // Tous les blocs au 1er seuil, en deux moitiés (30/12/2026, méthode de Friel, calculée sur le fichier)
  if (s.controle?.deriveSv1 !== undefined) return { valeur: s.controle.deriveSv1, entreBlocs: true }
  // Sans le fichier (anciens contrôles) : 1er bloc contre dernier
  const blocs = (s.controle?.lignes ?? []).filter((l) => estBlocSv1(l) && l.fc && l.w)
  if (blocs.length >= 2) {
    const r = (l: (typeof blocs)[number]) => l.w / l.fc!
    const a = r(blocs[0]), z = r(blocs[blocs.length - 1])
    return { valeur: Math.round(((a - z) / a) * 1000) / 10, entreBlocs: true }
  }
  // Blocs de Z2 seuls (11/12/2026) : mesurée sur eux quand la séance prévue les nomme
  if (s.controle?.deriveZ2 !== undefined) return { valeur: s.controle.deriveZ2, entreBlocs: false }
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
    // Saisie à la main (26/12/2026) : pas de fichier, donc jamais de dérive : rien à afficher plutôt que « FC incomplète »
    if (der === undefined) return s.dureeSec < 45 * 60 || s.source === 'manuel' || s.controle?.lignes.some((l) => l.aFond) ? undefined : { couleur: 'gris', texte: 'FC trop incomplète pour juger la dérive.', court: 'incomplet' }
    const d = Math.max(0, der.valeur)
    // Valeur réelle, signe compris, toujours 1 chiffre après la virgule (30/12/2026, demande de Titouan : un cœur qui
    // descend au fil des blocs donnait « 0 % ») ; le jugement, lui, compte une dérive négative comme nulle
    const v = (der.valeur < 0 ? '−' : '') + Math.abs(der.valeur).toFixed(1).replace('.', ',')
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
 * Alerte « 1er seuil peut-être un peu haut » (7/12/2026, relecture scientifique ; choix de Titouan) : la dérive d'une
 * seule sortie ne veut rien dire (chaleur, boisson, glucides : Hamilton & Coyle 1991, Montain & Coyle 1992). Elle compte
 * sur les sorties longues avec blocs au 1er seuil « valides » : ceinture portée, au moins 90 % de la durée prévue, blocs
 * au 1er seuil dans leur plage, au moins 2/3 des glucides prévus (si notés). Alerte si la dérive dépasse 5 % sur les
 * 2 dernières sorties valides, ou 10 % sur la dernière (seuils de Friel, repères d'entraîneur ; lien dérive / perte de
 * watts au 1er seuil : Charoensap et al. 2025). L'appli ne change rien : on analyse les séances et on décide ensemble.
 */
const ALERTE_DERIVE = { deuxDeSuite: 5, uneSeule: 10 }

/** La dérive de cette sortie compte-t-elle pour l'alerte ? */
export function sortieValide(s: Seance, prevue: SeancePrevue | undefined): boolean {
  if (s.sansCeinture || !prevue?.velo?.blocsSv1 || prevue.realiseDifferent) return false
  if (s.dureeSec < 0.9 * prevue.dureeMin * 60) return false
  const blocs = (s.controle?.lignes ?? []).filter(estBlocSv1)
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
