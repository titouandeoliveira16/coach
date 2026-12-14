import type { FichierImport } from './importer'
import type { Compte, Mouvement } from './types'

/**
 * Import d'un relevé de banque au format CSV (3/12/2026) : le fichier « Exporter mes opérations » de n'importe quelle
 * banque. Aucune connexion à la banque : le fichier reste sur le téléphone. On reconnaît les colonnes (date, libellé,
 * montant ou débit / crédit), le séparateur (; , ou tabulation) et la virgule décimale. Une catégorie est proposée
 * d'après le libellé : d'abord ce que tu as déjà choisi pour un libellé semblable, puis quelques enseignes connues.
 */

/** Libellé ramené à l'essentiel : « CB CARREFOUR CITY 12/11 » et « CARTE X1234 CARREFOUR CITY » → « CARREFOUR CITY ». */
export function cleLibelle(libelle: string) {
  const mots = libelle
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((m) => m.length > 1 && !/\d/.test(m) && !BRUIT.has(m))
  if (INTERMEDIAIRES.has(mots[0])) return mots.length >= 3 ? mots.slice(0, 3).join(' ') : ''
  return mots.slice(0, 2).join(' ')
}
/** Intermédiaires de paiement : le vrai marchand est le mot d'après (audit du 14/12/2026) */
const INTERMEDIAIRES = new Set(['PAYPAL', 'LYDIA', 'SUMUP', 'SQ', 'ZETTLE', 'STRIPE', 'PAYPLUG', 'LYF'])
const BRUIT = new Set(['CB', 'CARTE', 'PRLV', 'PRELEVEMENT', 'SEPA', 'VIR', 'VIREMENT', 'PAIEMENT', 'ACHAT', 'RETRAIT', 'DAB',
  'FACTURE', 'FACT', 'INST', 'INSTANTANE', 'EUROPEEN', 'RECU', 'EMIS', 'DE', 'DU', 'LA', 'LE', 'DES', 'ET', 'EN', 'PAR', 'POUR', 'SAS', 'SA', 'SARL', 'FR', 'WWW', 'COM'])

/**
 * Enseignes courantes → catégorie (identifiants des catégories de départ). La première règle trouvée l'emporte : les
 * plus précises d'abord (Uber Eats avant Uber, une station Carrefour avant Carrefour), et des mots entiers (audit du
 * 14/12/2026 : « ORANGERIE » partait en téléphone).
 */
const ENSEIGNES: [RegExp, string][] = [
  [/\bUBER ?EATS\b|DELIVEROO|JUST ?EAT/, 'sorties-restaurant'],
  [/\bEDF\b|\bENGIE\b|VEOLIA|EKWATEUR|TOTALENERGIES (ELEC|GAZ)/, 'maison-energie'],
  [/\bESSO\b|\bSHELL\b|\bTOTAL(ENERGIES)?\b|\bAVIA\b|\bSTATION\b|CARBURANT|\bDYNEFF\b/, 'transport-carburant'],
  [/CARREFOUR|LECLERC|AUCHAN|\bLIDL\b|INTERMARCHE|\bSUPER U\b|\bHYPER U\b|\bU EXPRESS\b|MONOPRIX|FRANPRIX|\bALDI\b|\bCASINO\b|\bNETTO\b|GRAND FRAIS|PICARD|BIOCOOP|\bSPAR\b|COCCINELLE/, 'courses'],
  [/SPOTIFY/, 'abonnements-spotify'],
  [/\bAPPLE\b/, 'abonnements-apple'],
  [/FREEBOX|LIVEBOX|\bBBOX\b/, 'maison-internet'],
  [/FREE MOBILE|BOUYGUES|\bSFR\b|\bSOSH\b|\bORANGE\b|\bRED BY\b/, 'abonnements-telephone'],
  [/\bSNCF\b|\bSANEF\b|\bAPRR\b|\bVINCI\b|PEAGE|\bRATP\b|\bTCL\b|\bUBER\b|BLABLACAR|PARKING/, 'transport-peage'],
  [/NORAUTO|FEU VERT|SPEEDY|\bMIDAS\b|GARAGE/, 'transport-entretien'],
  [/PHARMACIE|DOCTOLIB|MEDECIN|DENTISTE|\bKINE/, 'sante-sante'],
  [/COIFF/, 'sante-coiffeur'],
  [/COTISATION|COMMISSION|\bFRAIS\b|AGIOS/, 'banque-frais'],
  [/MCDO|MC DO|BURGER|\bKFC\b|RESTAU|PIZZ|SUSHI|BRASSERIE|\bCAFE\b|\bBAR\b/, 'sorties-restaurant'],
  [/CINEMA|PATHE|GAUMONT|\bUGC\b|\bCGR\b/, 'sorties-cinema'],
  [/DECATHLON|ALLTRICKS|ZWIFT|STRAVA|PROBIKESHOP|INTERSPORT|GO SPORT|\bCYCLES\b/, 'sport'],
  [/\bZARA\b|KIABI|CELIO|\bJULES\b|PRIMARK|UNIQLO|\bNIKE\b|ADIDAS/, 'shopping-vetements'],
  [/\bFNAC\b|CULTURA|LIBRAIRIE/, 'shopping-livres'],
  [/AMAZON|LEROY MERLIN|\bIKEA\b|CASTORAMA|BRICO/, 'maison-equipement'],
  [/AIRBNB|BOOKING|\bHOTEL\b|RYANAIR|EASYJET|AIR FRANCE/, 'vacances'],
]
/** Revenus : un remboursement d'abord (audit du 14/12/2026 : « REMBOURSEMENT » contient « BOURSE »), en mots entiers. */
const REVENUS: [RegExp, string][] = [
  [/\bREMB|\bRBT\b|\bCPAM\b|MUTUELLE|\bAVOIR\b/, 'remboursement'],
  [/SALAIRE|\bPAIE\b|\bPAYE\b/, 'salaire'],
  [/\bBOURSE\b|\bCROUS\b|\bCAF\b/, 'bourse'],
  [/\bSTAGE\b|GRATIFICATION/, 'stage'],
]

