/**
 * Questionnaire d'arrivée d'un nouvel élève (13/12/2026, maquettes validées par Titouan) : ce dont l'entraîneur a besoin
 * pour écrire sa saison à la main. 8 étapes, une question à la fois ; les réponses partent dans un message à
 * l'entraîneur (sql/16, colonne questionnaire). Définitions et calculs purs (testés).
 */

import { naissancePlausible, type Profil } from '../../../core/profil'

export type Valeur = string | number | string[] | Jours
/** Durée possible par jour (lun → dim) : 0 = pas de vélo, sinon minutes (999 = plus de 2 h) ; longue = indice du jour */
export interface Jours { min: number[]; longue?: number }
export type Reponses = Record<string, Valeur | undefined>

export const JE_NE_SAIS_PAS = 'Je ne sais pas'
export const DUREES_JOUR = [0, 60, 90, 120, 999] as const
export const NOMS_JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const JOURS_LONGS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']

export interface Question {
  cle: string
  libelle: string
  /** Petite phrase sous la question */
  aide?: string
  type: 'choix' | 'multi' | 'nombre' | 'texte' | 'long' | 'date' | 'jours'
  options?: string[]
  /** « Je ne sais pas » proposé */
  nsp?: boolean
  facultatif?: boolean
  unite?: string
  min?: number
  max?: number
  /** Posée seulement si… */
  si?: (r: Reponses) => boolean
  /** Badge à côté de la question */
  badge?: string
  /** Encadré selon la réponse : attention (orange) ou info */
  note?: (r: Reponses) => { ton: 'attention' | 'info'; titre?: string; texte: string } | undefined
  /** Pastille une fois répondue (« Roule depuis 2-5 ans ») */
  pastille?: (v: Valeur) => string
}

export interface Etape { titre: string; questions: Question[] }

const oui = (r: Reponses, cle: string) => r[cle] === 'Oui'

export const ETAPES: Etape[] = [
  {
    titre: 'Toi',
    questions: [
      { cle: 'prenom', libelle: 'Ton prénom', type: 'texte', pastille: (v) => String(v) },
      { cle: 'naissance', libelle: 'Ta date de naissance', type: 'date', pastille: (v) => `${age(String(v))} ans` },
      { cle: 'sexe', libelle: 'Tu es…', type: 'choix', options: ['Un homme', 'Une femme'], pastille: (v) => String(v).replace(/^Un |^Une /, '') },
      { cle: 'taille', libelle: 'Ta taille', type: 'nombre', unite: 'cm', min: 120, max: 230, facultatif: true, pastille: (v) => `${v} cm` },
      { cle: 'poids', libelle: 'Ton poids', type: 'nombre', unite: 'kg', min: 30, max: 200, aide: 'Pour tes besoins en énergie et en glucides.', pastille: (v) => `${v} kg` },
    ],
  },
  {
    titre: 'Ton passé sportif',
    questions: [
      { cle: 'depuis', libelle: 'Tu roules au moins 2 fois par semaine depuis…', type: 'choix', options: ['Moins de 6 mois', '6 mois à 2 ans', '2 à 5 ans', 'Plus de 5 ans'], pastille: (v) => `Roule depuis ${String(v).toLowerCase()}` },
      { cle: 'heures', libelle: 'Tes heures de vélo par semaine, ces 3 derniers mois', type: 'choix', options: ['Moins de 3 h', '3 à 5 h', '5 à 8 h', '8 à 12 h', 'Plus de 12 h'], pastille: (v) => `${v} par semaine` },
      { cle: 'plusLongue', libelle: 'Ta plus longue sortie ces 2 derniers mois ?', type: 'choix', options: ['Moins d’1 h 30', '1 h 30 à 2 h 30', '2 h 30 à 3 h 30', 'Plus de 3 h 30'], nsp: true, pastille: (v) => `Plus longue : ${String(v).toLowerCase()}` },
      { cle: 'plan', libelle: 'As-tu déjà suivi un plan avec des intervalles pendant au moins 6 semaines ?', type: 'choix', options: ['Oui', 'Non'], pastille: (v) => (v === 'Oui' ? 'Déjà suivi un plan' : 'Jamais de plan') },
      { cle: 'autresSports', libelle: 'D’autres sports en ce moment ?', aide: 'Lesquels, et combien d’heures par semaine (par exemple : course à pied, 2 h).', type: 'texte', facultatif: true, pastille: (v) => String(v) },
      { cle: 'arret', libelle: 'As-tu arrêté le vélo ces dernières semaines ?', type: 'choix', options: ['Non', 'Moins de 2 semaines', '2 à 6 semaines', 'Plus de 6 semaines'], pastille: (v) => (v === 'Non' ? 'Pas d’arrêt' : `Arrêt : ${String(v).toLowerCase()}`) },
    ],
  },
  {
    titre: 'Tes chiffres',
    questions: [
      { cle: 'cp', libelle: 'Ta CP ou ta FTP', aide: 'La puissance que tu tiens environ 1 h à fond. Sans chiffre fiable, ta saison commence par un test.', type: 'nombre', unite: 'W', min: 60, max: 600, nsp: true, pastille: (v) => (v === JE_NE_SAIS_PAS ? 'CP inconnue' : `CP ${v} W`) },
      { cle: 'cpOrigine', libelle: 'D’où vient ce chiffre ?', type: 'choix', options: ['Un vrai test à fond', 'Zwift ou une autre appli', 'Une estimation'], si: (r) => typeof r.cp === 'number', pastille: (v) => String(v) },
      { cle: 'cpQuand', libelle: 'Il date de quand ?', type: 'choix', options: ['Moins de 2 mois', '2 à 6 mois', 'Plus de 6 mois'], si: (r) => typeof r.cp === 'number', pastille: (v) => `Il y a ${String(v).toLowerCase()}` },
      { cle: 'fcMax', libelle: 'Ta FC max', aide: 'Ton pouls le plus haut, à fond.', type: 'nombre', unite: 'bpm', min: 140, max: 230, nsp: true, pastille: (v) => (v === JE_NE_SAIS_PAS ? 'FC max inconnue' : `FC max ${v}`) },
      { cle: 'fcRepos', libelle: 'Ton pouls au repos, le matin', type: 'nombre', unite: 'bpm', min: 30, max: 100, nsp: true, pastille: (v) => (v === JE_NE_SAIS_PAS ? 'Pouls au repos inconnu' : `Repos ${v}`) },
      { cle: 'records', libelle: 'Tes records, si tu les connais', aide: 'Sur 5″, 1′, 5′ et 20′ (par exemple : 900 / 450 / 300 / 250 W). Sinon, Intervals.icu les donnera.', type: 'texte', facultatif: true, pastille: (v) => `Records ${v}` },
    ],
  },
  {
    titre: 'Ton matériel',
    questions: [
      { cle: 'capteur', libelle: 'As-tu un capteur de puissance ?', type: 'choix', options: ['Non', 'Sur le home trainer', 'Sur le vélo', 'Les deux'], pastille: (v) => (v === 'Non' ? 'Pas de capteur' : `Capteur ${String(v).toLowerCase()}`) },
      { cle: 'homeTrainer', libelle: 'Un home trainer connecté ?', type: 'choix', options: ['Non', 'Oui, avec Zwift', 'Oui, avec MyWhoosh', 'Oui, avec une autre appli'], pastille: (v) => (v === 'Non' ? 'Pas de home trainer' : `Home trainer${String(v).includes('Zwift') ? ' Zwift' : String(v).includes('MyWhoosh') ? ' MyWhoosh' : ''}`) },
      { cle: 'ceinture', libelle: 'Une ceinture cardio ?', type: 'choix', options: ['Oui', 'Non'], pastille: (v) => `Ceinture ${String(v).toLowerCase()}` },
      { cle: 'appareils', libelle: 'Ta montre et ton compteur', aide: 'Touche tout ce que tu as.', type: 'multi', options: ['Garmin', 'Wahoo', 'Coros', 'Polar', 'Suunto', 'Apple Watch', 'iGPSPORT', 'Autre', 'Aucun'], pastille: (v) => (v as string[]).join(', ') },
      {
        cle: 'montreNuit', libelle: 'Ta montre mesure-t-elle tes nuits ?', aide: 'Ton pouls au repos, ta VFC et ton sommeil, que l’appli lit chaque matin.',
        type: 'choix', options: ['Oui', 'Non, pas de montre la nuit'], nsp: true, pastille: (v) => (v === 'Oui' ? 'Montre la nuit' : v === JE_NE_SAIS_PAS ? 'Montre la nuit : ?' : 'Pas de montre la nuit'),
        note: (r) => (r.montreNuit && r.montreNuit !== 'Oui' ? { ton: 'attention', titre: 'L’appli verra moins bien ta forme.', texte: 'Son but, c’est d’adapter chaque séance à ton état du jour : sans tes nuits, elle ne s’appuie que sur tes réponses du matin. Tu peux t’en passer, mais une montre qui mesure la VFC la nuit change beaucoup.' } : undefined),
      },
      {
        cle: 'intervals', libelle: 'Ton compte Intervals.icu', badge: 'Indispensable', aide: 'C’est par là que ton entraîneur voit tes séances pour les analyser, et que tes séances arrivent sur ta montre ou sur Zwift.',
        type: 'choix', options: ['J’en ai un', 'Je n’en ai pas'], pastille: (v) => (v === 'J’en ai un' ? 'Intervals.icu' : 'Intervals.icu à créer'),
        note: (r) => (r.intervals === 'Je n’en ai pas' ? { ton: 'info', texte: 'On le crée ensemble juste après le questionnaire : 3 étapes, 5 minutes, gratuit. Garde ta montre ou ton compteur à portée de main.' } : undefined),
      },
    ],
  },
  {
    titre: 'Tes objectifs',
    questions: [
      { cle: 'course', libelle: 'Ta course principale', aide: 'Son nom (par exemple : Les 3 Ballons, une course FFC…).', type: 'texte', pastille: (v) => String(v) },
      { cle: 'courseDate', libelle: 'Sa date', type: 'date', pastille: (v) => dateCourte(String(v)) },
      { cle: 'courseType', libelle: 'C’est…', type: 'choix', options: ['Une course FFC sur route', 'Une cyclosportive', 'Une course de VTT', 'Un contre-la-montre', 'Autre chose'], pastille: (v) => String(v).replace(/^(Une|Un) /, '') },
      { cle: 'courseKm', libelle: 'Sa distance', type: 'nombre', unite: 'km', min: 5, max: 400, nsp: true, pastille: (v) => (v === JE_NE_SAIS_PAS ? 'Distance ?' : `${v} km`) },
      { cle: 'courseDplus', libelle: 'Son dénivelé', type: 'nombre', unite: 'm', min: 0, max: 8000, nsp: true, pastille: (v) => (v === JE_NE_SAIS_PAS ? 'Dénivelé ?' : `${v} m D+`) },
      { cle: 'but', libelle: 'Ce que tu veux y faire', type: 'choix', options: ['La finir', 'Faire un temps', 'Être devant', 'Gagner'], pastille: (v) => String(v) },
      { cle: 'licence', libelle: 'As-tu une licence ?', type: 'choix', options: ['Non', 'FFC Access', 'FFC Open', 'Autre fédération'], pastille: (v) => (v === 'Non' ? 'Pas de licence' : String(v)) },
      { cle: 'autresCourses', libelle: 'D’autres courses ?', aide: 'Nom, date, et si elle compte autant que la principale ou si c’est pour le plaisir.', type: 'long', facultatif: true, pastille: () => 'Autres courses' },
      { cle: 'forts', libelle: 'Tes points forts', type: 'multi', options: ['Montées', 'Plat', 'Sprint', 'Relances', 'Longues distances', JE_NE_SAIS_PAS], pastille: (v) => `Fort : ${(v as string[]).join(', ').toLowerCase()}` },
      { cle: 'faibles', libelle: 'Tes points faibles', type: 'multi', options: ['Montées', 'Plat', 'Sprint', 'Relances', 'Longues distances', JE_NE_SAIS_PAS], pastille: (v) => `Faible : ${(v as string[]).join(', ').toLowerCase()}` },
    ],
  },
  {
    titre: 'Ton temps',
    questions: [
      { cle: 'jours', libelle: 'Combien de temps peux-tu rouler chaque jour ?', aide: 'Touche à nouveau la durée choisie pour en faire le jour de ta sortie longue (en bleu).', type: 'jours', pastille: (v) => resumeJours(v as Jours) },
      { cle: 'longueMax', libelle: 'Ta sortie longue peut durer jusqu’à…', type: 'choix', options: ['2 h', '3 h', '4 h', '5 h ou plus'], si: (r) => (r.jours as Jours | undefined)?.longue !== undefined, pastille: (v) => `Longue jusqu’à ${v}` },
      { cle: 'ou', libelle: 'Où roules-tu ?', type: 'choix', options: ['Surtout dehors', 'Surtout sur home trainer', 'Home trainer en semaine, dehors le week-end', 'Selon la météo'], pastille: (v) => String(v) },
      { cle: 'contraintes', libelle: 'Des contraintes à venir ?', aide: 'Examens, vacances, déplacements… avec leurs dates.', type: 'long', facultatif: true, pastille: () => 'Contraintes notées' },
    ],
  },
  {
    titre: 'Santé et récupération',
    questions: [
      { cle: 'blessure', libelle: 'Une blessure ou une douleur, maintenant ou passée ?', aide: 'Genou, dos, tendon…', type: 'choix', options: ['Non', 'Oui'], pastille: (v) => (v === 'Oui' ? 'Blessure' : 'Pas de blessure') },
      { cle: 'blessureDetail', libelle: 'Laquelle ?', aide: 'Où, depuis quand, et ce qui la réveille.', type: 'long', si: (r) => oui(r, 'blessure'), pastille: (v) => String(v) },
      {
        cle: 'medical', libelle: 'Un problème médical qui touche le sport ?', aide: 'Asthme, cœur, traitement…', type: 'choix', options: ['Non', 'Oui'], pastille: (v) => (v === 'Oui' ? 'Problème médical' : 'Rien de médical'),
        note: (r) => (oui(r, 'medical') ? { ton: 'attention', texte: 'Demande l’avis de ton médecin avant les séances d’intensité. Ton entraîneur en tiendra compte.' } : undefined),
      },
      { cle: 'medicalDetail', libelle: 'Lequel ?', type: 'long', si: (r) => oui(r, 'medical'), pastille: (v) => String(v) },
      { cle: 'sommeil', libelle: 'Tu dors en général…', type: 'choix', options: ['Moins de 6 h', '6 à 7 h', '7 à 8 h', 'Plus de 8 h'], pastille: (v) => `Sommeil ${String(v).toLowerCase()}` },
      { cle: 'stress', libelle: 'Ton stress au quotidien', type: 'choix', options: ['Faible', 'Moyen', 'Élevé'], pastille: (v) => `Stress ${String(v).toLowerCase()}` },
    ],
  },
  {
    titre: 'Muscu et nutrition',
    questions: [
      { cle: 'muscu', libelle: 'La musculation, pour toi…', type: 'choix', options: ['Jamais', 'Un peu', 'Régulièrement'], pastille: (v) => `Muscu : ${String(v).toLowerCase()}` },
      { cle: 'muscuOu', libelle: 'Où peux-tu en faire ?', type: 'choix', options: ['En salle', 'Chez moi', 'Les deux', 'Nulle part'], pastille: (v) => `Muscu ${String(v).toLowerCase()}` },
      { cle: 'squat', libelle: 'As-tu déjà fait du squat avec une charge ?', type: 'choix', options: ['Oui', 'Non'], si: (r) => r.muscu !== undefined && r.muscu !== 'Jamais', pastille: (v) => (v === 'Oui' ? 'Squat chargé : oui' : 'Jamais de squat chargé') },
      { cle: 'glucides', libelle: 'Pendant tes sorties, tu manges…', type: 'choix', options: ['Rien', 'Un peu', '60 g par heure ou plus'], nsp: true, pastille: (v) => `Mange : ${String(v).toLowerCase()}` },
      { cle: 'ventre', libelle: 'As-tu déjà eu mal au ventre en mangeant sur le vélo ?', type: 'choix', options: ['Jamais', 'Parfois', 'Souvent'], pastille: (v) => `Ventre : ${String(v).toLowerCase()}` },
      { cle: 'regime', libelle: 'Un régime particulier ?', aide: 'Végétarien, allergies…', type: 'texte', facultatif: true, pastille: (v) => String(v) },
      { cle: 'aime', libelle: 'Les séances que tu aimes, et celles que tu n’aimes pas', type: 'long', facultatif: true, pastille: () => 'Goûts notés' },
    ],
  },
]