/**
 * Catégorie donnée par la banque (colonne « Catégorie » des relevés Banque Populaire, Caisse d'Épargne, BoursoBank…) :
 * dernier recours quand ni ton choix ni l'enseigne ne parlent.
 */
const CATEGORIES_BANQUE: [RegExp, string][] = [
  [/restau|\bbar|fast.?food|repas/, 'sorties-restaurant'],
  [/aliment|supermarch|hypermarch|courses|epicerie|boulangerie/, 'courses'],
  [/carburant|essence/, 'transport-carburant'],
  [/peage|parking|transport|train|taxi|vtc/, 'transport-peage'],
  [/vehicule|garage/, 'transport-entretien'],
  [/pharmac|sante|medecin|soins/, 'sante-sante'],
  [/coiff|beaute/, 'sante-coiffeur'],
  [/telephon|mobile/, 'abonnements-telephone'],
  [/internet/, 'maison-internet'],
  [/energie|electricite|\bgaz|\beau\b/, 'maison-energie'],
  [/frais bancaire|cotisation/, 'banque-frais'],
  [/sport/, 'sport'],
  [/vetement|habillement|chaussure/, 'shopping-vetements'],
  [/livre|presse/, 'shopping-livres'],
  [/cinema|spectacle/, 'sorties-cinema'],
  [/voyage|hotel|vacances|hebergement|avion/, 'vacances'],
  [/bricolage|ameublement|equipement/, 'maison-equipement'],
]

/**
 * Ce que tu as déjà choisi : clé du libellé → catégorie du mouvement modifié en dernier (audit du 14/12/2026 : avant,
 * le plus récent en date, et une correction faite sur un ancien mois était écrasée).
 */
export function apprendre(mouvements: (Mouvement & { _modifie?: string })[]) {
  const appris: Record<string, string> = {}
  const quand = (m: Mouvement & { _modifie?: string }) => m._modifie ?? m.date
  for (const m of [...mouvements].sort((a, b) => quand(a).localeCompare(quand(b))))
    if (m.note && m.categorieId && m.categorieId !== 'divers' && m.categorieId !== 'autre-revenu') {
      const cle = cleLibelle(m.note)
      if (cle) appris[`${m.type}|${cle}`] = m.categorieId
    }
  return appris
}

const majuscules = (t: string) => ` ${t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()} `

export function suggerer(libelle: string, type: 'depense' | 'revenu', appris: Record<string, string>, categorieBanque = '') {
  const cle = cleLibelle(libelle)
  if (cle && appris[`${type}|${cle}`]) return appris[`${type}|${cle}`]
  const texte = majuscules(libelle)
  return (type === 'depense' ? ENSEIGNES : REVENUS).find(([r]) => r.test(texte))?.[1]
    ?? (type === 'depense' && categorieBanque ? CATEGORIES_BANQUE.find(([r]) => r.test(sansAccents(categorieBanque)))?.[1] : undefined)
}