/** Question posée (sa condition remplie). */
export const posee = (q: Question, r: Reponses) => !q.si || q.si(r)

/** Réponse donnée (« passée » pour une question facultative : chaîne vide). */
export const repondue = (q: Question, r: Reponses) => {
  const v = r[q.cle]
  if (v === undefined) return false
  if (q.type === 'multi') return Array.isArray(v) && v.length > 0
  if (q.type === 'jours') return (v as Jours).min?.some((m) => m > 0) ?? false
  return v !== '' || !!q.facultatif
}

/** Questions posées d'une étape, puis la première encore sans réponse. */
export function etatEtape(e: Etape, r: Reponses) {
  const questions = e.questions.filter((q) => posee(q, r))
  return { questions, suivante: questions.find((q) => !repondue(q, r)) }
}

export const etapeFinie = (e: Etape, r: Reponses) => !etatEtape(e, r).suivante

/** Première étape pas finie (ETAPES.length si tout est rempli). */
export function premiereEtapeOuverte(r: Reponses) {
  const i = ETAPES.findIndex((e) => !etapeFinie(e, r))
  return i < 0 ? ETAPES.length : i
}

/** Valeur lisible d'une réponse (pastille, fiche de l'entraîneur). */
export function texteReponse(q: Question, v: Valeur | undefined) {
  if (v === undefined || v === '') return q.facultatif ? '—' : ''
  if (q.pastille) return q.pastille(v)
  return Array.isArray(v) ? v.join(', ') : String(v)
}