/** Enseigne connue d'un libellé (pour un avoir ou un remboursement de magasin) */
const enseigne = (libelle: string) => ENSEIGNES.find(([r]) => r.test(majuscules(libelle)))?.[1]

/** Découpe une ligne CSV (guillemets compris : "Carrefour; City" reste un seul champ). */
function champs(ligne: string, sep: string) {
  const res: string[] = []
  let cur = ''
  let guillemets = false
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]
    if (c === '"') {
      if (guillemets && ligne[i + 1] === '"') { cur += '"'; i++ } else guillemets = !guillemets
    } else if (c === sep && !guillemets) { res.push(cur.trim()); cur = '' } else cur += c
  }
  res.push(cur.trim())
  return res
}

/** Découpe le texte en lignes, sans couper un libellé entre guillemets sur deux lignes (Crédit Agricole). */
function lignesCsv(texte: string) {
  const res: string[] = []
  let cur = ''
  let guillemets = false
  for (const c of texte) {
    if (c === '"') guillemets = !guillemets
    if ((c === '\n' || c === '\r') && !guillemets) {
      if (cur.trim()) res.push(cur)
      cur = ''
    } else cur += c === '\n' || c === '\r' ? ' ' : c
  }
  if (cur.trim()) res.push(cur)
  return res
}

/** « 1 234,56 », « -12,50 € », « 12.50 », « +3,00 », « 1.500 » (milliers) → euros. undefined si vide ou illisible. */
export function lireMontant(t: string) {
  let s = t.replace(/[\s  €]|EUR/gi, '').replace(/[−–]/g, '-')
  if (!s) return undefined
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  // Un point suivi de trois chiffres, sans virgule : séparateur des milliers (les montants ont 2 décimales)
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  else s = s.replace(',', '.')
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return undefined
  return Number(s)
}

/** « 15/11/2026 », « 15/11/26 », « 15-11-2026 », « 15.11.2026 », « 2026-11-15 » → « 2026-11-15 ». */
export function lireDate(t: string) {
  let m = t.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  // Une heure peut suivre la date (« 03/11/2026 14:22 »)
  m = t.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[ T].*)?$/)
  if (!m) return undefined
  const an = m[3].length === 2 ? `20${m[3]}` : m[3]
  const date = `${an}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = new Date(`${date}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : undefined
}

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export interface LectureCsv {
  fichier: FichierImport
  /** Lignes du fichier qu'on n'a pas su lire (montant ou date illisible) */
  ignorees: number
  /** Lignes écartées exprès : opérations annulées, rechargements et changes de devises (Revolut) */
  ecartees: number
  /** Lignes sans catégorie trouvée (iront dans « À catégoriser ») */
  aCategoriser: number
}

const ERREUR_COLONNES = 'Ce fichier ne ressemble pas à un relevé : il faut une colonne de date, une de libellé et une de montant (ou débit / crédit). Vérifie que tu as bien choisi « Exporter mes opérations » au format CSV (pas PDF ni Excel), puis réessaie.'

/** Colonnes du relevé (-1 : absente) */
interface Colonnes { date: number; libelle: number; montant: number; debit: number; credit: number; sens: number; etat: number; frais: number; type: number; categorie: number; marchand: number }

/** Reconnaît les colonnes d'après leurs titres (français ou anglais : Banque Populaire, Caisse d'Épargne, BoursoBank, N26, Revolut…). */
function colonnesDesTitres(titres: string[]): Colonnes {
  const col = (r: RegExp, ok: (x: string) => boolean = () => true) => titres.findIndex((x) => r.test(x) && ok(x))
  const premiere = (...l: number[]) => l.find((i) => i >= 0) ?? -1
  // Une colonne de numéro, de date ou de référence n'est jamais le libellé (audit du 14/12/2026)
  const pasLibelle = (x: string) => !/date|numero|n°|reference|iban|solde|balance/.test(x)
  const sens = col(/^sens$|^d\/c$|debit ?\/ ?credit/)
  return {
    date: premiere(col(/^date (de l.?|d.)?op/), col(/^date$/), col(/booking|^date compta/), col(/date/)),
    libelle: premiere(col(/libelle/, pasLibelle), col(/description|intitule|detail|label|partner name|beneficiaire|payee|counterparty/, pasLibelle), col(/nature|operation/, pasLibelle)),
    montant: col(/montant|amount|somme/, (x) => !/original|solde|balance/.test(x)),
    debit: col(/debit/, (x) => !x.includes('/')),
    credit: col(/credit/, (x) => !x.includes('/')),
    sens,
    etat: col(/^state$|^statut$|^etat$/),
    frais: col(/^fee$|^frais$/),
    type: col(/^type$/),
    categorie: premiere(col(/sous.?categ/), col(/^categor/)),
    marchand: col(/supplierfound|marchand|merchant/),
  }
}

/** Fichier sans ligne de titres (LCL) : date, montant et libellé devinés sur la première ligne. */
function colonnesDevinees(c: string[]): Colonnes | undefined {
  const date = c.findIndex((x) => !!lireDate(x))
  const montant = c.findIndex((x, i) => i !== date && /\d/.test(x) && lireMontant(x) !== undefined)
  const libelle = c.map((x, i) => [i, x] as const).filter(([i, x]) => i !== date && i !== montant && !/^[\d\s.,+-]*$/.test(x))
    .sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? -1
  if (date < 0 || montant < 0 || libelle < 0) return undefined
  return { date, libelle, montant, debit: -1, credit: -1, sens: -1, etat: -1, frais: -1, type: -1, categorie: -1, marchand: -1 }
}

/**
 * Date d'un achat par carte écrite dans le libellé (« CB LIDL 30/11 », « FACT 301126 ») : la banque le passe souvent
 * 1 à 3 jours plus tard, parfois le mois suivant (audit du 14/12/2026). Seulement si elle tombe 0 à 10 jours avant.
 */
export function dateAchat(libelle: string, dateBanque: string) {
  const l = libelle.toUpperCase()
  let m = l.match(/^(?:CB|CARTE)\b.*?\b(\d{2})[/.](\d{2})(?:[/.](\d{2}|\d{4}))?\b/)
  if (!m) {
    const f = l.match(/\bFACT(?:URE)?(?: CARTE)?(?: DU)? ?(\d{2})(\d{2})(\d{2})\b/)
    if (f) m = f
  }
  if (!m) return dateBanque
  const an = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : dateBanque.slice(0, 4)
  let date = lireDate(`${m[1]}/${m[2]}/${an}`)
  if (date && !m[3] && date > dateBanque) date = lireDate(`${m[1]}/${m[2]}/${Number(an) - 1}`)
  if (!date) return dateBanque
  const ecart = (Date.parse(dateBanque) - Date.parse(date)) / 86_400_000
  return ecart >= 0 && ecart <= 10 ? date : dateBanque
}

/**
 * Compte d'arrivée (ou de départ) d'un virement d'après le libellé (audit du 14/12/2026) : le nom d'un de tes comptes,
 * « JOINT », « PEA », « CTO » ou un livret. Sinon ce n'est pas un virement entre tes comptes.
 */
function compteDuLibelle(libelle: string, comptes: Compte[]) {
  const texte = ` ${sansAccents(libelle).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `
  const autres = comptes.filter((c) => !c.archive && c.type !== 'courant' && c.type !== 'especes')
  const nom = (c: Compte) => sansAccents(c.nom).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  return autres.find((c) => nom(c).length >= 3 && texte.includes(` ${nom(c)} `))
    ?? (/ JOINT /.test(texte) ? autres.find((c) => c.type === 'joint') : undefined)
    ?? (/ PEA /.test(texte) ? autres.find((c) => c.type === 'investissement' && / PEA /.test(` ${nom(c)} `)) : undefined)
    ?? (/ CTO | COMPTE TITRES /.test(texte) ? autres.find((c) => c.type === 'investissement' && /CTO|TITRES/.test(nom(c))) : undefined)
    ?? (/ LIVRET | LDDS? | LEP /.test(texte) ? autres.find((c) => c.type === 'epargne') : undefined)
}

/**
 * Lit le CSV d'une banque. Les mouvements vont sur le compte courant ; un libellé qui parle d'un de tes autres comptes
 * (livret, compte joint, PEA…) devient un virement (ou un investissement) vers ce compte, ou depuis lui. Lève une erreur
 * claire si les colonnes ne sont pas trouvées.
 */