export function age(naissance: string, jour = new Date().toISOString().slice(0, 10)) {
  const [a, m, j] = naissance.split('-').map(Number)
  const [ja, jm, jj] = jour.split('-').map(Number)
  return ja - a - (jm < m || (jm === m && jj < j) ? 1 : 0)
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export function dateCourte(d: string) {
  const [a, m, j] = d.split('-').map(Number)
  return `${j} ${MOIS[m - 1]} ${a}`
}

/** « 5 jours · environ 7 h 30 » (« plus de 2 h » compte pour 2 h 30, la longue pour 3 h si rien d'autre n'est dit). */
export function resumeJours(j: Jours) {
  const n = j.min.filter((m) => m > 0).length
  const total = j.min.reduce((a, m, i) => a + (m === 999 ? (i === j.longue ? 180 : 150) : m), 0)
  const h = Math.floor(total / 60), mn = total % 60
  return `${n} jour${n > 1 ? 's' : ''} · environ ${h} h${mn ? ` ${String(mn).padStart(2, '0')}` : ''}${j.longue !== undefined ? ` · longue le ${JOURS_LONGS[j.longue]}` : ''}`
}

export const libelleDuree = (m: number) => (m === 0 ? 'Non' : m === 999 ? 'Plus' : m % 60 ? `${Math.floor(m / 60)} h 30` : `${m / 60} h`)

/** Une ligne par étape (écran « Tout est bon ? ») : les 2 premières réponses importantes. */
export function resumeEtape(e: Etape, r: Reponses) {
  return etatEtape(e, r).questions.filter((q) => !q.facultatif && r[q.cle] !== undefined).slice(0, 2).map((q) => texteReponse(q, r[q.cle])).join(' · ')
}

/** Ce que l'entraîneur doit surveiller (pastilles orange de sa fiche). */
export function alertes(r: Reponses) {
  const a: string[] = []
  if (r.montreNuit !== undefined && r.montreNuit !== 'Oui') a.push('Pas de montre la nuit')
  if (r.intervals === 'Je n’en ai pas') a.push('Intervals.icu à créer')
  if (oui(r, 'blessure')) a.push('Blessure ou douleur')
  if (oui(r, 'medical')) a.push('Problème médical')
  if (r.cp === JE_NE_SAIS_PAS || r.cpOrigine === 'Une estimation') a.push('CP à tester')
  if (r.sommeil === 'Moins de 6 h') a.push('Moins de 6 h de sommeil')
  if (r.arret === 'Plus de 6 semaines' || r.arret === '2 à 6 semaines') a.push(`Arrêt de ${String(r.arret).toLowerCase()}`)
  return a
}

/** Ce qui part chez l'entraîneur : chaque réponse en clair, étape par étape (rien à recalculer chez lui). */
export interface QuestionnaireEnvoye {
  version: 1
  envoyeLe: string
  reponses: Reponses
  etapes: { titre: string; lignes: { question: string; reponse: string }[] }[]
  alertes: string[]
  autre?: string
}

export function preparerEnvoi(r: Reponses, autre: string, envoyeLe: string): QuestionnaireEnvoye {
  return {
    version: 1,
    envoyeLe,
    reponses: r,
    etapes: ETAPES.map((e) => ({
      titre: e.titre,
      lignes: etatEtape(e, r).questions.map((q) => ({
        question: q.libelle,
        reponse: q.type === 'jours' && r[q.cle] ? detailJours(r[q.cle] as Jours) : q.type === 'date' && r[q.cle] ? dateCourte(String(r[q.cle])) + (q.cle === 'naissance' ? ` (${age(String(r[q.cle]), envoyeLe.slice(0, 10))} ans)` : '') : Array.isArray(r[q.cle]) ? (r[q.cle] as string[]).join(', ') : r[q.cle] === undefined || r[q.cle] === '' ? '—' : `${r[q.cle]}${q.unite && typeof r[q.cle] === 'number' ? ` ${q.unite}` : ''}`,
      })),
    })),
    alertes: alertes(r),
    ...(autre.trim() ? { autre: autre.trim().slice(0, 2000) } : {}),
  }
}

/** « Lundi non · Mardi 1 h 30 · … · Dim plus (longue) » */
export const detailJours = (j: Jours) =>
  j.min.map((m, i) => `${NOMS_JOURS[i]} ${libelleDuree(m).toLowerCase()}${i === j.longue ? ' (longue)' : ''}`).join(' · ') + ` · ${resumeJours(j)}`

/** Fiche courte en tête des messages de l'entraîneur. */
export function ficheCourte(q: QuestionnaireEnvoye) {
  const r = q.reponses
  const jours = r.jours as Jours | undefined
  const lignes: [string, string][] = [
    ['Âge', [r.naissance ? `${age(String(r.naissance), q.envoyeLe.slice(0, 10))} ans` : '', r.poids ? `${r.poids} kg` : ''].filter(Boolean).join(' · ')],
    ['Vélo', [r.depuis, r.heures ? `${r.heures}/sem` : '', r.plusLongue ? `longue ${String(r.plusLongue).toLowerCase()}` : ''].filter(Boolean).join(' · ')],
    ['CP', typeof r.cp === 'number' ? `${r.cp} W${r.cpOrigine ? ` (${String(r.cpOrigine).toLowerCase()})` : ''}` : 'Inconnue → test d’abord'],
    ['Temps', jours ? resumeJours(jours) : ''],
    ['Objectif', [r.course, r.courseDate ? dateCourte(String(r.courseDate)) : '', typeof r.courseKm === 'number' ? `${r.courseKm} km` : '', typeof r.courseDplus === 'number' ? `${r.courseDplus} m` : ''].filter(Boolean).join(' · ')],
    ['Intervals', r.intervals === 'J’en ai un' ? 'Oui' : 'À créer'],
  ]
  return lignes.filter(([, v]) => v)
}

/** Profil rempli à partir du questionnaire (13/12/2026) : date de naissance, sexe, taille, poids et FC max, seulement là
 *  où le profil est encore vide (l'élève n'a pas à tout retaper dans Réglages). */
export function profilDepuis(r: Reponses, actuel: Profil): Partial<Profil> {
  const p: Partial<Profil> = {}
  const nombre = (v: Valeur | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  if (!actuel.naissance && typeof r.naissance === 'string' && naissancePlausible(r.naissance, new Date().toISOString().slice(0, 10))) p.naissance = r.naissance
  if (!actuel.sexe && (r.sexe === 'Un homme' || r.sexe === 'Une femme')) p.sexe = r.sexe === 'Une femme' ? 'femme' : 'homme'
  if (!actuel.tailleCm && nombre(r.taille)) p.tailleCm = nombre(r.taille)
  if (!actuel.poidsKg && nombre(r.poids)) p.poidsKg = nombre(r.poids)
  if (!actuel.fcMax && nombre(r.fcMax)) p.fcMax = nombre(r.fcMax)
  return p
}