export function lireCsv(texte: string, appris: Record<string, string> = {}, comptes: Compte[] = []): LectureCsv {
  const lignes = lignesCsv(texte.replace(/^﻿/, ''))
  // Certaines banques mettent quelques lignes d'infos avant les titres des colonnes
  const iTitres = lignes.findIndex((l) => /date|booking/i.test(l) && /(libell|montant|d[ée]bit|cr[ée]dit|description|intitul|op[ée]ration|label|amount|partner|payee)/i.test(l))
  const choisirSep = (l: string) => [';', '\t', ','].map((s) => [s, l.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  let sep: string
  let k: Colonnes | undefined
  let donnees: string[]
  if (iTitres >= 0) {
    sep = choisirSep(lignes[iTitres])
    k = colonnesDesTitres(champs(lignes[iTitres], sep).map(sansAccents))
    donnees = lignes.slice(iTitres + 1)
  } else {
    // Sans ligne de titres (LCL) : on devine sur la première ligne qui a une date
    const premiere = lignes.find((l) => champs(l, choisirSep(l)).some((x) => !!lireDate(x)))
    if (!premiere) throw new Error(ERREUR_COLONNES)
    sep = choisirSep(premiere)
    k = colonnesDevinees(champs(premiere, sep))
    donnees = lignes
  }
  if (!k || k.date < 0 || k.libelle < 0 || (k.montant < 0 && k.debit < 0 && k.credit < 0)) throw new Error(ERREUR_COLONNES)

  const mouvements: FichierImport['mouvements'] = []
  let ignorees = 0
  let ecartees = 0
  let aCategoriser = 0
  for (const l of donnees) {
    const c = champs(l, sep)
    const lire = (i: number) => (i >= 0 ? c[i] ?? '' : '')
    // Revolut : opération annulée ou en attente, rechargement de la carte, change de devises : pas une dépense
    if ((k.etat >= 0 && lire(k.etat) && !/complet|termin|effectu/i.test(lire(k.etat))) || /^(topup|exchange)$/i.test(lire(k.type).trim())) { ecartees++; continue }
    const dateBanque = lireDate(lire(k.date))
    const libelle = lire(k.libelle).replace(/\s+/g, ' ').trim()
    let euros: number | undefined
    if (k.montant >= 0) euros = lireMontant(lire(k.montant))
    else {
      const debit = lireMontant(lire(k.debit))
      const credit = lireMontant(lire(k.credit))
      euros = debit ? -Math.abs(debit) : credit ? Math.abs(credit) : undefined
    }
    // Colonne « Sens » (D / C) avec des montants tous positifs
    if (euros !== undefined && k.sens >= 0) {
      const sens = sansAccents(lire(k.sens)).trim()
      if (/^d/.test(sens)) euros = -Math.abs(euros)
      else if (/^c/.test(sens)) euros = Math.abs(euros)
    }
    // Frais à part (Revolut) : ils font partie de la dépense
    const frais = lireMontant(lire(k.frais))
    if (euros !== undefined && frais) euros -= Math.abs(frais)
    if (!dateBanque || euros === undefined || euros === 0) { ignorees++; continue }
    const date = euros < 0 ? dateAchat(libelle, dateBanque) : dateBanque
    const montant = Math.round(Math.abs(euros) * 100) / 100
    const autre = compteDuLibelle(libelle, comptes)
    if (autre) {
      mouvements.push(euros < 0
        ? { type: autre.type === 'investissement' ? 'investissement' : 'virement', montant, date, compte: 'courant', vers: autre.id, note: libelle }
        : { type: 'virement', montant, date, compte: autre.id, vers: 'courant', note: libelle })
      continue
    }
    const type = euros < 0 ? 'depense' : 'revenu'
    const texteMarchand = [libelle, lire(k.marchand)].filter(Boolean).join(' ')
    let categorie = suggerer(texteMarchand, type, appris, lire(k.categorie))
    // Avoir ou remboursement d'un magasin connu : il vient en moins de cette dépense, ce n'est pas un revenu (audit du 14/12/2026)
    const magasin = type === 'revenu' && (!categorie || categorie === 'remboursement') ? enseigne(texteMarchand) : undefined
    if (magasin) categorie = 'remboursement'
    if (!categorie) aCategoriser++
    mouvements.push({
      type, montant, date, compte: 'courant', ...(categorie ? { categorie } : {}), ...(magasin ? { rembourse: magasin } : {}), ...(libelle ? { note: libelle } : {}),
    })
  }
  if (!mouvements.length) throw new Error('Aucune opération lue dans ce fichier. Il est peut-être vide : choisis une période plus longue dans l’export de ta banque, puis réessaie.')
  return { fichier: { mouvements }, ignorees, ecartees, aCategoriser }
}

/** Texte d'un fichier : UTF-8, ou Windows-1252 (beaucoup de banques françaises) si le UTF-8 ne passe pas. */
export async function texteDuFichier(f: Blob) {
  const octets = await f.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets)
  } catch {
    return new TextDecoder('windows-1252').decode(octets)
  }
}
